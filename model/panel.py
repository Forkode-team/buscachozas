"""Panel distrito × año × dimensión con población INEC 2022 para TODO el país.

Dimensiones (definidas por delito y tipo de víctima del propio OIJ, sin juicios externos):
  hom        HOMICIDIO (todas las subcategorías)
  asalto_p   ASALTO contra PERSONA (robo con violencia o intimidación a una persona)
  peaton     ASALTO o HURTO cuya subvíctima es peatón, pasajero de transporte público o estudiante
  vivienda   cualquier delito cuya víctima es VIVIENDA (robo con fuerza, hurto, asalto a vivienda)
  vehiculo   ROBO DE VEHICULO + TACHA DE VEHICULO
  moto       ROBO DE VEHICULO o TACHA cuya subvíctima es moto, incluido reparto, mensajería y cobro
  comercial  víctima EDIFICACION, o persona como cliente comercial/hotel/turista (proxy de actividad no residencial)
  total      seis categorías (lo que usa el Modelo A)
"""
import json
import re
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import load  # noqa: E402

MOTOS = {
    "MOTOCICLETA [VEHICULO]",
    "MOTOCICLETA/REPARTIDOR [VEHICULO]",
    "MOTOCICLETA/MENSAJERO/COBRADOR [VEHICULO]",
}


def motorcycle_cases(frame):
    return frame.delito.isin(["ROBO DE VEHICULO", "TACHA DE VEHICULO"]) & frame.subvictima.isin(MOTOS)


DIMS = ["hom", "asalto_p", "peaton", "vivienda", "vehiculo", "moto", "comercial", "total"]

STREET = {"PEATON [PERSONA]", "PASAJERO DE TRANSPORTE PUBLICO [PERSONA]", "ESTUDIANTE [PERSONA]"}
COMMERCIAL_P = {"CLIENTE LOCAL COMERCIAL [PERSONA]", "CLIENTE HOTEL/MOTEL/PENSION [PERSONA]",
                "TURISTA/EXTRANJERO [PERSONA]"}


def loose(name):
    n = load.norm(name).replace("?", "n")
    n = re.sub(r"\(.*?\)", "", n)
    n = n.split(" o ")[-1] if " o " in n else n          # 'aguacaliente o san francisco' -> 'san francisco'
    n = re.sub(r"^(el|la|los|las) ", "", n)
    n = n.replace("puerto ", "").replace("bahia ", "")
    return " ".join(n.replace("brown", "braun").replace("monterrey", "monterry").replace("macacona", "macacoma")
                    .replace("aguabuena", "agua buena").replace("merecedes", "mercedes").split())


def population_index():
    pa = json.loads((load.CLEAN / "population_all_2022.json").read_text("utf8"))
    rows = []
    for d in pa["districts"]:
        rows.append(dict(province=d["province"], canton=d["canton"], district=d["district"],
                         population=d["population"],
                         key=load.official_key(d["province"], d["canton"], d["district"]),
                         loose=f"{load.norm(d['province'])}|{loose(d['district'])}",
                         loose_c=f"{load.norm(d['province'])}|{load.norm(d['canton'])}|{loose(d['district'])}"))
    return pd.DataFrame(rows)


def match_keys(df, pop):
    exact = set(pop.key)
    by_lc = dict(zip(pop.loose_c, pop.key))
    lc_counts = pop.loose.value_counts()
    by_l = {l: k for l, k in zip(pop.loose, pop.key) if lc_counts[l] == 1}
    combos = df[["provincia_n", "canton_n", "distrito_n"]].drop_duplicates()
    mapping = {}
    for p, c, d in combos.itertuples(index=False):
        k = f"{p}|{c}|{d}".replace("|mata platano", "|mata de platano")
        if "desconocido" in d or "desconocido" in c:
            mapping[(p, c, d)] = None
        elif k in exact:
            mapping[(p, c, d)] = k
        else:
            mapping[(p, c, d)] = by_lc.get(f"{p}|{c}|{loose(d)}") or by_l.get(f"{p}|{loose(d)}")
    return mapping


_PANEL = None
_VARIANTS = {}

# Columnas que identifican una fila del CSV (para la variante sin duplicados).
ROW_COLS = ["delito", "subdelito", "fecha", "victima", "subvictima", "edad", "medio", "provincia", "canton", "distrito"]
REPELIENDO = "REPELIENDO ACTIVIDAD CRIMINAL"


def build(variant=None):
    """Panel distrito × mes. variant (solo para pruebas de robustez):
    «sin_repeliendo»: quita los homicidios «REPELIENDO ACTIVIDAD CRIMINAL» (muertes en intervenciones policiales);
    «sin_duplicados»: quita las filas idénticas en todas las columnas (pueden ser varias víctimas o duplicados)."""
    global _PANEL
    if variant is None and _PANEL is not None:
        return _PANEL
    if variant is not None and variant in _VARIANTS:
        return _VARIANTS[variant]
    df = load.load_all()
    if variant == "sin_repeliendo":
        df = df[~((df.delito == "HOMICIDIO") & (df.subdelito == REPELIENDO))]
    elif variant == "sin_duplicados":
        df = df[~df.duplicated(ROW_COLS)]
    elif variant is not None:
        raise ValueError(f"Variante desconocida: {variant}")
    df = df.copy()
    pop = population_index()
    mapping = match_keys(df, pop)
    df["key"] = [mapping[t] for t in zip(df.provincia_n, df.canton_n, df.distrito_n)]
    unmatched = df[df.key.isna()]
    flags = pd.DataFrame({
        "hom": df.delito == "HOMICIDIO",
        "asalto_p": (df.delito == "ASALTO") & (df.victima == "PERSONA"),
        "peaton": df.delito.isin(["ASALTO", "HURTO"]) & df.subvictima.isin(STREET),
        "vivienda": df.victima == "VIVIENDA",
        "vehiculo": df.delito.isin(["ROBO DE VEHICULO", "TACHA DE VEHICULO"]),
        "moto": motorcycle_cases(df),
        "comercial": (df.victima == "EDIFICACION") | df.subvictima.isin(COMMERCIAL_P),
        "total": df.cat.notna(),
    }).astype(int)
    flags["key"], flags["year"], flags["month"] = df.key, df.year, df.month
    panel = flags.groupby(["key", "year", "month"], dropna=False)[DIMS].sum().reset_index()
    panel.attrs["unmatched_rows"] = int(len(unmatched))
    if variant is None:
        _PANEL = panel
    else:
        _VARIANTS[variant] = panel
    return panel


def reset():
    """Olvida los paneles calculados (al cambiar load.YEARS)."""
    global _PANEL
    _PANEL = None
    _VARIANTS.clear()
    load.load_all.cache_clear()


def yearly(panel=None, months=None):
    """Conteos por distrito y año (opcionalmente solo ciertos meses)."""
    p = build() if panel is None else panel
    if months is not None:
        p = p[p.month.isin(months)]
    return p.groupby(["key", "year"])[DIMS].sum()
