"""
Tests du stress testing macro-financier (lancer depuis ai/ : python -m pytest stress/macro/tests -q).

Aucun accès réseau : un panel SYNTHÉTIQUE est généré dans un dossier temporaire et tous les
modules sont redirigés vers ce dossier. Le LSTM n'est pas testé (trop lent, PyTorch optionnel).
"""
import numpy as np
import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from stress.macro import api, forecasting, panel, satellite, scenarios, xai

COUNTRIES = ["TN", "MA", "DZ", "EG", "JO", "LB", "TR", "SA"]


def _synthetic_panel(seed: int = 0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for i, c in enumerate(COUNTRIES):
        fx = 1.0
        for year in range(1995, 2025):
            gdp = 3 + rng.normal(0, 2.5)
            unemp = 10 + i + rng.normal(0, 1.5)
            infl = 4 + rng.normal(0, 2)
            fx *= 1 + max(rng.normal(0.03, 0.04), 0)
            roa = 1.1 + 0.05 * i + 0.07 * gdp - 0.05 * (unemp - 10) - 0.02 * infl + rng.normal(0, 0.1)
            bank = 2000 <= year <= 2021
            rows.append({
                "country": c, "country_name": c, "year": year,
                "gdp_growth": gdp, "gdp_per_capita": 4000 + 100 * year % 7, "inflation": infl,
                "unemployment": unemp, "real_interest_rate": rng.normal(2, 1),
                "exchange_rate": fx, "credit_private_gdp": 50 + rng.normal(0, 4),
                "public_debt_gdp": np.nan, "current_account_gdp": rng.normal(-3, 2),
                "bank_zscore": 20 + 8 * roa + rng.normal(0, 2) if bank else np.nan,
                "npl_ratio": np.nan, "bank_capital_assets": np.nan,
                "bank_roa": roa if bank else np.nan,
            })
    return pd.DataFrame(rows)


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    """Redirige tous les modules vers un dossier temporaire contenant un panel synthétique."""
    tmp = tmp_path_factory.mktemp("macro")
    _synthetic_panel().to_csv(tmp / "macro_panel.csv", index=False)
    mp = pytest.MonkeyPatch()
    for mod in (panel, forecasting, satellite, scenarios, xai, api):
        if hasattr(mod, "DATA_DIR"):
            mp.setattr(mod, "DATA_DIR", tmp)
    mp.setattr(panel, "PANEL_CSV", tmp / "macro_panel.csv")
    mp.setattr(panel, "PANEL_PARQUET", tmp / "macro_panel.parquet")
    # modèles : satellite entraîné une fois, prévisions sans LSTM
    data, zdata = satellite.dataset(), satellite.z_dataset()
    res = satellite.evaluate_roa(data)
    satellite.fit_final(data, zdata, res)
    fc, ev = forecasting.run_forecast("TN", models=["naive", "mean5", "arima"])
    fc.to_csv(tmp / "forecast_baseline_TN.csv", index=False)
    ev.to_csv(tmp / "forecast_eval_TN.csv", index=False)
    pd.concat([res.assign(target=satellite.ROA), satellite.evaluate_zscore(zdata).assign(target=satellite.ZSCORE)]
              ).to_csv(tmp / "satellite_eval.csv", index=False)
    yield tmp
    mp.undo()


@pytest.fixture(scope="module")
def client(env):
    app = FastAPI()
    app.include_router(api.router)
    return TestClient(app)


# ------------------------------------------------------------------- panel
def test_panel_adds_fx_change_and_winsorizes(env):
    p = panel.load_panel()
    assert "fx_change" in p.columns
    assert p["fx_change"].dropna().abs().max() < 1000


# ------------------------------------------------------------- forecasting
def test_forecast_shape_and_bounds(env):
    fc, ev = forecasting.run_forecast("TN", models=["naive", "mean5", "arima"],
                                      variables=["gdp_growth", "unemployment"])
    assert set(fc.variable) == {"gdp_growth", "unemployment"}
    assert fc.year.max() == forecasting.END_YEAR
    assert (fc.lower <= fc.value + 1e-9).all() and (fc.value <= fc.upper + 1e-9).all()
    assert (fc[fc.variable == "unemployment"].lower >= 0).all()       # variable non négative
    assert ev.groupby("variable").best.sum().eq(1).all()              # un seul modèle retenu par variable
    assert set(ev[ev.best].model) <= set(forecasting.CANDIDATES)      # sélection parmi ARIMA/SARIMA/LSTM


def test_walk_forward_is_out_of_sample(env):
    y = np.arange(30, dtype=float)                                    # tendance parfaite : naive se trompe de 1 an
    r = forecasting.walk_forward(y, forecasting.f_naive, h=1)
    assert r["rmse"] == pytest.approx(1.0)


# --------------------------------------------------------------- satellite
def test_satellite_beats_country_mean_and_signs(env):
    ev = satellite.evaluate_roa(satellite.dataset()).set_index("model")
    assert ev.loc["xgboost", "rmse"] < ev.loc["moyenne_pays", "rmse"]
    b = satellite.load_satellite()[satellite.ROA]
    sc = satellite.sign_check(b, satellite.dataset()).set_index("variable")
    assert sc.loc[LABEL("gdp_growth"), "effet sur le ROA"] >= 0       # plus de PIB, plus de ROA
    assert sc.loc[LABEL("unemployment"), "effet sur le ROA"] <= 0     # plus de chômage, moins de ROA
    assert sc.loc[LABEL("fx_change"), "effet sur le ROA"] <= 0        # contrainte économique respectée


def LABEL(f):  # noqa: N802
    return panel.LABELS[f]


def test_predict_path_returns_roa_and_zscore(env):
    path = scenarios.baseline_path("TN")
    out = satellite.predict_path(path, "TN")
    assert {"year", satellite.ROA, satellite.ZSCORE} <= set(out.columns)
    assert out.year.max() == forecasting.END_YEAR
    assert out[[satellite.ROA, satellite.ZSCORE]].notna().all().all()


# --------------------------------------------------------------- scénarios
def test_shocks_increase_with_severity(env):
    s = scenarios.calibrate_shocks()
    assert (s["faible"] > 0).all()
    assert (s["faible"] <= s["moyen"]).all() and (s["moyen"] <= s["severe"]).all()


def test_scenarios_are_monotone_and_below_baseline(env):
    paths, summary, sens, shocks, actual = scenarios.run_scenarios("TN")
    s = summary.set_index("scenario")
    assert s.loc["baseline", "d_roa_pire"] == pytest.approx(0.0)
    # modèle monotone + chocs croissants => ROA décroissant avec la sévérité
    assert s.loc["faible", "d_roa_pire"] >= s.loc["moyen", "d_roa_pire"] - 1e-9
    assert s.loc["moyen", "d_roa_pire"] >= s.loc["severe", "d_roa_pire"] - 1e-9
    assert s.loc["severe", "d_roa_pire"] <= 0
    assert set(sens.variable) == set(scenarios.ADVERSE_SIGN)
    assert (sens.d_roa_pire <= 1e-9).all()                             # aucun choc isolé n'améliore le ROA


def test_stressed_path_respects_profile(env):
    base = scenarios.baseline_path("TN")
    st = scenarios.stressed_path(base, {"gdp_growth": 4.0})
    d = (base.set_index("year").gdp_growth - st.set_index("year").gdp_growth)
    assert d.loc[2028] == pytest.approx(4.0)                          # pic en 2028
    assert d.loc[2027] == pytest.approx(2.0) and d.loc[2032] == pytest.approx(0.0)
    assert (d.loc[:2026] == 0).all()                                   # rien avant 2027


# --------------------------------------------------------------------- XAI
def test_xai_shap_sums_to_prediction_change(env):
    pytest.importorskip("shap")
    table, info = xai.explain_degradation("TN", "severe", use_lime=False)
    assert info["delta_total"] < 0
    assert table["Δ ROA (SHAP)"].sum() == pytest.approx(info["delta_total"], abs=0.02)   # additivité SHAP


def test_xai_agreement_without_lime():
    assert xai.agreement(pd.DataFrame({"variable": ["a"], "Δ ROA (SHAP)": [-1.0], "Δ ROA (LIME)": [np.nan],
                                       "part SHAP %": [np.nan], "part LIME %": [np.nan]}))["verdict"] == "LIME non disponible"


# --------------------------------------------------------------------- API
def test_api_status(client):
    r = client.get("/api/ai/stress/macro/status").json()
    assert r["satellite"] and "TN" in r["forecast_countries"] and r["levels"] == ["faible", "moyen", "severe"]


def test_api_baseline_and_scenarios(client):
    b = client.get("/api/ai/stress/macro/baseline?country=TN").json()
    assert b["forecast"] and b["history"] and b["evaluation"]
    s = client.get("/api/ai/stress/macro/scenarios?country=TN").json()
    assert {"actual", "shocks", "summary", "paths", "sensitivity", "profile"} <= set(s)
    assert {p["scenario"] for p in s["paths"]} == {"baseline", "faible", "moyen", "severe"}


def test_api_sensitivity_is_sorted_and_consistent(client):
    r = client.get("/api/ai/stress/macro/sensitivity?country=TN&level=severe").json()
    vals = [x["d_roa_pire"] for x in r["rows"]]
    assert vals == sorted(vals)
    assert r["total_d_roa"] <= 0


def test_api_model(client):
    r = client.get("/api/ai/stress/macro/model").json()
    assert r["train_end"] == satellite.TRAIN_END and r["roa"] and r["zscore"]


def test_api_custom_run_and_validation(client):
    ok = client.post("/api/ai/stress/macro/run", json={"country": "TN", "shocks": {"gdp_growth": 3.0}})
    assert ok.status_code == 200 and ok.json()["impact"]["d_roa_pire"] <= 0
    assert client.post("/api/ai/stress/macro/run", json={"shocks": {"inconnue": 1}}).status_code == 422
    assert client.post("/api/ai/stress/macro/run", json={"shocks": {"gdp_growth": 999}}).status_code == 422
    assert client.post("/api/ai/stress/macro/run", json={"shocks": {"gdp_growth": -1}}).status_code == 422


def test_api_unknown_country_is_404(client):
    assert client.get("/api/ai/stress/macro/scenarios?country=XX").status_code == 404


def test_xai_agreement_ignores_negligible_effects():
    """Un effet SHAP quasi nul (+0.00) de signe opposé à LIME ne doit pas faire diverger le verdict."""
    t = pd.DataFrame({
        "variable": ["pib", "chomage", "inflation"],
        "Δ ROA (SHAP)": [-0.39, -0.04, 0.0001],
        "Δ ROA (LIME)": [-0.65, -0.33, -0.10],
        "part SHAP %": [90.0, 9.9, 0.1],
        "part LIME %": [60.0, 30.0, 10.0],
    })
    assert xai.agreement(t)["memes_signes"] is True
    t.loc[0, "Δ ROA (LIME)"] = 0.65  # divergence réelle sur la variable principale
    assert "INVESTIGUER" in xai.agreement(t)["verdict"]
