"""
Variables d'entrée du modèle XGBoost pour l'endpoint /api/ai/predict.

Le modèle est entraîné sur 28 variables (models/model_metadata.json). Un seul chandelier ne permet pas de
calculer les moyennes mobiles, le RSI, etc. : il faut l'historique. Deux façons de fournir les 28 variables :
  - envoyer l'historique (candles) : elles sont recalculées avec data_pipeline.compute_features,
    exactement comme à l'entraînement et comme pour le backtesting (une seule source de vérité) ;
  - envoyer directement les 28 valeurs (features, ou à plat dans le JSON).
Si des variables manquent, on ne les remplace PAS par 0 (ce qui fausserait le signal en silence) :
l'appelant reçoit un signal NEUTRE marqué degraded=True avec la liste des variables manquantes.
"""
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd

from data_pipeline import compute_features, apply_relative_to_market_return


def features_from_candles(candles: pd.DataFrame, feature_cols: List[str]) -> Dict[str, float]:
    """Les variables du dernier chandelier, calculées sur tout l'historique fourni."""
    df = candles.copy()
    df["ticker"] = "ASSET"
    df["date"] = pd.to_datetime(df["time"].str.slice(0, 10))
    feats = compute_features(df).sort_values("date").reset_index(drop=True)
    if feats.empty:
        raise ValueError("Historique insuffisant pour calculer les indicateurs.")
    feats = apply_relative_to_market_return(feats)
    raw = feats[feature_cols].astype("float64").replace([np.inf, -np.inf], np.nan).fillna(0.0)
    return {c: float(raw.iloc[-1][c]) for c in feature_cols}


def resolve_features(provided: Dict[str, float], feature_cols: List[str]) -> Tuple[Dict[str, float], List[str]]:
    """(valeurs utilisables, variables manquantes ou non finies) pour les variables attendues par le modèle."""
    values, missing = {}, []
    for c in feature_cols:
        v = provided.get(c)
        try:
            ok = v is not None and np.isfinite(float(v))
        except (TypeError, ValueError):
            ok = False
        if ok:
            values[c] = float(v)
        else:
            missing.append(c)
    return values, missing
