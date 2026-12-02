"""
Endpoints FastAPI du stress testing macro-financier (monté dans ai_server.py) :

  GET  /api/ai/stress/macro/status        artefacts disponibles, pays, niveaux, années de stress
  GET  /api/ai/stress/macro/baseline      historique + prévisions 2025-2032 (IC 95 %) + comparaison des modèles
  GET  /api/ai/stress/macro/model         modèle satellite : comparaison, choix, signes économiques
  GET  /api/ai/stress/macro/scenarios     chocs calibrés, trajectoires ROA / Z-score, résumé par scénario
  GET  /api/ai/stress/macro/sensitivity   effet de chaque variable choquée SEULE
  GET  /api/ai/stress/macro/xai           SHAP (global + dégradation) et LIME, avec lecture conjointe
  POST /api/ai/stress/macro/run           scénario personnalisé (chocs choisis par l'utilisateur)

Les prévisions (longues : LSTM) ne sont PAS recalculées à la volée : elles sont produites par
`python -m stress.macro.forecasting`, puis lues ici. Les scénarios et SHAP/LIME, rapides, sont
recalculés et mis en cache tant que les fichiers sources ne changent pas.
"""
from __future__ import annotations

import json
import threading
from typing import Dict, Literal

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from . import forecasting, satellite, scenarios
from .panel import DATA_DIR, FEATURES, LABELS, load_panel
from .satellite import REFERENCE_COUNTRY, ROA, ZSCORE

router = APIRouter(prefix="/api/ai/stress/macro", tags=["stress-macro"])

Level = Literal["faible", "moyen", "severe"]
_cache: dict = {}
_lock = threading.Lock()


# ------------------------------------------------------------------ utilitaires
def _records(df: pd.DataFrame) -> list:
    """DataFrame -> liste de dictionnaires JSON (NaN devient null)."""
    return json.loads(df.to_json(orient="records", force_ascii=False))


def _mtime(path) -> float:
    return path.stat().st_mtime if path.exists() else 0.0


def _forecast_file(country: str):
    return DATA_DIR / f"forecast_baseline_{country}.csv"


def _need(path, hint: str):
    if not path.exists():
        raise HTTPException(status_code=409, detail=f"{path.name} introuvable. {hint}")


def _check_country(country: str) -> str:
    country = country.upper()
    if not _forecast_file(country).exists():
        raise HTTPException(
            status_code=404,
            detail=f"Aucune prévision pour « {country} ». "
                   f"Lancer : python -m stress.macro.forecasting --country {country}")
    if not (DATA_DIR / "macro_satellite_bank_roa.joblib").exists():
        raise HTTPException(status_code=409,
                            detail="Modèle satellite absent. Lancer : python -m stress.macro.satellite")
    return country


def _cached(name: str, country: str, extra: tuple, compute):
    """Cache invalidé dès qu'un fichier source (prévision ou modèle) est modifié."""
    key = (name, country, extra,
           _mtime(_forecast_file(country)), _mtime(DATA_DIR / "macro_satellite_bank_roa.joblib"))
    with _lock:
        if key not in _cache:
            _cache.clear() if len(_cache) > 50 else None
            _cache[key] = compute()
        return _cache[key]


def _lime_available() -> bool:
    try:
        import lime  # noqa: F401
        return True
    except ImportError:
        return False


def _unit(var: str) -> str:
    return scenarios.UNITS.get(var, "")


# ------------------------------------------------------------------- endpoints
@router.get("/status")
def status():
    countries = sorted(p.stem.replace("forecast_baseline_", "") for p in DATA_DIR.glob("forecast_baseline_*.csv"))
    return {
        "panel": (DATA_DIR / "macro_panel.parquet").exists() or (DATA_DIR / "macro_panel.csv").exists(),
        "satellite": (DATA_DIR / "macro_satellite_bank_roa.joblib").exists(),
        "forecast_countries": countries,
        "reference_country": REFERENCE_COUNTRY,
        "lime_available": _lime_available(),
        "levels": list(scenarios.LEVELS),
        "stress_years": scenarios.STRESS_YEARS,
        "variables": {f: LABELS[f] for f in FEATURES},
        "stressed_variables": list(scenarios.ADVERSE_SIGN),
    }


@router.get("/baseline")
def baseline(country: str = Query(REFERENCE_COUNTRY)):
    country = _check_country(country)
    panel = load_panel()
    hist = panel[(panel.country == country) & (panel.year >= 2000)][["year"] + forecasting.FORECAST_VARS]
    hist = hist.melt(id_vars="year", var_name="variable", value_name="value").dropna()
    fc = pd.read_csv(_forecast_file(country))
    ev_file = DATA_DIR / f"forecast_eval_{country}.csv"
    ev = pd.read_csv(ev_file) if ev_file.exists() else pd.DataFrame()
    return {
        "country": country,
        "labels": {v: LABELS[v] for v in forecasting.FORECAST_VARS},
        "history": _records(hist),
        "forecast": _records(fc),
        "evaluation": _records(ev),
        "note": "Séries annuelles courtes (≈30 points) : seul l'inflation bat les références simples ; "
                "les intervalles de confiance sont larges.",
    }


@router.get("/model")
def model():
    f = DATA_DIR / "satellite_eval.csv"
    _need(f, "Lancer : python -m stress.macro.satellite")
    ev = pd.read_csv(f)
    return {
        "train_end": satellite.TRAIN_END,
        "roa": _records(ev[ev.target == ROA]),
        "zscore": _records(ev[ev.target == ZSCORE]),
        "monotone_constraints": {LABELS[k[:-3]]: v for k, v in satellite.MONOTONE.items()},
        "features": {f: LABELS[f] for f in FEATURES},
        "design": ["Panel de 12 pays avec effets fixes pays", "Macro lissée sur 3 ans",
                   "Validation chronologique (test 2015-2021)",
                   "Étage 1 : macro -> ROA (XGBoost contraint)", "Étage 2 : ROA -> Z-score (Ridge)"],
    }


def _scenarios_payload(country: str) -> dict:
    paths, summary, sens, shocks, actual = scenarios.run_scenarios(country)
    shock_rows = [{"variable": v, "label": LABELS[v], "unit": _unit(v),
                   "direction": "baisse" if scenarios.ADVERSE_SIGN[v] < 0 else "hausse",
                   **{lvl: float(shocks.loc[v, lvl]) for lvl in scenarios.LEVELS},
                   "n_episodes": int(shocks.loc[v, "n_episodes"])} for v in shocks.index]
    sens = sens.assign(label=sens["variable"].map(LABELS))
    return {
        "country": country,
        "actual": actual,
        "shocks": shock_rows,
        "profile": {"years": scenarios.STRESS_YEARS, "shares": scenarios.PROFILE},
        "summary": _records(summary),
        "paths": _records(paths),
        "sensitivity": _records(sens),
    }


@router.get("/scenarios")
def get_scenarios(country: str = Query(REFERENCE_COUNTRY)):
    country = _check_country(country)
    return _cached("scenarios", country, (), lambda: _scenarios_payload(country))


@router.get("/sensitivity")
def sensitivity(country: str = Query(REFERENCE_COUNTRY), level: Level = "severe"):
    country = _check_country(country)
    payload = _cached("scenarios", country, (), lambda: _scenarios_payload(country))
    rows = [r for r in payload["sensitivity"] if r["niveau"] == level]
    rows.sort(key=lambda r: r["d_roa_pire"])
    total = next(r for r in payload["summary"] if r["scenario"] == level)["d_roa_pire"]
    return {"country": country, "level": level, "rows": rows,
            "total_d_roa": total, "sum_isolated_d_roa": float(sum(r["d_roa_pire"] for r in rows))}


def _xai_payload(country: str, level: str) -> dict:
    from . import xai
    bundle = satellite.load_satellite()[ROA]
    gi = xai.global_importance(bundle)
    table, info = xai.explain_degradation(country, level)
    return {"country": country, "level": level, "global": _records(gi),
            "drivers": _records(table), "info": info, "agreement": xai.agreement(table)}


@router.get("/xai")
def get_xai(country: str = Query(REFERENCE_COUNTRY), level: Level = "severe"):
    country = _check_country(country)
    try:
        return _cached("xai", country, (level,), lambda: _xai_payload(country, level))
    except ImportError as e:
        raise HTTPException(status_code=501, detail=f"Bibliothèque manquante : {e}")


class RunRequest(BaseModel):
    country: str = REFERENCE_COUNTRY
    shocks: Dict[str, float] = Field(..., description="taille du choc par variable (>= 0, unité de la variable)")


@router.post("/run")
def run_custom(req: RunRequest):
    country = _check_country(req.country)
    allowed = set(scenarios.ADVERSE_SIGN)
    unknown = set(req.shocks) - allowed
    if unknown:
        raise HTTPException(status_code=422, detail=f"Variables inconnues : {sorted(unknown)} (valides : {sorted(allowed)})")
    bounds = scenarios.calibrate_shocks()
    for var, size in req.shocks.items():
        cap = 2 * float(bounds.loc[var, "severe"])
        if size < 0 or size > cap:
            raise HTTPException(status_code=422, detail=f"{var} : choc entre 0 et {cap:.1f} {_unit(var)}")
    base = scenarios.baseline_path(country)
    base_pred = scenarios._predict(base, country)
    pred = scenarios._predict(scenarios.stressed_path(base, req.shocks), country)
    out = lambda d, name: _records(d.reset_index().assign(scenario=name))  # noqa: E731
    return {"country": country, "shocks": req.shocks,
            "impact": scenarios._impact(pred, base_pred),
            "paths": out(base_pred, "baseline") + out(pred, "personnalise")}
