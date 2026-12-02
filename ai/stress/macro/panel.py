"""
Chargement et préparation du panel World Bank (pays x année).

Choix documentés :
  - le taux d'intérêt réel (53 % de valeurs) et la dette publique (23 %) sont écartés :
    ils feraient chuter le nombre de lignes exploitables ;
  - le taux de change est converti en variation annuelle (%) : son niveau n'est
    pas comparable d'un pays à l'autre (dinar, livre, riyal ...) ;
  - les valeurs extrêmes sont winsorisées (1 % / 99 %), notamment la crise
    du Liban 2020-2023.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
PANEL_PARQUET = DATA_DIR / "macro_panel.parquet"
PANEL_CSV = DATA_DIR / "macro_panel.csv"

# Variables explicatives retenues (X) et indicateurs bancaires cibles (Y)
FEATURES = ["gdp_growth", "inflation", "unemployment", "fx_change", "credit_private_gdp"]
TARGETS = ["bank_roa", "bank_zscore"]

LABELS = {
    "gdp_growth": "Croissance du PIB (%)",
    "inflation": "Inflation (%)",
    "unemployment": "Chômage (%)",
    "fx_change": "Variation du taux de change (%)",
    "credit_private_gdp": "Crédit privé (% du PIB)",
    "bank_roa": "ROA bancaire (%)",
    "bank_zscore": "Z-score bancaire",
}


def load_panel(winsorize: bool = True, limits: tuple[float, float] = (0.01, 0.99)) -> pd.DataFrame:
    """Charge le panel, ajoute `fx_change` et winsorise les variables utiles."""
    if PANEL_PARQUET.exists():
        df = pd.read_parquet(PANEL_PARQUET)
    elif PANEL_CSV.exists():
        df = pd.read_csv(PANEL_CSV)
    else:
        raise FileNotFoundError(
            "Panel introuvable. Lancer d'abord : python -m stress.macro.ingestion"
        )
    df = df.sort_values(["country", "year"]).reset_index(drop=True)
    df["fx_change"] = df.groupby("country")["exchange_rate"].pct_change() * 100
    if winsorize:
        for col in FEATURES + TARGETS:
            lo, hi = df[col].quantile(limits[0]), df[col].quantile(limits[1])
            df[col] = df[col].clip(lo, hi)
    return df
