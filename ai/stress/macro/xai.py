"""
Explicabilité (XAI) du modèle satellite ROA : SHAP et LIME.

Trois lectures, de la plus globale à la plus locale :
  1. importance GLOBALE (SHAP) : quelles variables pèsent le plus sur le ROA, en moyenne ;
  2. ce qui DÉGRADE le ROA entre la baseline et le scénario sévère, à l'année du pire point :
     écart de contribution SHAP de chaque variable (baseline -> sévère) ;
  3. LIME (explication locale par un modèle linéaire autour du point sévère), converti en
     contribution à la dégradation, puis COMPARÉ à SHAP : si les deux désignent les mêmes
     variables, la conclusion est robuste ; sinon il faut investiguer.

Les indicatrices pays sont regroupées sous « Effet pays (niveau structurel) ».
LIME demande la bibliothèque `lime` (pip install lime) ; sans elle, seul SHAP est calculé.

Usage (depuis le dossier ai/, après scenarios) :
    python -m stress.macro.xai
"""
from __future__ import annotations

import argparse

import numpy as np
import pandas as pd

from .panel import DATA_DIR, FEATURES, LABELS
from .satellite import REFERENCE_COUNTRY, ROA, SMOOTH, add_smoothed, build_X, dataset, load_satellite
from .scenarios import ADVERSE_SIGN, baseline_path, calibrate_shocks, stressed_path

COUNTRY_EFFECT = "Effet pays (niveau structurel)"


def _label(col: str) -> str:
    return LABELS[col[:-3]] if col.endswith("_m3") else COUNTRY_EFFECT


def _group(columns: list[str], values: np.ndarray) -> pd.Series:
    """Regroupe les valeurs par variable (les indicatrices pays sont additionnées)."""
    s = pd.Series(values, index=[_label(c) for c in columns])
    return s.groupby(level=0, sort=False).sum()


def _design(path: pd.DataFrame, country: str, bundle: dict) -> tuple[np.ndarray, pd.DataFrame]:
    df = add_smoothed(path.assign(country=country)).dropna(subset=SMOOTH).reset_index(drop=True)
    return df["year"].values, build_X(df, bundle["countries"])[bundle["columns"]]


def global_importance(bundle: dict, data: pd.DataFrame | None = None) -> pd.DataFrame:
    """Importance globale SHAP : moyenne de |contribution| par variable."""
    import shap
    data = data if data is not None else dataset()
    X = build_X(data, bundle["countries"])[bundle["columns"]]
    sv = shap.TreeExplainer(bundle["model"]).shap_values(X)
    absmean = np.abs(sv).mean(axis=0)
    out = _group(list(X.columns), absmean).sort_values(ascending=False)
    return pd.DataFrame({"variable": out.index, "importance_shap": out.values,
                         "part_%": 100 * out.values / out.values.sum()})


def explain_degradation(country: str = REFERENCE_COUNTRY, level: str = "severe",
                        year: int | None = None, use_lime: bool = True) -> tuple[pd.DataFrame, dict]:
    """Explique la dégradation du ROA entre la baseline et le scénario `level`."""
    import shap
    bundle = load_satellite()[ROA]
    model, cols, countries = bundle["model"], bundle["columns"], bundle["countries"]

    base = baseline_path(country)
    shocks = calibrate_shocks()
    sev = stressed_path(base, {v: float(shocks.loc[v, level]) for v in ADVERSE_SIGN})
    yrs, Xb = _design(base, country, bundle)
    _, Xs = _design(sev, country, bundle)
    pb, ps = model.predict(Xb), model.predict(Xs)
    if year is None:                                   # année du pire écart
        year = int(yrs[np.argmin(ps - pb)])
    i = int(np.where(yrs == year)[0][0])

    expl = shap.TreeExplainer(model)
    shap_b = _group(cols, expl.shap_values(Xb.iloc[[i]])[0])
    shap_s = _group(cols, expl.shap_values(Xs.iloc[[i]])[0])
    delta = (shap_s - shap_b)
    xb = Xb.iloc[i][SMOOTH].astype(float)
    xs = Xs.iloc[i][SMOOTH].astype(float)

    table = pd.DataFrame({
        "variable": delta.index,
        "baseline": [xb[f"{f}_m3"] if _lbl_is_feat(v) else np.nan
                     for v, f in zip(delta.index, [_feat(v) for v in delta.index])],
        "sévère": [xs[f"{f}_m3"] if _lbl_is_feat(v) else np.nan
                   for v, f in zip(delta.index, [_feat(v) for v in delta.index])],
        "Δ ROA (SHAP)": delta.values,
    })
    info = {"year": year, "roa_base": float(pb[i]), "roa_sev": float(ps[i]),
            "delta_total": float(ps[i] - pb[i])}

    table["Δ ROA (LIME)"] = np.nan
    info["lime"] = "non calculé"
    if use_lime:
        try:
            from lime.lime_tabular import LimeTabularExplainer
        except ImportError:
            info["lime"] = "bibliothèque `lime` absente (pip install lime)"
        else:
            data = dataset()
            Xm = data[SMOOTH].values

            def predict_macro(M: np.ndarray) -> np.ndarray:
                df = pd.DataFrame(M, columns=SMOOTH)
                df["country"] = country
                return model.predict(build_X(df, countries)[cols])

            lime = LimeTabularExplainer(Xm, feature_names=SMOOTH, mode="regression",
                                        discretize_continuous=False, random_state=0)
            exp = lime.explain_instance(xs.values, predict_macro, num_features=len(SMOOTH),
                                        num_samples=3000)
            w = dict(exp.as_list())
            contrib = {f: w[f] * (xs[f] - xb[f]) for f in SMOOTH}
            for f in SMOOTH:
                table.loc[table.variable == LABELS[f[:-3]], "Δ ROA (LIME)"] = contrib[f]
            info["lime"] = "ok"

    # parts relatives (sur les variables réellement choquées) : SHAP et LIME n'ont pas la même
    # échelle (LIME = pente locale x variation), on compare donc des PARTS, pas des valeurs.
    shocked = table["baseline"].notna() & ((table["sévère"] - table["baseline"]).abs() > 1e-9)
    for col, out in (("Δ ROA (SHAP)", "part SHAP %"), ("Δ ROA (LIME)", "part LIME %")):
        tot = table.loc[shocked, col].abs().sum()
        table[out] = np.where(shocked & (tot > 0), 100 * table[col].abs() / (tot if tot > 0 else 1), np.nan)
    return table, info


def _feat(label: str) -> str | None:
    for f in FEATURES:
        if LABELS[f] == label:
            return f
    return None


def _lbl_is_feat(label: str) -> bool:
    return _feat(label) is not None


def agreement(table: pd.DataFrame) -> dict:
    """Lecture conjointe SHAP / LIME sur les variables macro réellement choquées."""
    t = table.dropna(subset=["part SHAP %", "part LIME %"])
    if t.empty:
        return {"verdict": "LIME non disponible"}
    top_shap = t.sort_values("part SHAP %", ascending=False).variable.tolist()[:2]
    top_lime = t.sort_values("part LIME %", ascending=False).variable.tolist()[:2]
    same_top1 = top_shap[0] == top_lime[0]
    same_top2 = set(top_shap) == set(top_lime)
    # le sens n'est comparé que sur les variables dont l'effet SHAP est matériel (>= 5 % du plus grand) :
    # un effet quasi nul (ex. +0.00 sous contrainte monotone) a un signe sans signification.
    material = t["Δ ROA (SHAP)"].abs() >= 0.05 * t["Δ ROA (SHAP)"].abs().max()
    tm = t[material]
    same_sign = bool((np.sign(tm["Δ ROA (SHAP)"]) == np.sign(tm["Δ ROA (LIME)"])).all())
    if same_top1 and same_sign and same_top2:
        verdict = "conclusion ROBUSTE : SHAP et LIME désignent les mêmes variables, dans le même sens"
    elif same_top1 and same_sign:
        verdict = (f"ROBUSTE sur la variable principale ({top_shap[0]}) et sur le sens des effets ; "
                   "les variables secondaires divergent (variables corrélées entre elles) : à investiguer")
    else:
        verdict = "à INVESTIGUER : SHAP et LIME divergent sur la variable principale ou le sens"
    return {"top2_shap": top_shap, "top2_lime": top_lime, "meme_variable_n1": same_top1,
            "memes_signes": same_sign, "verdict": verdict}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--country", default=REFERENCE_COUNTRY)
    ap.add_argument("--level", default="severe", choices=["faible", "moyen", "severe"])
    args = ap.parse_args()

    bundle = load_satellite()[ROA]
    print("=== 1. Importance globale des variables sur le ROA (SHAP, moyenne de |contribution|) ===")
    gi = global_importance(bundle)
    print(gi.round(3).to_string(index=False))

    table, info = explain_degradation(args.country, args.level)
    print(f"\n=== 2. Pourquoi le ROA baisse en scénario « {args.level} » ({args.country}, {info['year']}) ===")
    print(f"ROA baseline {info['roa_base']:.2f} % -> ROA {args.level} {info['roa_sev']:.2f} % "
          f"(écart {info['delta_total']:+.2f})\n")
    t = table.copy()
    t["_abs"] = t["Δ ROA (SHAP)"].abs()
    print(t.sort_values("_abs", ascending=False).drop(columns="_abs").round(3).to_string(index=False))
    print(f"\nLIME : {info['lime']}")

    ag = agreement(table)
    print("\n=== 3. Lecture conjointe SHAP / LIME ===")
    for k, v in ag.items():
        print(f"  {k}: {v}")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    gi.to_csv(DATA_DIR / "xai_global.csv", index=False)
    table.to_csv(DATA_DIR / f"xai_drivers_{args.country}_{args.level}.csv", index=False)
    print(f"\nSauvegardé dans {DATA_DIR}")


if __name__ == "__main__":
    main()
