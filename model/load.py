"""Carga y normaliza los CSV anuales del OIJ (sin encabezado) a un DataFrame largo.

Columnas reales observadas (11): delito, subdelito, fecha, victima, subvictima, edad,
(campo vacío/género), nacionalidad, provincia, canton, distrito. Algunas filas tienen 12
campos por una coma adicional; se conservan las 3 primeras columnas, la 4.a/5.a y las 3
últimas, igual que la producción, pero se registran para auditoría.
"""
import json
import unicodedata
from functools import lru_cache
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent          # web/model
DATA = ROOT / "data"                            # small versioned inputs (INEC)
CACHE = ROOT / ".cache"                         # OIJ CSV downloads (not versioned)
RAW = CACHE                                     # oij/oij_YYYY.csv
CLEAN = DATA
WEB = ROOT.parent                               # web/

# Years of OIJ files to read. update.py sets it to the years of the model window.
YEARS = list(range(2023, 2027))

CATS = ["HURTO", "ASALTO", "ROBO", "ROBO DE VEHICULO", "TACHA DE VEHICULO", "HOMICIDIO"]


def norm(s):
    s = unicodedata.normalize("NFD", str(s or ""))
    return " ".join("".join(c for c in s if not unicodedata.combining(c)).lower().split())


def read_year(year, keep_anomalies=None):
    raw = (RAW / "oij" / f"oij_{year}.csv").read_bytes()
    text = raw.decode("cp1252")
    rows = []
    for i, line in enumerate(text.strip().splitlines()):
        f = line.split(",")
        if keep_anomalies is not None and len(f) != 11:
            keep_anomalies.append((year, i, len(f), line))
        rows.append(f[:6] + [",".join(f[6:-3])] + f[-3:])
    df = pd.DataFrame(rows, columns=["delito", "subdelito", "fecha", "victima", "subvictima", "edad",
                                     "medio", "provincia", "canton", "distrito"])
    for c in df.columns:
        df[c] = df[c].str.strip()
    df["year_file"] = year
    return df


@lru_cache(maxsize=1)
def load_all():
    df = pd.concat([read_year(y) for y in YEARS], ignore_index=True)
    df["fecha"] = pd.to_datetime(df["fecha"], format="%Y-%m-%d", errors="coerce")
    df["year"] = df["fecha"].dt.year
    df["month"] = df["fecha"].dt.month
    df["cat"] = df["delito"].map({c: i for i, c in enumerate(CATS)})
    for c in ("provincia", "canton", "distrito"):
        df[c + "_n"] = df[c].map(norm)
    return df


def population():
    return json.loads((WEB / "src" / "lib" / "population.json").read_text("utf8"))



def official_key(p, c, d):
    return f"{norm(p)}|{norm(c)}|{norm(d)}".replace("|mata platano", "|mata de platano")


def study_districts():
    """55 distritos del estudio con clave normalizada y población INEC 2022."""
    out = []
    for d in population()["districts"]:
        out.append(dict(d, key=official_key(d["province"], d["canton"], d["district"]),
                        ckey=f"{norm(d['canton'])}|{norm(d['district'])}"))
    return pd.DataFrame(out)


