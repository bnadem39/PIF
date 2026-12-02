"""
Ingestion des données World Bank pour le stress testing macro-financier.

Construit un panel « une ligne = un pays pour une année » avec :
  - des variables macro (X) : PIB, inflation, chômage, taux, change, ...
  - des indicateurs de santé bancaire (Y) : Z-score, NPL, capital, ROA.

Usage (depuis le dossier ai/) :
    python -m stress.macro.ingestion --check   # vérifie seulement les codes
    python -m stress.macro.ingestion           # télécharge et sauvegarde

Sorties : ai/stress/data/macro_panel.parquet et macro_panel.csv
Aucune dépendance en plus de pandas / pyarrow (déjà dans requirements_ai.txt).
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from urllib.request import urlopen

import pandas as pd

API = "https://api.worldbank.org/v2"
DATA_DIR = Path(__file__).resolve().parent.parent / "data"
OUT_PARQUET = DATA_DIR / "macro_panel.parquet"
OUT_CSV = DATA_DIR / "macro_panel.csv"

START, END = 1995, 2024

# Panel : Tunisie + pays comparables (plus d'observations pour XGBoost / SHAP).
COUNTRIES = {
    "TN": "Tunisie", "MA": "Maroc", "DZ": "Algérie", "EG": "Égypte",
    "JO": "Jordanie", "LB": "Liban", "TR": "Turquie", "SA": "Arabie saoudite",
    "AE": "Émirats arabes unis", "KW": "Koweït", "QA": "Qatar", "OM": "Oman",
}

# nom court -> (code indicateur, mot-clé attendu dans le nom officiel)
MACRO = {
    "gdp_growth": ("NY.GDP.MKTP.KD.ZG", "gdp growth"),
    "gdp_per_capita": ("NY.GDP.PCAP.CD", "gdp per capita"),
    "inflation": ("FP.CPI.TOTL.ZG", "inflation"),
    "unemployment": ("SL.UEM.TOTL.ZS", "unemployment"),
    "real_interest_rate": ("FR.INR.RINR", "real interest"),
    "exchange_rate": ("PA.NUS.FCRF", "exchange rate"),
    "credit_private_gdp": ("FS.AST.PRVT.GD.ZS", "credit"),
    "public_debt_gdp": ("GC.DOD.TOTL.GD.ZS", "debt"),
    "current_account_gdp": ("BN.CAB.XOKA.GD.ZS", "current account"),
}
BANK = {
    "bank_zscore": ("GFDD.SI.01", "z-score"),
    "npl_ratio": ("FB.AST.NPER.ZS", "nonperforming"),
    "bank_capital_assets": ("FB.BNK.CAPA.ZS", "capital to assets"),
    "bank_roa": ("GFDD.EI.05", "return on assets"),  # à vérifier avec --check
}
ALL = {**MACRO, **BANK}


def _get(url: str, retries: int = 3):
    last = None
    for i in range(retries):
        try:
            with urlopen(url, timeout=40) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # réseau, JSON, etc.
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"Échec de {url} : {last}")


def indicator_name(code: str):
    data = _get(f"{API}/indicator/{code}?format=json")
    if isinstance(data, list) and len(data) > 1 and data[1]:
        return data[1][0].get("name")
    return None


def check_codes() -> None:
    print("Vérification des codes d'indicateurs :\n")
    for short, (code, keyword) in ALL.items():
        name = indicator_name(code)
        if name is None:
            status = "INTROUVABLE"
        elif keyword in name.lower():
            status = "OK"
        else:
            status = "À VÉRIFIER"
        print(f"  [{status:11}] {short:22} {code:20} {name}")


def fetch_indicator(code: str) -> pd.DataFrame:
    codes = ";".join(COUNTRIES)
    base = f"{API}/country/{codes}/indicator/{code}?format=json&per_page=20000&date={START}:{END}"
    data = _get(base)
    if len(data) < 2 or not data[1]:
        data = _get(base + "&source=32")  # base GFDD
    rows = []
    for r in (data[1] if len(data) > 1 and data[1] else []):
        if r.get("value") is not None:
            rows.append((r["country"]["id"], int(r["date"]), float(r["value"])))
    return pd.DataFrame(rows, columns=["country", "year", "value"])


def build_panel() -> pd.DataFrame:
    panel = None
    for short, (code, _) in ALL.items():
        print(f"  téléchargement {short} ({code}) ...")
        df = fetch_indicator(code).rename(columns={"value": short})
        panel = df if panel is None else panel.merge(df, on=["country", "year"], how="outer")
    panel["country_name"] = panel["country"].map(COUNTRIES)
    cols = ["country", "country_name", "year"] + list(ALL)
    return panel[cols].sort_values(["country", "year"]).reset_index(drop=True)


def coverage_report(panel: pd.DataFrame) -> None:
    print("\n=== Couverture (part de valeurs renseignées, 1995-2024) ===")
    full = panel.set_index(["country", "year"])
    grid = len(COUNTRIES) * (END - START + 1)
    for short in ALL:
        n = int(full[short].notna().sum())
        print(f"  {short:22} {n:4d} / {grid}  ({100 * n / grid:5.1f} %)")
    print("\n=== Par pays : nombre d'années avec le Z-score et le ROA ===")
    for c, name in COUNTRIES.items():
        sub = panel[panel.country == c]
        print(f"  {c} {name:22} zscore={int(sub.bank_zscore.notna().sum()):2d}  roa={int(sub.bank_roa.notna().sum()):2d}")
    macro_cols = [k for k in MACRO if k != "public_debt_gdp"]
    ok = panel.dropna(subset=["bank_zscore"] + macro_cols)
    print(f"\nLignes exploitables (Z-score + macro sans dette publique) : {len(ok)}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="vérifie seulement les codes")
    args = ap.parse_args()
    if args.check:
        check_codes()
        return
    print("Téléchargement World Bank ...")
    panel = build_panel()
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    panel.to_parquet(OUT_PARQUET, index=False)
    panel.to_csv(OUT_CSV, index=False)
    print(f"\nSauvegardé : {OUT_PARQUET}\n             {OUT_CSV}")
    coverage_report(panel)


if __name__ == "__main__":
    main()
