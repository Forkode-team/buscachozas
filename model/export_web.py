"""Exporta el modelo C2 auditado a web/src/lib/security-model.json.

La web no recalcula la estadística: lee este archivo versionado. Así producción muestra
exactamente lo que se validó en el backtest y en el red team. Lo llama update.py, que descarga
los CSV del OIJ, fija la ventana al último mes completo y aplica los controles antes de publicar.

También escribe security-model-huella.json: la huella de los datos del OIJ que usó el modelo
(conteos por distrito y dimensión, hashes de los CSV). El cron diario de la web la compara con
los CSV vigentes para avisar si el OIJ publicó meses nuevos o revisó datos ya usados.

El archivo no contiene datos del catálogo: solo distritos, reglas de ubicación y metadatos.
"""
import datetime as dt
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog  # noqa: E402
import history  # noqa: E402
import load  # noqa: E402
import models as M  # noqa: E402
import panel as pn  # noqa: E402

MONTHS = 36
VALID_DAYS = 90
WEB = load.WEB / "src" / "lib" / "security-model.json"
HUELLA = WEB.with_name("security-model-huella.json")
MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"]
DIM_LABELS = {
    "hom": "Homicidios",
    "asalto_p": "Asaltos a personas",
    "peaton": "Asaltos y hurtos a peatones y pasajeros",
    "vivienda": "Delitos contra viviendas",
    "vehiculo": "Robo y tacha de vehículos",
    "moto": "Robo y tacha de motos (incluye reparto, mensajería y cobro)",
}


def month_label(year, month):
    return f"{MESES[month - 1]}-{year}"


def fingerprint(keys, sd, start_ym, end_ym, files):
    """Huella de los datos del OIJ que usó el modelo, para que la web detecte revisiones.

    nombres_oij: combinaciones provincia|cantón|distrito (normalizadas como load.norm) que el panel
    asignó a cada distrito del estudio. nacional: filas de la ventana por dimensión, sin emparejar
    distritos (cualquier revisión en el país cambia este número)."""
    df = load.load_all()
    df = df[df.year_file.isin([int(y) for y in files])]   # solo los CSV de la ventana (no los del historial)
    mapping = pn.match_keys(df, pn.population_index())
    ck = dict(zip(sd.index, sd.ckey))
    names = {ck[k]: [] for k in keys}
    for (p, c, d), k in sorted(mapping.items()):
        if k in ck:
            names[ck[k]].append(f"{p}|{c}|{d}")
    ym = df.year * 12 + df.month - 1
    w = df[(ym >= start_ym) & (ym <= end_ym)]
    flags = {
        "hom": w.delito == "HOMICIDIO",
        "asalto_p": (w.delito == "ASALTO") & (w.victima == "PERSONA"),
        "peaton": w.delito.isin(["ASALTO", "HURTO"]) & w.subvictima.isin(pn.STREET),
        "vivienda": w.victima == "VIVIENDA",
        "vehiculo": w.delito.isin(["ROBO DE VEHICULO", "TACHA DE VEHICULO"]),
        "moto": pn.motorcycle_cases(w),
    }
    return {
        "archivos": files,
        "fecha_max": df.fecha.max().date().isoformat(),
        "filas_ventana": int(len(w)),
        "nacional": {d: int(v.sum()) for d, v in flags.items()},
        "nombres_oij": names,
        "subvictimas": {"peaton": sorted(pn.STREET), "moto": sorted(pn.MOTOS)},
    }


POP_SERIES = json.loads((load.DATA / "inec_proy_distritos.json").read_text("utf8"))


VARIANT_LABELS = {
    "C2_pop2025": "Con la estimación de población INEC 2022",
    "C2_win24": "Con una ventana de 24 meses",
    "C2_sin_repeliendo": "Sin muertes en intervenciones policiales («repeliendo actividad criminal»)",
    "C2_sin_duplicados": "Sin filas repetidas en el registro del OIJ",
}


def robustez(r):
    return {
        "ok": int(r.pruebas_ok),
        "total": int(r.pruebas_total),
        "estabilidad": None if r.boot_estab != r.boot_estab else round(float(r.boot_estab), 2),
        "base": str(r.C2_raw),
        "variantes": {VARIANT_LABELS[c]: str(r[c]) for c in VARIANT_LABELS},
    }


def main(files, today=None, write=True, hist_files=None):
    """files: {año: {url, sha256, bytes, last_modified}} de los CSV del OIJ de la ventana.
    hist_files: los de años anteriores, solo para el historial (no entran a la huella del cron)."""
    END_YEAR, END_MONTH = catalog.END_YEAR, catalog.END_MONTH
    today = today or dt.date.today()
    p = pn.build()
    keys = M.study_keys()
    sd = load.study_districts().set_index("key")
    f = M.fit(p, END_YEAR, END_MONTH, MONTHS)
    c2 = M.model_c(f, p, END_YEAR, END_MONTH, version=2).loc[keys]
    t = catalog.district_tables()  # indexada por clave de producción (cantón|distrito)

    start_ym = END_YEAR * 12 + END_MONTH - 1 - (MONTHS - 1)
    sy, sm = divmod(start_ym, 12)
    districts = {}
    for k in keys:
        ck = sd.loc[k, "ckey"]
        r, c = t.loc[ck], c2.loc[k]
        dims = {}
        for d in DIM_LABELS:
            dims[d] = {
                "nivel": str(c[f"{d}_lvl"]),
                "n": int(c[f"{d}_n"]),
                "rr": [round(float(c[f"{d}_q05"]), 2), round(float(c[f"{d}_q50"]), 2), round(float(c[f"{d}_q95"]), 2)],
            }
        districts[ck] = {
            "distrito": sd.loc[k, "district"],
            "canton": sd.loc[k, "canton"],
            "provincia": sd.loc[k, "province"],
            "poblacion": int(round(float(c.population))),
            "veredicto": str(r.C2_verdict),
            "alerta_letal": bool(r.alert_letal),
            "dims": dims,
            "tendencia": str(r.trend),
            "pico12": bool(r.pico12),
            "pico_anual": bool(r.spike_letal),
            "favorable_fragil": bool(r.fav_fragil),
            "estricta": bool(r.estricta),
            "sensible": bool(r.sensitive2),
            "poblacion_incierta": bool(abs(r.pop2025_ratio - 1) >= 0.2),
            "comercial": round(float(r.share_comercial), 3),
            "robustez": robustez(r),
            "alertas": catalog.alerts_for(r),
        }

    nat = {d: round(float(f["nat"][d]) * 100000, 2) for d in DIM_LABELS}  # por 100.000 hab. por año
    out = {
        "version": today.strftime("%Y-%m-%d") + "-m2",
        "generado": today.isoformat(),
        "vence": (today + dt.timedelta(days=VALID_DAYS)).isoformat(),
        "ventana": {
            "desde": f"{sy}-{sm + 1:02d}",
            "hasta": f"{END_YEAR}-{END_MONTH:02d}",
            "meses": MONTHS,
            "texto": f"{month_label(sy, sm + 1)} a {month_label(END_YEAR, END_MONTH)}",
        },
        "poblacion": "Serie oficial INEC 2000-2050 por distrito (30-06-2025): promedio de la población de los meses de la ventana",
        "fuentes": [
            "https://datosabiertospj.poder-judicial.go.cr/dataset/estadisticas-policiales",
            POP_SERIES["metodologia"],
        ],
        "metodo": (
            "Bayes empírico Gamma-Poisson por dimensión con todos los distritos del país como referencia. "
            "Cada dimensión se compara con la tasa nacional mediante un intervalo del 90 %. "
            "Los homicidios y asaltos determinan la precaución alta. Cualquier dimensión alta impide la clasificación de pocos casos registrados."
        ),
        "criterios": {
            "alerta_letal": "El límite inferior del intervalo del 90 % de la tasa de homicidios es al menos 1,5 veces la nacional.",
            "alta": "Mediana al menos 1,5 veces la nacional y límite inferior por encima de la nacional.",
            "baja": "Límite superior por debajo de la nacional y al menos 5 casos esperados.",
            "incierta": "El intervalo es demasiado amplio (pocos casos) para concluir.",
        },
        "dimensiones": DIM_LABELS,
        "tasas_nacionales_100k": nat,
        "robustez": {
            "pruebas": list(VARIANT_LABELS.values()) + [
                f"Bootstrap: {catalog.BOOT_REPS} réplicas sorteando los meses; el veredicto se repite en al menos "
                f"el {round(catalog.BOOT_MIN * 100)} % de ellas"],
            "regla": ("«Pocos casos registrados» exige pasar todas las pruebas; si falla alguna se muestra «Intermedia». "
                      "Las pruebas nunca quitan una «Precaución alta» ni una alerta de homicidios. "
                      "Regla estricta: si la población INEC 2022 o la mayoría de los supuestos distintos dan "
                      "«Precaución alta», se publica «Precaución alta»."),
        },
        "distritos": districts,
        "alias": catalog.PROD_ALIASES,
        "ubicaciones": [
            {"canton": oc, "fragmento": frag, "candidatos": cands, "precision": prec, "evidencia": ev}
            for oc, frag, cands, prec, ev in catalog.OVERRIDES
        ],
    }
    hist = history.compute(END_YEAR, END_MONTH, t)
    out["historial"] = {k: v for k, v in hist.items() if k != "distritos"}
    out["historial"]["archivos"] = {str(y): v["sha256"] for y, v in sorted((hist_files or {}).items())}
    for ck, h in hist["distritos"].items():
        districts[ck]["historial"] = h
    huella = {
        "version": out["version"],
        "ventana": out["ventana"],
        "n": {k: {d: v["n"] for d, v in districts[k]["dims"].items()} for k in districts},
        **fingerprint(keys, sd, start_ym, END_YEAR * 12 + END_MONTH - 1, files),
    }
    assert all(huella["nombres_oij"].values()), "Distrito del estudio sin nombre en el OIJ"
    for loc in out["ubicaciones"]:
        unknown = [x for x in loc["candidatos"] if x not in districts]
        assert not unknown, f"Candidatos fuera del estudio: {unknown}"
    if write:
        WEB.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        # Solo para el servidor (cron de verificación): no entra al paquete del navegador.
        HUELLA.write_text(json.dumps(huella, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return out, huella
