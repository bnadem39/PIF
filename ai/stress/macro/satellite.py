"""
Modèle satellite : relie les variables macro à la santé des banques, en deux étages.

    étage 1 :  ROA(pays, t)     = f(PIB, inflation, chômage, change, crédit privé ; pays)
    étage 2 :  Z-score(pays, t) = g(ROA lissé ; pays)       (le Z-score croît avec le ROA)

Choix de conception (à pouvoir justifier à l'oral) :
  - panel de 12 pays : ~208 observations au lieu de ~22 pour la seule Tunisie ;
  - effets fixes pays (indicatrices) : chaque pays a son niveau « structurel » de rentabilité.
    Sans elles, un change fixe (pays du Golfe) passerait pour une cause de ROA élevé ;
  - variables macro LISSÉES sur 3 ans : l'effet de la conjoncture sur les banques est
    progressif (provisions, créances douteuses). Testé contre les variables du jour et
    retardées : le lissage divise par 2 l'erreur sur le ROA ;
  - validation TEMPORELLE (entraînement <= 2014, test 2015-2021), jamais aléatoire ;
  - étage 1 : Ridge (référence lisible), Random Forest et XGBoost (non-linéarités, compatibles
    SHAP) ; le meilleur au test est gardé. Le XGBoost est contraint à des signes économiques
    (PIB : +, chômage / inflation / dépréciation : -) ;
  - la macro seule ne prédit pas mieux le Z-score que la moyenne du pays (indicateur lent,
    calculé sur fenêtre glissante) : on le déduit donc du ROA, ce qui bat la référence ;
  - une référence « moyenne du pays » est toujours affichée : un modèle macro n'a de valeur
    que s'il la bat.

Usage (depuis le dossier ai/) :
    python -m stress.macro.satellite
"""
from __future__ import annotations

import warnings

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from .panel import DATA_DIR, FEATURES, LABELS, load_panel

TRAIN_END = 2014          # entraînement : <= 2014, test : 2015-2021
REFERENCE_COUNTRY = "TN"
ROA, ZSCORE = "bank_roa", "bank_zscore"
SMOOTH = [f"{f}_m3" for f in FEATURES]          # variables réellement utilisées (étage 1)
# Signes économiques imposés au XGBoost (pratique courante en stress test) : plus de croissance =>
# plus de rentabilité ; plus de chômage, d'inflation ou de dépréciation => moins. Testé : aucun
# coût en précision (erreur de test 0,361 contre 0,359 sans contrainte) et le modèle libre
# donnait un effet absurde (une dépréciation AUGMENTAIT le ROA).
MONOTONE = {"gdp_growth_m3": 1, "unemployment_m3": -1, "inflation_m3": -1, "fx_change_m3": -1}


# ------------------------------------------------------------------ données
def _roll3(df: pd.DataFrame, col: str) -> pd.Series:
    return df.groupby("country")[col].transform(lambda s: s.rolling(3, min_periods=2).mean())


def add_smoothed(df: pd.DataFrame) -> pd.DataFrame:
    """Moyenne mobile sur 3 ans (au moins 2 années) de chaque variable macro, par pays."""
    out = df.sort_values(["country", "year"]).copy()
    for f in FEATURES:
        out[f"{f}_m3"] = _roll3(out, f)
    return out


def dataset() -> pd.DataFrame:
    """Données de l'étage 1 : macro lissée + ROA observé."""
    return add_smoothed(load_panel()).dropna(subset=SMOOTH + [ROA]).reset_index(drop=True)


def z_dataset() -> pd.DataFrame:
    """Données de l'étage 2 : ROA lissé + Z-score observé."""
    p = load_panel().sort_values(["country", "year"]).copy()
    p["roa_m3"] = _roll3(p, ROA)
    return p.dropna(subset=["roa_m3", ZSCORE]).reset_index(drop=True)


def _indicators(df: pd.DataFrame, countries: list[str]) -> pd.DataFrame:
    return pd.DataFrame({f"c_{c}": (df["country"].values == c).astype(float) for c in countries})


def build_X(df: pd.DataFrame, countries: list[str]) -> pd.DataFrame:
    """Étage 1 : macro lissée + indicatrices pays (colonnes toujours dans le même ordre)."""
    return pd.concat([df[SMOOTH].reset_index(drop=True), _indicators(df, countries)], axis=1)


def build_Xz(df: pd.DataFrame, countries: list[str]) -> pd.DataFrame:
    """Étage 2 : ROA lissé + indicatrices pays."""
    return pd.concat([df[["roa_m3"]].reset_index(drop=True), _indicators(df, countries)], axis=1)


def make_models(columns: list[str]) -> dict:
    constraints = tuple(MONOTONE.get(c, 0) for c in columns)
    return {
        "ridge": make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
        "random_forest": RandomForestRegressor(n_estimators=300, min_samples_leaf=3,
                                               random_state=0, n_jobs=1),
        "xgboost": XGBRegressor(n_estimators=300, max_depth=3, learning_rate=0.05,
                                subsample=0.8, colsample_bytree=0.8, random_state=0,
                                monotone_constraints=constraints, n_jobs=1, verbosity=0),
    }


def _scores(y, p) -> dict:
    return {"r2": float(r2_score(y, p)),
            "rmse": float(np.sqrt(mean_squared_error(y, p))),
            "mae": float(mean_absolute_error(y, p))}


# --------------------------------------------------------------- évaluation
def evaluate_roa(data: pd.DataFrame) -> pd.DataFrame:
    """Étage 1 : comparaison des modèles sur la période de test (chronologique)."""
    countries = sorted(data.country.unique())
    tr, te = data[data.year <= TRAIN_END], data[data.year > TRAIN_END]
    Xtr, Xte = build_X(tr, countries), build_X(te, countries)
    ytr, yte = tr[ROA].values, te[ROA].values
    ref = te["country"].map(tr.groupby("country")[ROA].mean()).fillna(ytr.mean()).values
    rows = [{"model": "moyenne_pays", **_scores(yte, ref)}]
    for name, model in make_models(list(Xtr.columns)).items():
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model.fit(Xtr, ytr)
        rows.append({"model": name, **_scores(yte, model.predict(Xte))})
    res = pd.DataFrame(rows)
    res["n_train"], res["n_test"] = len(tr), len(te)
    return res


def evaluate_zscore(zdata: pd.DataFrame) -> pd.DataFrame:
    """Étage 2 : Z-score déduit du ROA lissé, comparé à la moyenne du pays."""
    countries = sorted(zdata.country.unique())
    tr, te = zdata[zdata.year <= TRAIN_END], zdata[zdata.year > TRAIN_END]
    ref = te["country"].map(tr.groupby("country")[ZSCORE].mean()).fillna(tr[ZSCORE].mean()).values
    m = Ridge(alpha=1.0).fit(build_Xz(tr, countries), tr[ZSCORE])
    pred = m.predict(build_Xz(te, countries))
    res = pd.DataFrame([{"model": "moyenne_pays", **_scores(te[ZSCORE].values, ref)},
                        {"model": "ridge_sur_ROA", **_scores(te[ZSCORE].values, pred)}])
    res["n_train"], res["n_test"] = len(tr), len(te)
    return res


def pick_best(res: pd.DataFrame) -> str:
    return res[res.model != "moyenne_pays"].sort_values("rmse").iloc[0]["model"]


# --------------------------------------------------------------- sauvegarde
def fit_final(data: pd.DataFrame, zdata: pd.DataFrame, res_roa: pd.DataFrame) -> dict:
    """Réestime les deux étages sur toutes les données et les sauvegarde."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    countries = sorted(set(data.country) | set(zdata.country))
    X = build_X(data, countries)
    name = pick_best(res_roa)
    roa_model = make_models(list(X.columns))[name]
    roa_model.fit(X, data[ROA].values)
    roa_b = {"model": roa_model, "name": name, "countries": countries, "columns": list(X.columns)}
    Xz = build_Xz(zdata, countries)
    z_model = Ridge(alpha=1.0).fit(Xz, zdata[ZSCORE].values)
    z_b = {"model": z_model, "name": "ridge_sur_ROA", "countries": countries, "columns": list(Xz.columns)}
    joblib.dump(roa_b, DATA_DIR / "macro_satellite_bank_roa.joblib")
    joblib.dump(z_b, DATA_DIR / "macro_satellite_bank_zscore.joblib")
    return {ROA: roa_b, ZSCORE: z_b}


def load_satellite() -> dict:
    return {ROA: joblib.load(DATA_DIR / "macro_satellite_bank_roa.joblib"),
            ZSCORE: joblib.load(DATA_DIR / "macro_satellite_bank_zscore.joblib")}


def predict_path(path: pd.DataFrame, country: str = REFERENCE_COUNTRY) -> pd.DataFrame:
    """Prédit ROA puis Z-score le long d'un parcours annuel de variables macro.

    `path` : colonnes `year` + FEATURES. Inclure au moins 3 années d'historique avant la première
    année à prédire (lissage sur 3 ans, puis ROA lissé pour le Z-score).
    Renvoie un tableau : year, bank_roa, bank_zscore."""
    sat = load_satellite()
    df = path.copy()
    df["country"] = country
    df = add_smoothed(df).dropna(subset=SMOOTH).reset_index(drop=True)
    b = sat[ROA]
    df[ROA] = b["model"].predict(build_X(df, b["countries"])[b["columns"]])
    df["roa_m3"] = _roll3(df, ROA)
    df = df.dropna(subset=["roa_m3"]).reset_index(drop=True)
    bz = sat[ZSCORE]
    df[ZSCORE] = bz["model"].predict(build_Xz(df, bz["countries"])[bz["columns"]])
    return df[["year", ROA, ZSCORE]]


def sign_check(roa_bundle: dict, data: pd.DataFrame, country: str = REFERENCE_COUNTRY) -> pd.DataFrame:
    """Effet sur le ROA d'une hausse SOUTENUE (3 ans) d'un écart-type de chaque variable, les
    autres fixes. Contrôle de bon sens : le signe doit être celui attendu (« neutre » = pas d'effet)."""
    base = data[data.country == country].sort_values("year").iloc[[-1]].copy()
    sd = data[SMOOTH].std()
    cols, ctr = roa_bundle["columns"], roa_bundle["countries"]
    p0 = float(roa_bundle["model"].predict(build_X(base, ctr)[cols])[0])
    expected = {"gdp_growth": +1, "unemployment": -1, "inflation": -1, "fx_change": -1}
    rows = []
    for f in FEATURES:
        shocked = base.copy()
        shocked[f"{f}_m3"] = shocked[f"{f}_m3"] + sd[f"{f}_m3"]
        eff = float(roa_bundle["model"].predict(build_X(shocked, ctr)[cols])[0]) - p0
        if f not in expected:
            ok = ""
        else:
            ok = "neutre" if abs(eff) < 1e-9 else ("✓" if eff * expected[f] > 0 else "✗ à vérifier")
        rows.append({"variable": LABELS[f], "+1 écart-type": round(float(sd[f"{f}_m3"]), 2),
                     "effet sur le ROA": round(eff, 3), "attendu": ok})
    return pd.DataFrame(rows)


def main() -> None:
    data, zdata = dataset(), z_dataset()
    res_roa, res_z = evaluate_roa(data), evaluate_zscore(zdata)
    print(f"Étage 1 (macro -> ROA) : {len(data)} lignes, {data.country.nunique()} pays | "
          f"entraînement <= {TRAIN_END} : {int(res_roa.n_train[0])}, test 2015-2021 : {int(res_roa.n_test[0])}\n")
    print("=== ROA bancaire : résultats sur la période de test ===")
    print(res_roa[["model", "r2", "rmse", "mae"]].round(3).to_string(index=False))
    best = pick_best(res_roa)
    ref = res_roa.set_index("model").loc["moyenne_pays", "rmse"]
    cur = res_roa.set_index("model").loc[best, "rmse"]
    print(f"-> modèle retenu : {best} | erreur {100 * (1 - cur / ref):.0f} % plus faible que la moyenne du pays\n")

    print(f"Étage 2 (ROA -> Z-score) : {len(zdata)} lignes | entraînement : {int(res_z.n_train[0])}, "
          f"test : {int(res_z.n_test[0])}\n")
    print("=== Z-score bancaire : résultats sur la période de test ===")
    print(res_z[["model", "r2", "rmse", "mae"]].round(3).to_string(index=False))
    rz = res_z.set_index("model")
    print(f"-> erreur {100 * (1 - rz.loc['ridge_sur_ROA', 'rmse'] / rz.loc['moyenne_pays', 'rmse']):.0f} % "
          f"plus faible que la moyenne du pays\n")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    pd.concat([res_roa.assign(target=ROA), res_z.assign(target=ZSCORE)]).to_csv(
        DATA_DIR / "satellite_eval.csv", index=False)
    bundles = fit_final(data, zdata, res_roa)
    print(f"=== Contrôle de bon sens (modèle {best}, point de départ : {REFERENCE_COUNTRY}, dernière année) ===")
    print(sign_check(bundles[ROA], data).to_string(index=False))
    print(f"\nModèles sauvegardés dans {DATA_DIR}")


if __name__ == "__main__":
    main()
