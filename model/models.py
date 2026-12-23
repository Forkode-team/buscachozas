"""Modelos B y C según PREREGISTRATION.md, más utilidades de ventana. Modelo A en model_a.py.

Unidades: exposición en persona-años (población media de la ventana, serie INEC 2000-2050, × años).
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
import load  # noqa: E402
import panel as pn  # noqa: E402

B_DIMS = ["hom", "asalto_p", "vivienda", "vehiculo", "resto"]
C_DIMS = ["hom", "asalto_p", "peaton", "vivienda", "vehiculo", "moto"]

# Pesos de B. Punto medio de la pena (años de prisión) del delito típico de cada dimensión
# según el Código Penal de Costa Rica. Ver reports/metodologia_raw.md y D_informe_estadistico.md.
W_PENAL = {"hom": 15.0, "asalto_p": 10.0, "vivienda": 3.5, "vehiculo": 2.0, "resto": 1.5}
W_EQUAL = {d: 1.0 for d in B_DIMS}
W_HOM3 = {**W_EQUAL, "hom": 3.0}

RNG = np.random.default_rng(20261221)


def pop_table(end_year=None, end_month=12, months=36):
    """Población por distrito. Con POP_SOURCE="serie" es el promedio de la población anual de la serie
    INEC 2000-2050 sobre los meses de la ventana que termina en end_year/end_month (persona-años / años)."""
    pop = pn.population_index()[["key", "province", "canton", "district", "population"]].set_index("key")
    pop["population"] = pop["population"].astype(float)
    if POP_SOURCE == "2025":
        p25 = pop_2025()
        ratio = sum(p25.values()) / pop.population.sum()
        pop["population"] = [p25.get(k, v * ratio) for k, v in zip(pop.index, pop.population)]
    elif POP_SOURCE == "serie":
        if end_year is None:
            raise ValueError("La serie INEC necesita la ventana (end_year, end_month, months)")
        ps = pop_series(end_year, end_month, months)
        missing = sorted(set(pop.index) - set(ps))
        if missing:
            raise ValueError(f"Distritos sin población en la serie INEC: {missing[:5]}")
        pop["population"] = [ps[k] for k in pop.index]
    return pop


# "serie" = serie oficial INEC 2000-2050 (promedio de la ventana; producción desde el 22-12-2026);
# "2022" = estimación INEC 2022 (preregistro y modelos anteriores); "2025" = solo el año 2025 de la serie.
POP_SOURCE = "serie"
_SERIES = None
# Nombres de la serie 2025 (DTA 2024) -> clave de la estimación 2022 que usa el OIJ. Los distritos creados
# después (Birrisito, La Victoria, Puente Salas, Gutiérrez Braun, Lagunillas) no tienen equivalente y quedan
# fuera, igual que sus registros del OIJ; ninguno está en los 8 cantones del estudio.
SERIES_RENAMES = {
    **{f"san jose|vazquez de coronado|{d}": f"san jose|vasquez de coronado|{d}"
       for d in ("san isidro", "san rafael", "dulce nombre de jesus", "patalillo", "cascajal")},
    **{f"san jose|leon cortes castro|{d}": f"san jose|leon cortes|{d}"
       for d in ("san pablo", "san andres", "llano bonito", "san isidro", "santa cruz", "san antonio")},
    "alajuela|zarcero|tapesco": "alajuela|zarcero|tapezco",
    "cartago|jimenez|pejivalle": "cartago|jimenez|pejibaye",
    "puntarenas|monteverde|monteverde": "puntarenas|puntarenas|monteverde",
    "puntarenas|puerto jimenez|puerto jimenez": "puntarenas|golfito|puerto jimenez",
}


def _series():
    global _SERIES
    if _SERIES is None:
        data = json.loads((load.DATA / "inec_proy_distritos.json").read_text("utf8"))
        base = pn.population_index()
        by_lc = dict(zip(base.loose_c, base.key))
        keys = set(base.key)
        out = {}
        for d in data["distritos"].values():
            k = load.official_key(d["provincia"], d["canton"], d["distrito"])
            k = SERIES_RENAMES.get(k, k)
            if k not in keys:
                k = by_lc.get(f"{load.norm(d['provincia'])}|{load.norm(d['canton'])}|{pn.loose(d['distrito'])}")
            if k:
                out[k] = {int(y): float(v) for y, v in d["pob"].items()}
        _SERIES = out
    return _SERIES


def pop_series(end_year, end_month=12, months=36):
    """Promedio, mes a mes, de la población anual (30 de junio) de cada distrito en la ventana."""
    end = end_year * 12 + end_month - 1
    years = [divmod(ym, 12)[0] for ym in range(end - months + 1, end + 1)]
    return {k: sum(s[y] for y in years) / len(years) for k, s in _series().items()}


def pop_2025():
    """Población 2025 de la serie oficial INEC (WFS MGN), con la misma clave que la tabla 2022."""
    f = json.loads((load.DATA / "inec_wfs_uged_pob2025_nacional.json").read_text("utf8"))["features"]
    base = pn.population_index()
    by_lc = dict(zip(base.loose_c, base.key))
    out = {}
    for x in f:
        p = x["properties"]
        if not p["pob_est_t"]:
            continue
        k = load.official_key(p["nomb_ugep"], p["nomb_ugec"], p["nomb_uged"])
        if k not in set(base.key):
            k = by_lc.get(f"{load.norm(p['nomb_ugep'])}|{load.norm(p['nomb_ugec'])}|{pn.loose(p['nomb_uged'])}")
        if k:
            out[k] = float(p["pob_est_t"])
    return out


def window_counts(panel, end_year, end_month=12, months=36):
    """Suma de conteos por distrito en los `months` meses que terminan en end_year/end_month."""
    ym = panel.year * 12 + panel.month - 1
    end = end_year * 12 + end_month - 1
    sel = panel[(ym > end - months) & (ym <= end) & panel.key.notna()]
    c = sel.groupby("key")[pn.DIMS].sum()
    c["resto"] = c["total"] - c[["hom", "asalto_p", "vivienda", "vehiculo"]].sum(axis=1)
    c["resto"] = c["resto"].clip(lower=0)
    return c


def eb_prior(y, E, min_pop_mask):
    """Gamma(α, β) por momentos (Marshall 1991, global)."""
    y, E = y[min_pop_mask], E[min_pop_mask]
    m = y.sum() / E.sum()
    r = y / E
    s2 = (E * (r - m) ** 2).sum() / E.sum()
    var = s2 - m / E.mean()
    var = max(var, (m ** 2) * 1e-3)
    return m ** 2 / var, m / var


def fit(panel, end_year, end_month=12, months=36, min_pop=1000, thin=None, pop_scale=None):
    """Posteriores EB por distrito y dimensión. Devuelve dict con alpha/beta posteriores y tasas nacionales.
    thin: fracción de registros conservados (simula registros faltantes al azar).
    pop_scale: dict key -> factor multiplicativo de la población (sensibilidad del denominador)."""
    pop = pop_table(end_year, end_month, months).copy()
    pop["population"] = pop["population"].astype(float)
    if pop_scale:
        for k, s in pop_scale.items():
            pop.loc[k, "population"] = pop.loc[k, "population"] * s
    c = window_counts(panel, end_year, end_month, months).reindex(pop.index).fillna(0)
    if thin is not None:
        c = c.apply(lambda col: RNG.binomial(col.astype(int), thin)).astype(float)
    E = pop.population.values * months / 12.0
    mask = pop.population.values >= min_pop
    res = {"keys": pop.index, "E": E, "pop": pop, "counts": c, "months": months,
           "nat": {}, "a": {}, "b": {}}
    dims = sorted(set(B_DIMS + C_DIMS + ["comercial", "total"]))
    for d in dims:
        y = c[d].values.astype(float)
        a0, b0 = eb_prior(y, E, mask)
        res["nat"][d] = y.sum() / E.sum()
        res["a"][d], res["b"][d] = a0 + y, b0 + E
    return res


def rr_quantiles(f, d, q=(0.05, 0.5, 0.95)):
    a, b, lam = f["a"][d], f["b"][d], f["nat"][d]
    return {qq: stats.gamma.ppf(qq, a, scale=1 / b) / lam for qq in q}


def level(q05, q50, q95, expected=None, min_expected=5.0):
    """Nivel por dimensión. Con `expected` (casos esperados a la tasa nacional en la ventana),
    «Baja» exige expected >= min_expected; si no, es «Incierta» (C2, posterior al red team:
    evita que «Baja» salga solo del prior en distritos pequeños con 0 hechos)."""
    lv = np.where((q50 >= 1.5) & (q05 >= 1.0), "Alta",
         np.where(q95 <= 1.0, "Baja",
         np.where(q95 / np.maximum(q05, 1e-9) > 4, "Incierta", "Media")))
    if expected is not None:
        lv = np.where((lv == "Baja") & (np.asarray(expected) < min_expected), "Incierta", lv)
    return lv


def recent_hom_12m(panel, end_year, end_month=12, factor=2.0, min_n=3):
    """C2: homicidios de los últimos 12 meses >= factor × tasa nacional de esos meses y >= min_n.
    Mismo umbral que P1, aplicado al último año conocido (no al año evaluado)."""
    pop = pop_table(end_year, end_month, 12)
    c = window_counts(panel, end_year, end_month, 12).reindex(pop.index).fillna(0)
    nat = c.hom.sum() / pop.population.sum()
    return ((c.hom / pop.population) >= factor * nat) & (c.hom >= min_n)


def trend(panel, end_year, end_month=12):
    """Últimos 12 meses frente a los 24 previos para hom + asalto_p (violencia contra personas)."""
    last = window_counts(panel, end_year, end_month, 12)
    prev36 = window_counts(panel, end_year, end_month, 36)
    y1 = (last.hom + last.asalto_p)
    y0 = (prev36.hom + prev36.asalto_p) - y1
    idx = y1.index.union(y0.index)
    y1, y0 = y1.reindex(idx).fillna(0), y0.reindex(idx).fillna(0)
    rr = (y1 / 1.0) / np.maximum(y0 / 2.0, 0.5)
    p = stats.binom.sf(y1 - 1, (y1 + y0).astype(int), 1 / 3)
    lab = np.where((rr > 1.25) & (p < 0.05), "Empeorando",
          np.where((rr < 0.8) & (stats.binom.cdf(y1, (y1 + y0).astype(int), 1 / 3) < 0.05), "Mejorando", "Estable"))
    return pd.DataFrame({"trend_rr": rr, "trend_p": p, "trend": lab}, index=idx)


def recent_spike(panel, end_year, end_month=12, factor=3.0, min_n=5):
    """EXPLORATORIO (no preregistrado): algún año de 12 meses en la ventana de 36 con homicidios
    >= factor × tasa nacional de ese mismo período y al menos min_n hechos."""
    flags = None
    for back in (0, 12, 24):
        ym = end_year * 12 + end_month - 1 - back
        y, m = divmod(ym, 12)
        pop = pop_table(y, m + 1, 12)
        if flags is None:
            flags = pd.Series(False, index=pop.index)
        c = window_counts(panel, y, m + 1, 12).reindex(pop.index).fillna(0)
        nat = c.hom.sum() / pop.population.sum()
        rate = c.hom / pop.population
        flags |= (rate >= factor * nat) & (c.hom >= min_n)
    return flags


def model_c(f, panel, end_year, end_month=12, spike=False, version=1):
    """version=1: preregistrado. version=2 (C2, posterior al red team, EXPLORATORIO):
    (a) «Baja» exige >= 5 casos esperados a la tasa nacional; (b) la regla de pico (3×, >= 5) entra
    al veredicto; (c) homicidios de los últimos 12 meses >= 2× nacional y >= 3 impiden «Favorable»."""
    if version == 2:
        spike = True
    out = pd.DataFrame(index=f["keys"])
    for d in C_DIMS + ["comercial"]:
        q = rr_quantiles(f, d)
        out[f"{d}_q05"], out[f"{d}_q50"], out[f"{d}_q95"] = q[0.05], q[0.5], q[0.95]
        exp_d = f["nat"][d] * f["E"] if version == 2 else None
        out[f"{d}_lvl"] = level(q[0.05], q[0.5], q[0.95], expected=exp_d)
        out[f"{d}_n"] = f["counts"][d].values
    out["alert_letal"] = out.hom_q05 >= 1.5
    tr = trend(panel, end_year, end_month).reindex(out.index)
    out = out.join(tr)
    out["trend"] = out.trend.fillna("Sin datos")
    hom, asl = out.hom_lvl, out.asalto_p_lvl
    any_high = out[[f"{d}_lvl" for d in C_DIMS]].eq("Alta").any(axis=1)
    out["spike_letal"] = recent_spike(panel, end_year, end_month).reindex(out.index).fillna(False)
    severe = out.alert_letal | hom.eq("Alta") | asl.eq("Alta")
    if spike:
        severe = severe | out.spike_letal
    out["pico12"] = False
    block = pd.Series(False, index=out.index)
    if version == 2:
        out["pico12"] = recent_hom_12m(panel, end_year, end_month).reindex(out.index).fillna(False).values
        block = out.pico12
    verdict = np.where(severe, "Precaución alta",
              np.where(hom.eq("Incierta") | asl.eq("Incierta"), "Sin evidencia suficiente",
              np.where(hom.eq("Baja") & asl.eq("Baja") & ~any_high & out.trend.ne("Empeorando") & ~block,
                       "Favorable relativo", "Intermedia")))
    out["C_verdict"] = verdict
    # Representatividad del denominador residencial (no entra al backtest, sí a la app)
    tot = f["counts"]["total"].values
    out["share_comercial"] = np.where(tot > 0, f["counts"]["comercial"].values / np.maximum(tot, 1), np.nan)
    out["population"] = f["pop"].population.values
    return out


def study_keys():
    return list(load.study_districts().key)


def bootstrap(panel, end_year, end_month=12, reps=200, months=36, seed=20261222):
    """Estabilidad del veredicto C2 (sin reglas de ubicación ni de denominador) ante el azar de los meses.

    Cada réplica sortea con reemplazo los meses dentro de cada bloque de 12 de la ventana (así se
    conserva la comparación «últimos 12 meses frente a los 24 previos» de la tendencia y los picos)
    y recalcula el modelo completo. Devuelve, por distrito, la fracción de réplicas con el mismo
    veredicto que los datos reales y la fracción con alerta fuerte de homicidios."""
    rng = np.random.default_rng(seed)
    end = end_year * 12 + end_month - 1
    ym = panel.year * 12 + panel.month - 1
    by_month = {t: panel[(ym == t) & panel.key.notna()] for t in range(end - months + 1, end + 1)}
    base = model_c(fit(panel, end_year, end_month, months), panel, end_year, end_month, version=2)
    same = pd.Series(0.0, index=base.index)
    alert = pd.Series(0.0, index=base.index)
    for _ in range(reps):
        parts = []
        for b in range(months // 12):
            block = list(range(end - months + 1 + 12 * b, end - months + 13 + 12 * b))
            for t, s in zip(block, rng.choice(block, size=12, replace=True)):
                x = by_month[s].copy()
                x["year"], x["month"] = t // 12, t % 12 + 1
                parts.append(x)
        rep = pd.concat(parts, ignore_index=True)
        c = model_c(fit(rep, end_year, end_month, months), rep, end_year, end_month, version=2)
        same += (c.C_verdict == base.C_verdict).astype(float)
        alert += c.alert_letal.astype(float)
    return pd.DataFrame({"estabilidad": same / reps, "alerta": alert / reps})
