"""
Comparaison de modèles pour le signal IA (3 classes : Vente / Neutre / Achat).

Mêmes données, même cible, mêmes folds temporels (TimeSeriesSplit + gap) que train_model.py.
Ne modifie ni le modèle ni les logs du projet : écrit seulement
  ai/docs/model_comparison.csv  et  ai/docs/model_comparison.md

Usage :  cd ai && python compare_models.py [--quick]
"""
import argparse
import json
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score
from sklearn.model_selection import TimeSeriesSplit
from sklearn.preprocessing import RobustScaler
from sklearn.utils.class_weight import compute_sample_weight
import lightgbm as lgb
import xgboost as xgb

warnings.filterwarnings("ignore")

AI_DIR = Path(__file__).parent
DATA = AI_DIR / "processed_data.parquet"
META = json.loads((AI_DIR / "models" / "model_metadata.json").read_text(encoding="utf-8"))
FEATURES = META["feature_cols"]
XGB_PARAMS = {k: v for k, v in META["hyperparams"].items()}
CLASS_TO_IDX = {-1: 0, 0: 1, 1: 2}
N_SPLITS = 5
SEED = 42


def load():
    df = pd.read_parquet(DATA, engine="pyarrow")
    df = df.sort_values(["date", "ticker"]).reset_index(drop=True)
    X = df[FEATURES].astype("float32")
    y = df["target_direction"].astype("float")
    ok = X.notna().all(axis=1) & y.notna()
    X, y = X[ok].reset_index(drop=True), y[ok].astype(int).reset_index(drop=True)
    n_t = df.loc[ok, "ticker"].nunique()
    return X, y, n_t


def metrics(y_val, prob):
    pred = prob.argmax(1)
    out = {
        "accuracy": accuracy_score(y_val, pred),
        "f1_macro": f1_score(y_val, pred, average="macro", zero_division=0),
    }
    try:
        out["auc_macro"] = roc_auc_score(y_val, prob, multi_class="ovr", average="macro", labels=[0, 1, 2])
    except ValueError:
        out["auc_macro"] = np.nan
    d = y_val != 1
    if d.sum() > 0 and len(np.unique(y_val[d])) > 1:
        out["auc_directional"] = roc_auc_score((y_val[d] == 2).astype(int), prob[d, 2])
    else:
        out["auc_directional"] = np.nan
    pd_mask = d & (pred != 1)
    out["directional_precision"] = accuracy_score(y_val[pd_mask], pred[pd_mask]) if pd_mask.sum() else np.nan
    return out


def make_models(quick):
    n_est = 150 if quick else 300
    xgb_fixed = dict(XGB_PARAMS, n_estimators=n_est)
    return {
        "Référence (classe majoritaire)": ("dummy", None),
        "Régression logistique": ("lr", None),
        "Random Forest": ("rf", None),
        "LightGBM": ("lgb", None),
        "XGBoost (sans arrêt précoce)": ("xgb", xgb_fixed),
        "XGBoost (config du projet, arrêt précoce)": ("xgb_es", XGB_PARAMS),
    }


def fit_predict(kind, params, Xtr, ytr, Xva, yva, w, quick):
    if kind == "dummy":
        prior = np.bincount(ytr, minlength=3) / len(ytr)
        return np.tile(prior, (len(Xva), 1))
    if kind == "lr":
        m = LogisticRegression(max_iter=1000, C=0.1, class_weight="balanced")
        m.fit(Xtr, ytr)
        return m.predict_proba(Xva)
    if kind == "rf":
        m = RandomForestClassifier(n_estimators=100 if quick else 250, max_depth=8, min_samples_leaf=100,
                                   max_samples=0.3, class_weight="balanced_subsample",
                                   n_jobs=-1, random_state=SEED)
        m.fit(Xtr, ytr)
        return m.predict_proba(Xva)
    if kind == "lgb":
        m = lgb.LGBMClassifier(objective="multiclass", n_estimators=150 if quick else 300, learning_rate=0.02,
                               num_leaves=15, max_depth=4, subsample=0.8, subsample_freq=1,
                               colsample_bytree=0.8, reg_alpha=1.0, reg_lambda=1.0,
                               min_child_weight=5, random_state=SEED, n_jobs=-1, verbose=-1)
        m.fit(Xtr, ytr, sample_weight=w)
        return m.predict_proba(Xva)
    if kind == "xgb":
        m = xgb.XGBClassifier(**params)
        m.fit(Xtr, ytr, sample_weight=w, verbose=False)
        return m.predict_proba(Xva)
    if kind == "xgb_es":
        m = xgb.XGBClassifier(**params, early_stopping_rounds=50)
        m.fit(Xtr, ytr, sample_weight=w, eval_set=[(Xva, yva)], verbose=False)
        return m.predict_proba(Xva)


def md_table(df):
    cols = ["model"] + list(df.columns)
    lines = ["| " + " | ".join(cols) + " |", "|" + "|".join(["---"] * len(cols)) + "|"]
    for name, row in df.iterrows():
        lines.append("| " + " | ".join([str(name)] + [str(v) for v in row]) + " |")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true", help="moins d'arbres, pour tester vite")
    args = ap.parse_args()

    X, y, n_t = load()
    gap = 5 * n_t
    print(f"{len(X):,} lignes, {n_t} tickers, gap={gap}, {len(FEATURES)} variables", flush=True)
    y_idx = y.map(CLASS_TO_IDX).to_numpy()
    models = make_models(args.quick)
    rows = []
    for f, (tr, va) in enumerate(TimeSeriesSplit(n_splits=N_SPLITS, gap=gap).split(X), 1):
        sc = RobustScaler()
        Xtr, Xva = sc.fit_transform(X.iloc[tr]), sc.transform(X.iloc[va])
        ytr, yva = y_idx[tr], y_idx[va]
        w = compute_sample_weight("balanced", ytr)
        for name, (kind, params) in models.items():
            t0 = time.time()
            prob = fit_predict(kind, params, Xtr, ytr, Xva, yva, w, args.quick)
            r = metrics(yva, prob)
            r.update(model=name, fold=f, seconds=time.time() - t0)
            rows.append(r)
            print(f"fold {f} | {name:45s} | AUC dir={r['auc_directional']:.4f} | AUC macro={r['auc_macro']:.4f} "
                  f"| F1={r['f1_macro']:.4f} | {r['seconds']:.0f}s", flush=True)

    res = pd.DataFrame(rows)
    out = AI_DIR / "docs"
    out.mkdir(exist_ok=True)
    res.to_csv(out / "model_comparison_folds.csv", index=False)
    cols = ["auc_directional", "auc_macro", "f1_macro", "accuracy", "directional_precision", "seconds"]
    g = res.groupby("model", sort=False)[cols]
    mean, std = g.mean(), g.std()
    tab = pd.DataFrame({c: [f"{mean.loc[m, c]:.3f} ± {std.loc[m, c]:.3f}" for m in mean.index] for c in cols}, index=mean.index)
    tab.columns = ["AUC directionnelle", "AUC macro (OvR)", "F1 macro", "Accuracy", "Précision directionnelle", "Temps/fold (s)"]
    tab.to_csv(out / "model_comparison.csv", encoding="utf-8")
    ref = res[res.model == "XGBoost (sans arrêt précoce)"].set_index("fold")["auc_directional"]
    wins = {m: int((ref > res[res.model == m].set_index("fold")["auc_directional"]).sum()) for m in mean.index}
    md = ["# Comparaison de modèles — signal IA (3 classes)\n",
          f"Même données ({len(X):,} lignes, {n_t} tickers), mêmes {N_SPLITS} folds temporels avec gap de {gap} lignes.\n",
          md_table(tab), "\n",
          "Folds (sur 5) où XGBoost sans arrêt précoce bat chaque modèle en AUC directionnelle :\n"]
    md += [f"- {m} : {w}/5" for m, w in wins.items() if m != "XGBoost (sans arrêt précoce)"]
    (out / "model_comparison.md").write_text("\n".join(md), encoding="utf-8")
    print("\n" + tab.to_string(), flush=True)
    print(wins)


if __name__ == "__main__":
    main()
