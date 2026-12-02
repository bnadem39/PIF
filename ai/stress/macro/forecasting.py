"""
Forecasting des variables macro 2025-2032 (scénario « baseline »).

Modèles comparés : ARIMA, SARIMA, LSTM + deux références simples
(dernière valeur, moyenne des 5 dernières années) : un modèle plus complexe
ne vaut la peine que s'il bat ces références.

Procédure, pour chaque variable :
  1. validation walk-forward (fenêtre extensible) : on entraîne jusqu'à l'année t,
     on prévoit t+1 ... t+3, puis on avance d'un an ;
  2. métriques RMSE / MAE / MAPE sur ces prévisions hors échantillon ;
  3. le modèle au plus petit RMSE est retenu POUR CETTE variable ;
  4. ré-estimation sur toute la série et prévision jusqu'en 2032 avec intervalles à 95 %.

Usage (depuis le dossier ai/) :
    python -m stress.macro.forecasting                  # Tunisie, tous les modèles
    python -m stress.macro.forecasting --skip-lstm      # sans PyTorch
    python -m stress.macro.forecasting --country MA
"""
from __future__ import annotations

import argparse
import warnings
from typing import Callable

import numpy as np
import pandas as pd

from .panel import DATA_DIR, LABELS, load_panel

FORECAST_VARS = ["gdp_growth", "inflation", "unemployment", "fx_change", "credit_private_gdp"]
NON_NEGATIVE = {"unemployment", "credit_private_gdp"}
END_YEAR = 2032
MIN_TRAIN = 14          # années minimum pour entraîner avant la 1re prévision
HORIZON = 3             # horizon de la validation walk-forward (années)
SEASONAL_PERIOD = 4     # SARIMA : cycle conjoncturel d'environ 4 ans (exploratoire)
Z95 = 1.96

CANDIDATES = ("arima", "sarima", "lstm")   # modèles demandés ; naive / mean5 = références
Forecaster = Callable[[np.ndarray, int], tuple]  # (y, h) -> (mean, lower|None, upper|None)


# ---------------------------------------------------------------- modèles
def f_naive(y: np.ndarray, h: int):
    return np.full(h, y[-1]), None, None


def f_mean5(y: np.ndarray, h: int):
    return np.full(h, y[-5:].mean()), None, None


def _select_d(y: np.ndarray) -> int:
    """Ordre de différenciation : 0 si l'ADF juge la série stationnaire, sinon 1."""
    from statsmodels.tsa.stattools import adfuller
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            return 0 if adfuller(y, autolag="AIC")[1] < 0.05 else 1
    except Exception:
        return 1


def _best_arima(y: np.ndarray, h: int, seasonal: bool):
    from statsmodels.tsa.arima.model import ARIMA
    d = _select_d(y)
    rng = range(2) if seasonal else range(3)
    seas = (1, 0, 0, SEASONAL_PERIOD) if seasonal else (0, 0, 0, 0)
    best = None
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for p in rng:
            for q in rng:
                try:
                    res = ARIMA(y, order=(p, d, q), seasonal_order=seas).fit()
                except Exception:
                    continue
                if np.isfinite(res.aic) and (best is None or res.aic < best.aic):
                    best = res
        if best is None:
            return f_naive(y, h)
        fc = best.get_forecast(h)
        ci = np.asarray(fc.conf_int(alpha=0.05))
        return np.asarray(fc.predicted_mean), ci[:, 0], ci[:, 1]


def f_arima(y: np.ndarray, h: int):
    return _best_arima(y, h, seasonal=False)


def f_sarima(y: np.ndarray, h: int):
    return _best_arima(y, h, seasonal=True)


def f_lstm(y: np.ndarray, h: int, window: int = 4, hidden: int = 16, epochs: int = 250):
    """LSTM univarié, prévision récursive. Données standardisées, graine fixe."""
    import torch
    import torch.nn as nn

    torch.manual_seed(0)
    mu, sd = float(y.mean()), float(y.std()) or 1.0
    z = (y - mu) / sd
    X = np.array([z[i:i + window] for i in range(len(z) - window)], dtype=np.float32)
    Y = z[window:].astype(np.float32)
    Xt = torch.tensor(X).unsqueeze(-1)
    Yt = torch.tensor(Y).unsqueeze(-1)

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.lstm = nn.LSTM(1, hidden, batch_first=True)
            self.fc = nn.Linear(hidden, 1)

        def forward(self, x):
            out, _ = self.lstm(x)
            return self.fc(out[:, -1, :])

    net = Net()
    opt = torch.optim.Adam(net.parameters(), lr=0.01, weight_decay=1e-3)
    loss_fn = nn.MSELoss()
    for _ in range(epochs):
        opt.zero_grad()
        loss_fn(net(Xt), Yt).backward()
        opt.step()

    hist = list(z[-window:])
    preds = []
    net.eval()
    with torch.no_grad():
        for _ in range(h):
            x = torch.tensor(np.array(hist[-window:], dtype=np.float32)).view(1, window, 1)
            p = float(net(x))
            preds.append(p)
            hist.append(p)
    return np.array(preds) * sd + mu, None, None


MODELS: dict[str, Forecaster] = {
    "naive": f_naive, "mean5": f_mean5, "arima": f_arima, "sarima": f_sarima, "lstm": f_lstm,
}


# ------------------------------------------------------------- validation
def walk_forward(y: np.ndarray, fn: Forecaster, h: int = HORIZON, min_train: int = MIN_TRAIN) -> dict:
    """Validation walk-forward à fenêtre extensible. Renvoie métriques et erreurs par horizon."""
    errs = {k: [] for k in range(1, h + 1)}
    actual, pred = [], []
    for t in range(min_train, len(y) - 1):
        hh = min(h, len(y) - t)
        mean = fn(y[:t], hh)[0]
        for k in range(hh):
            errs[k + 1].append(y[t + k] - mean[k])
            actual.append(y[t + k])
            pred.append(mean[k])
    actual, pred = np.array(actual), np.array(pred)
    e = actual - pred
    nz = np.abs(actual) > 1e-6
    return {
        "rmse": float(np.sqrt(np.mean(e ** 2))),
        "mae": float(np.mean(np.abs(e))),
        "mape": float(np.mean(np.abs(e[nz] / actual[nz])) * 100) if nz.any() else float("nan"),
        "n": len(e),
        "rmse_by_h": [float(np.sqrt(np.mean(np.square(errs[k])))) if errs[k] else np.nan
                      for k in range(1, h + 1)],
    }


def _empirical_bounds(mean: np.ndarray, rmse_by_h: list[float]) -> tuple[np.ndarray, np.ndarray]:
    """Intervalle à 95 % à partir des erreurs hors échantillon (modèles sans IC analytique)."""
    base = np.array([r for r in rmse_by_h if np.isfinite(r)])
    last = base[-1] if len(base) else 0.0
    sig = np.array([
        rmse_by_h[k] if k < len(rmse_by_h) and np.isfinite(rmse_by_h[k])
        else last * np.sqrt((k + 1) / max(len(rmse_by_h), 1))
        for k in range(len(mean))
    ])
    return mean - Z95 * sig, mean + Z95 * sig


# --------------------------------------------------------------- pipeline
def _series(panel: pd.DataFrame, country: str, var: str) -> pd.Series:
    s = panel[panel.country == country].set_index("year")[var]
    s = s.reindex(range(int(s.index.min()), int(s.index.max()) + 1))
    s = s.interpolate(limit=2).dropna()
    return s


def forecast_variable(s: pd.Series, var: str, models: list[str], end_year: int = END_YEAR):
    y = s.values.astype(float)
    last_year = int(s.index.max())
    h = end_year - last_year
    rows, scores = [], {}
    for name in models:
        scores[name] = walk_forward(y, MODELS[name])
        r = scores[name]
        rows.append({"variable": var, "model": name, "rmse": r["rmse"], "mae": r["mae"],
                     "mape": r["mape"], "n_obs": r["n"]})
    pool = [m for m in scores if m in CANDIDATES] or list(scores)
    best = min(pool, key=lambda m: scores[m]["rmse"])
    ref = min((scores[m]["rmse"] for m in scores if m not in CANDIDATES), default=float("inf"))
    mean, lo, hi = MODELS[best](y, h)
    if lo is None:
        lo, hi = _empirical_bounds(mean, scores[best]["rmse_by_h"])
    if var in NON_NEGATIVE:
        mean, lo, hi = (np.clip(a, 0, None) for a in (mean, lo, hi))
    fc = pd.DataFrame({
        "year": np.arange(last_year + 1, end_year + 1), "variable": var,
        "value": mean, "lower": lo, "upper": hi, "model": best,
    })
    ev = pd.DataFrame(rows)
    ev["best"] = ev["model"] == best
    ev["beats_reference"] = scores[best]["rmse"] < ref
    return fc, ev


def run_forecast(country: str = "TN", models: list[str] | None = None,
                 variables: list[str] | None = None, end_year: int = END_YEAR):
    """Renvoie (prévisions baseline, tableau de comparaison des modèles)."""
    models = models or list(MODELS)
    variables = variables or FORECAST_VARS
    panel = load_panel()
    fcs, evs = [], []
    for var in variables:
        fc, ev = forecast_variable(_series(panel, country, var), var, models, end_year)
        fcs.append(fc)
        evs.append(ev)
    return pd.concat(fcs, ignore_index=True), pd.concat(evs, ignore_index=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--country", default="TN")
    ap.add_argument("--skip-lstm", action="store_true")
    args = ap.parse_args()
    models = [m for m in MODELS if not (args.skip_lstm and m == "lstm")]
    if "lstm" in models:
        try:
            import torch  # noqa: F401
        except ImportError:
            print("PyTorch absent : LSTM ignoré (pip install torch).")
            models.remove("lstm")

    print(f"Forecasting {args.country} jusqu'en {END_YEAR} | modèles : {', '.join(models)}\n")
    fc, ev = run_forecast(args.country, models)

    print("=== Comparaison walk-forward (RMSE hors échantillon, plus petit = mieux) ===")
    pivot = ev.pivot(index="variable", columns="model", values="rmse")[models].round(3)
    pivot["MEILLEUR"] = ev[ev.best].set_index("variable")["model"]
    pivot["bat les références ?"] = ev[ev.best].set_index("variable")["beats_reference"].map({True: "oui", False: "non"})
    print(pivot.to_string())
    print("(naive = dernière valeur, mean5 = moyenne des 5 dernières années : simples références)")

    print("\n=== Baseline 2027-2032 (valeur [borne basse ; borne haute]) ===")
    sub = fc[fc.year >= 2027]
    for var, g in sub.groupby("variable"):
        txt = "  ".join(f"{int(r.year)}: {r.value:6.2f} [{r.lower:6.2f};{r.upper:6.2f}]" for r in g.itertuples())
        print(f"{LABELS.get(var, var)} ({g.model.iloc[0]})\n  {txt}")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fc.to_csv(DATA_DIR / f"forecast_baseline_{args.country}.csv", index=False)
    ev.to_csv(DATA_DIR / f"forecast_eval_{args.country}.csv", index=False)
    print(f"\nSauvegardé dans {DATA_DIR}")


if __name__ == "__main__":
    main()
