"""
Parité entraînement / inférence pour /api/ai/predict (lancer depuis ai/ : python -m pytest tests -q).

Le modèle utilise 28 variables. L'endpoint doit soit les recalculer depuis l'historique (comme à l'entraînement et
comme le backtesting), soit exiger les 28 valeurs ; jamais compléter par des zéros.
"""
import numpy as np
import pandas as pd
import pytest

import backtest_signals
from backtest_signals import signals_for
from predict_features import features_from_candles, resolve_features
from train_model import predict as ml_predict


def _candles(n=260, seed=1):
    rng = np.random.default_rng(seed)
    close = 50 * np.exp(np.cumsum(rng.normal(0, 0.015, n)))
    open_ = np.r_[close[0], close[:-1]]
    return pd.DataFrame({
        "time": pd.date_range("2021-01-04", periods=n, freq="B").strftime("%Y-%m-%d"),
        "open": open_, "high": np.maximum(open_, close) * 1.005, "low": np.minimum(open_, close) * 0.995,
        "close": close, "volume": rng.integers(1_000, 50_000, n).astype(float),
    })


@pytest.fixture(scope="module")
def model():
    return backtest_signals._model.get()


def test_all_model_features_are_computed_from_candles(model):
    _, _, cols = model
    feats = features_from_candles(_candles(), cols)
    assert set(feats) == set(cols) and len(cols) == 28
    assert all(np.isfinite(v) for v in feats.values())


def test_predict_from_candles_matches_backtest_signal(model):
    """Même historique -> même probabilité que le signal utilisé par le backtesting (dernier jour)."""
    m, sc, cols = model
    candles = _candles()
    res = ml_predict(features_from_candles(candles, cols), confidence_threshold=0.60)
    ref = signals_for(candles, m, sc, cols, threshold=0.60).iloc[-1]
    assert res["probabilities"]["buy"] == pytest.approx(float(ref["p_buy"]), abs=1e-3)
    assert res["probabilities"]["sell"] == pytest.approx(float(ref["p_sell"]), abs=1e-3)
    assert res["prediction"] == int(ref["signal"])


def test_resolve_features_reports_missing_and_non_finite(model):
    _, _, cols = model
    full = {c: 1.0 for c in cols}
    values, missing = resolve_features(full, cols)
    assert missing == [] and len(values) == 28
    partial = dict(full)
    del partial["rsi_14"]
    partial["macd"] = float("nan")
    partial["bb_upper"] = "abc"
    _, missing = resolve_features(partial, cols)
    assert set(missing) == {"rsi_14", "macd", "bb_upper"}


def test_old_eleven_field_payload_is_incomplete(model):
    """Le contrat historique (11 champs) ne couvre pas les 28 variables : il ne doit plus être complété par 0."""
    _, _, cols = model
    old = {"sma_20": 50.0, "sma_50": 49.0, "rsi_14": 55.0, "macd": 0.1, "macd_signal": 0.1, "macd_hist": 0.0,
           "volatility_30d": 20.0, "log_return_1d": 0.001, "price_to_sma20": 1.01,
           "candle_range_pct": 1.0, "volume_zscore": 0.2}
    _, missing = resolve_features(old, cols)
    assert len(missing) == 28 - 11


# ---- Endpoint complet (nécessite d'importer ai_server et toutes ses dépendances) ----
@pytest.fixture(scope="module")
def client(model):
    ai_server = pytest.importorskip("ai_server")
    from fastapi.testclient import TestClient
    m, sc, cols = model
    ai_server.state.ml_model, ai_server.state.ml_scaler, ai_server.state.ml_features = m, sc, cols
    return TestClient(ai_server.app)


def _body(**extra):
    return {"ticker": "BIAT", **extra}


def test_endpoint_with_candles_is_not_degraded(client):
    r = client.post("/api/ai/predict", json=_body(candles=_candles().to_dict(orient="records")))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["degraded"] is False and j["missing_features"] == []
    assert j["prediction"] in (-1, 0, 1)
    assert set(j["probabilities"]) == {"sell", "neutral", "buy"}


def test_endpoint_with_incomplete_features_returns_neutral_degraded(client):
    r = client.post("/api/ai/predict", json=_body(close=50.0, sma_20=49.0, rsi_14=60.0))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["degraded"] is True and j["prediction"] == 0 and j["action"] == "HOLD"
    assert "bb_upper" in j["missing_features"]


def test_endpoint_with_all_28_features_flat_or_nested(client, model):
    _, _, cols = model
    feats = features_from_candles(_candles(), cols)
    for body in (_body(**feats), _body(features=feats)):
        r = client.post("/api/ai/predict", json=body)
        assert r.status_code == 200, r.text
        assert r.json()["degraded"] is False


def test_endpoint_rejects_too_short_history(client):
    r = client.post("/api/ai/predict", json=_body(candles=_candles(10).to_dict(orient="records")))
    assert r.status_code == 422
