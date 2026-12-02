"""
Scénarios de stress macro-financiers (faible / moyen / sévère) et sensibilité par variable.

Calibrage des chocs (sur les données, pas au hasard) :
  - pour chaque variable, on mesure l'écart DÉFAVORABLE à la moyenne des 5 années précédentes,
    dans tout le panel (12 pays) : baisse du PIB, hausse de l'inflation, du chômage, dépréciation ;
  - on ne garde que les épisodes défavorables (écart > 0) et on prend leur médiane (faible),
    leur 75e (moyen) et leur 90e percentile (sévère) ;
  - le crédit privé n'est pas choqué (son effet sur le ROA est quasi nul dans le modèle).

Application : choc au pic en 2028 puis retour progressif vers la baseline (profil PROFILE),
comme dans les notes du professeur (flèches : le choc retombe).

Sorties :
  1. trajectoire ROA / Z-score de chaque scénario, comparée à la baseline et à l'« actuel » ;
  2. sensibilité : effet de CHAQUE variable choquée SEULE (les autres restent à la baseline).

Usage (depuis le dossier ai/, après forecasting et satellite) :
    python -m stress.macro.scenarios
"""
from __future__ import annotations

import argparse

import numpy as np
import pandas as pd

from .panel import DATA_DIR, FEATURES, LABELS, load_panel
from .satellite import REFERENCE_COUNTRY, ROA, ZSCORE, predict_path

LEVELS = {"faible": 0.50, "moyen": 0.75, "severe": 0.90}   # quantiles des épisodes défavorables
ADVERSE_SIGN = {"gdp_growth": -1, "inflation": +1, "unemployment": +1, "fx_change": +1}
STRESS_YEARS = [2027, 2028, 2029, 2030, 2031, 2032]
PROFILE = [0.5, 1.0, 0.75, 0.5, 0.25, 0.0]                 # part du choc appliquée chaque année
HISTORY_FROM = 2020


# --------------------------------------------------------------- calibrage
def calibrate_shocks(panel: pd.DataFrame | None = None) -> pd.DataFrame:
    """Taille des chocs (valeurs positives, dans l'unité de la variable) par niveau."""
    p = (panel if panel is not None else load_panel()).sort_values(["country", "year"])
    g = p.groupby("country")
    rows = {}
    for f, sign in ADVERSE_SIGN.items():
        trail = g[f].transform(lambda s: s.shift(1).rolling(5, min_periods=3).mean())
        dev = ((p[f] - trail) * sign).dropna()
        dev = dev[dev > 0]
        rows[f] = {lvl: float(dev.quantile(q)) for lvl, q in LEVELS.items()}
        rows[f]["n_episodes"] = len(dev)
    return pd.DataFrame(rows).T[list(LEVELS) + ["n_episodes"]]


# -------------------------------------------------------------- trajectoires
def baseline_path(country: str = REFERENCE_COUNTRY) -> pd.DataFrame:
    """Historique macro récent + baseline prévue (forecast_baseline_<pays>.csv)."""
    f = DATA_DIR / f"forecast_baseline_{country}.csv"
    if not f.exists():
        raise FileNotFoundError(f"{f.name} introuvable. Lancer d'abord : python -m stress.macro.forecasting")
    panel = load_panel()
    hist = panel[(panel.country == country) & (panel.year >= HISTORY_FROM)][["year"] + FEATURES]
    fc = pd.read_csv(f).pivot(index="year", columns="variable", values="value").reset_index()
    hist = hist[hist.year < fc.year.min()]
    return pd.concat([hist, fc[["year"] + FEATURES]], ignore_index=True)


def stressed_path(base: pd.DataFrame, shocks: dict[str, float]) -> pd.DataFrame:
    """Applique des chocs (en valeur absolue, signe défavorable ajouté ici) avec le profil temporel."""
    out = base.copy()
    for var, size in shocks.items():
        for year, share in zip(STRESS_YEARS, PROFILE):
            out.loc[out.year == year, var] += ADVERSE_SIGN[var] * size * share
    return out


def _predict(path: pd.DataFrame, country: str) -> pd.DataFrame:
    return predict_path(path, country).set_index("year")


def _actual(country: str) -> dict:
    p = load_panel()
    s = p[(p.country == country)].dropna(subset=[ROA, ZSCORE]).sort_values("year").iloc[-1]
    return {"year": int(s.year), ROA: float(s[ROA]), ZSCORE: float(s[ZSCORE])}


def _impact(pred: pd.DataFrame, base_pred: pd.DataFrame) -> dict:
    w = [y for y in STRESS_YEARS if y in pred.index]
    d_roa = (pred.loc[w, ROA] - base_pred.loc[w, ROA])
    d_z = (pred.loc[w, ZSCORE] - base_pred.loc[w, ZSCORE])
    return {
        "roa_min": float(pred.loc[w, ROA].min()), "roa_min_year": int(pred.loc[w, ROA].idxmin()),
        "d_roa_pire": float(d_roa.min()), "d_roa_moyen": float(d_roa.mean()),
        "zscore_min": float(pred.loc[w, ZSCORE].min()),
        "d_zscore_pire": float(d_z.min()), "d_zscore_moyen": float(d_z.mean()),
        "roa_negatif": bool((pred.loc[w, ROA] < 0).any()),
    }


# ------------------------------------------------------------------ pipeline
def run_scenarios(country: str = REFERENCE_COUNTRY):
    """Renvoie (trajectoires, résumé par scénario, sensibilité par variable, chocs, actuel)."""
    shocks = calibrate_shocks()
    base = baseline_path(country)
    base_pred = _predict(base, country)
    actual = _actual(country)

    paths = [base_pred.reset_index().assign(scenario="baseline")]
    summary, sens = [], []
    for lvl in LEVELS:
        full = {v: float(shocks.loc[v, lvl]) for v in ADVERSE_SIGN}
        pred = _predict(stressed_path(base, full), country)
        paths.append(pred.reset_index().assign(scenario=lvl))
        summary.append({"scenario": lvl, **_impact(pred, base_pred)})
        for var in ADVERSE_SIGN:                    # une variable à la fois
            one = _predict(stressed_path(base, {var: full[var]}), country)
            sens.append({"niveau": lvl, "variable": var, "choc": full[var],
                         **{k: v for k, v in _impact(one, base_pred).items()
                            if k in ("d_roa_pire", "d_roa_moyen", "d_zscore_pire", "d_zscore_moyen")}})
    summary.insert(0, {"scenario": "baseline", **_impact(base_pred, base_pred)})
    return (pd.concat(paths, ignore_index=True), pd.DataFrame(summary), pd.DataFrame(sens),
            shocks, actual)


UNITS = {"gdp_growth": "pts", "inflation": "pts", "unemployment": "pts", "fx_change": "%"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--country", default=REFERENCE_COUNTRY)
    args = ap.parse_args()
    paths, summary, sens, shocks, actual = run_scenarios(args.country)

    print("=== Chocs calibrés (quantiles des épisodes défavorables du panel) ===")
    t = shocks.copy()
    t.index = [f"{LABELS[v]}  ({'-' if ADVERSE_SIGN[v] < 0 else '+'} {UNITS[v]})" for v in t.index]
    print(t.round(2).to_string())
    print(f"\nProfil appliqué en {STRESS_YEARS[0]}-{STRESS_YEARS[-1]} : "
          + ", ".join(f"{y}: {int(s * 100)} %" for y, s in zip(STRESS_YEARS, PROFILE)))

    print(f"\n=== Situation actuelle ({args.country}, dernière année observée {actual['year']}) : "
          f"ROA {actual[ROA]:.2f} %, Z-score {actual[ZSCORE]:.1f} ===")
    print("\n=== Scénarios (2027-2032) : pire point de la période ===")
    s = summary.copy()
    cols = {"scenario": "scénario", "roa_min": "ROA min", "roa_min_year": "année", "d_roa_pire": "Δ ROA vs baseline",
            "zscore_min": "Z-score min", "d_zscore_pire": "Δ Z vs baseline", "roa_negatif": "ROA<0 ?"}
    s = s[list(cols)].rename(columns=cols)
    s["ROA<0 ?"] = s["ROA<0 ?"].map({True: "oui", False: "non"})
    print(s.round(2).to_string(index=False))

    print("\n=== Effet de chaque variable SEULE (niveau sévère) : classement ===")
    sv = sens[sens.niveau == "severe"].copy()
    sv["variable"] = sv["variable"].map(LABELS)
    sv = sv.sort_values("d_roa_pire")
    print(sv[["variable", "choc", "d_roa_pire", "d_zscore_pire"]].rename(
        columns={"choc": "choc", "d_roa_pire": "Δ ROA (pire)", "d_zscore_pire": "Δ Z-score (pire)"}
    ).round(2).to_string(index=False))
    total = summary.set_index("scenario").loc["severe", "d_roa_pire"]
    print(f"\nTous les chocs ensemble (sévère) : Δ ROA = {total:.2f} "
          f"| somme des effets isolés = {sv['d_roa_pire'].sum():.2f}")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    paths.to_csv(DATA_DIR / f"stress_paths_{args.country}.csv", index=False)
    summary.to_csv(DATA_DIR / f"stress_summary_{args.country}.csv", index=False)
    sens.to_csv(DATA_DIR / f"stress_sensitivity_{args.country}.csv", index=False)
    shocks.to_csv(DATA_DIR / "stress_shocks.csv")
    print(f"\nSauvegardé dans {DATA_DIR}")


if __name__ == "__main__":
    main()
