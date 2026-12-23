"""Tablas por distrito del modelo C2 y reglas de ubicación del catálogo (copia de producción de
research/security-audit/src/catalog.py, sin los modelos A y B ni el catálogo saneado).

Resolución geográfica:
  1. Distrito declarado = texto antes de «(» + alias de producción (misma regla que security.ts).
  2. Se verifica el barrio entre paréntesis contra las localidades oficiales del INEC (MGN) y,
     para puntos de referencia públicos, contra polígonos distritales INEC con POIs de OSM.
  3. Si la evidencia apunta a otro distrito o a varios, la ubicación es «ambigua» y se usan
     todos los candidatos: el veredicto es el PEOR de ellos y nunca puede ser «favorable».
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import load  # noqa: E402
import models as M  # noqa: E402
import panel as pn  # noqa: E402

# Último mes completo de los datos del OIJ usados por el modelo. update.py lo fija a partir de la
# fecha más reciente publicada; este valor es solo el del último modelo regenerado a mano.
END_YEAR, END_MONTH = 2026, 9
PROD_ALIASES = {
    'san jose|la uruca': 'san jose|uruca', 'tibas|llorente': 'tibas|anselmo llorente',
    'curridabat|curridabat centro': 'curridabat|curridabat', 'curridabat|ciudad curridabat': 'curridabat|curridabat',
    'desamparados|desamparados centro': 'desamparados|desamparados', 'desamparados|damas / dos cercas': 'desamparados|damas',
}

# (cantón, fragmento normalizado de zona_exacta) -> (candidatos, precisión, evidencia)
# precisión: barrio_verificado | distrito_declarado | cerca_limite | ambigua | sin_distrito
L = "Localidades INEC MGN (inec_mgn_localidades_8cantones)"
O = "OSM + polígono INEC"
OVERRIDES = [
    ("curridabat", "tirrases (lomas de ayarco)", ["curridabat|curridabat", "curridabat|sanchez", "curridabat|tirrases"], "ambigua",
     f"{L}: «Lomas de Ayarco» tiene 8 puntos en Curridabat y 32 en Sánchez, y ninguno en Tirrases."),
    ("curridabat", "sanchez (lomas de ayarco sur)", ["curridabat|sanchez"], "barrio_verificado",
     f"{L}: «Urbanización Lomas de Ayarco Sur» está en Sánchez (29 puntos)."),
    ("curridabat", "sanchez (lomas de ayarco)", ["curridabat|sanchez", "curridabat|curridabat"], "ambigua",
     f"{L}: «Lomas de Ayarco» se reparte entre Sánchez (32) y Curridabat (8)."),
    ("curridabat", "sanchez (cerca de ciudad del este)", ["curridabat|sanchez", "curridabat|tirrases"], "cerca_limite",
     "OSM + polígono INEC: «Ciudad del Este» queda a unos 39 m del límite de Sánchez."),
    ("curridabat", "granadilla (guayabos)", ["curridabat|curridabat", "curridabat|granadilla"], "ambigua",
     f"{L}: «Guayabos» tiene 9 puntos en el distrito Curridabat y 1 en Granadilla."),
    ("curridabat", "granadilla (granadilla norte)", ["curridabat|granadilla"], "barrio_verificado", f"{L}: Granadilla Norte está en Granadilla."),
    ("curridabat", "ciudad curridabat (residencial paso real)", ["la union|san diego", "montes de oca|sabanilla", "la union|san juan", "montes de oca|mercedes"], "sin_distrito",
     f"{L} + OSM: «Paso Real» aparece en San Diego/San Juan (La Unión) y en Sabanilla/Mercedes (Montes de Oca), pero no en el cantón Curridabat. «Ciudad Curridabat» no es un distrito."),
    ("curridabat", "curridabat (125m sur de plaza cristal)", ["curridabat|curridabat"], "barrio_verificado", "OSM + polígono INEC: Plaza Cristal está en el distrito Curridabat, a 469 m del borde."),
    ("curridabat", "curridabat (barrio san jose)", ["curridabat|curridabat"], "barrio_verificado", f"{L}: Barrio San José está en el distrito Curridabat (6)."),
    ("curridabat", "curridabat (condominio el corral)", ["curridabat|curridabat"], "barrio_verificado", f"{L}: El Corral está en el distrito Curridabat."),
    ("curridabat", "curridabat (condominio jose maria zeledon)", ["curridabat|curridabat"], "barrio_verificado", f"{L}: José María Zeledón está en el distrito Curridabat (43)."),
    ("curridabat", "curridabat (la lia)", ["curridabat|curridabat"], "barrio_verificado", f"{L}: La Lía está en el distrito Curridabat (10)."),
    ("curridabat", "jose maria zeledon", ["curridabat|curridabat"], "barrio_verificado", f"{L}: José María Zeledón está en el distrito Curridabat (43)."),
    ("curridabat", "curridabat centro (apartamentos aldas)", ["curridabat|curridabat"], "distrito_declarado", "«Curridabat Centro» se toma como distrito Curridabat; el edificio no se verificó."),
    ("desamparados", "damas (calle fallas)", ["desamparados|damas", "desamparados|desamparados"], "ambigua", f"{L}: «Calle Fallas» tiene 12 puntos en el distrito Desamparados y 2 en Frailes."),
    ("desamparados", "desamparados (calle fallas", ["desamparados|desamparados"], "barrio_verificado", f"{L}: Calle Fallas está en el distrito Desamparados."),
    ("desamparados", "desamparados (villanueva", ["desamparados|gravilias", "desamparados|desamparados"], "ambigua",
     f"{L}: «Villa Nueva» está en Gravilias (9); el Megasúper de OSM cae en Gravilias, a 87 m del borde."),
    ("desamparados", "loma linda", ["desamparados|desamparados"], "barrio_verificado", f"{L}: Loma Linda está en el distrito Desamparados (11). Hoy figura como «Datos insuficientes»."),
    ("desamparados", "san rafael arriba (barrio las lomas)", ["desamparados|san rafael arriba", "desamparados|san miguel"], "ambigua", f"{L}: «Barrio las Lomas» está en San Miguel (5), no en San Rafael Arriba."),
    ("desamparados", "san rafael abajo (santa cecilia)", ["desamparados|san rafael abajo"], "barrio_verificado", f"{L}: Santa Cecilia está en San Rafael Abajo."),
    ("desamparados", "gravilias (el porvenir)", ["desamparados|gravilias"], "barrio_verificado", f"{L}: El Porvenir está en Gravilias (25)."),
    ("desamparados", "san miguel (higuito", ["desamparados|san miguel"], "barrio_verificado", f"{L}: Higuito y Veracruz están en San Miguel."),
    ("desamparados", "damas / dos cercas", ["desamparados|damas"], "barrio_verificado", f"{L}: Dos Cercas está en Damas (41). El alias de producción es correcto."),
    ("goicoechea", "guadalupe (alto de guadalupe)", ["goicoechea|guadalupe", "goicoechea|ipis"], "ambigua", f"{L}: «El Alto» tiene 10 puntos en Guadalupe y 6 en Ipís."),
    ("goicoechea", "guadalupe (el alto)", ["goicoechea|guadalupe", "goicoechea|ipis"], "ambigua", f"{L}: «El Alto» tiene 10 puntos en Guadalupe y 6 en Ipís."),
    ("goicoechea", "guadalupe (residencial las magnolias)", ["goicoechea|guadalupe", "goicoechea|ipis"], "ambigua", f"{L}: «Las Magnolias» tiene 1 punto en Guadalupe y 2 en Ipís."),
    ("goicoechea", "mata de platano (el carmen", ["goicoechea|mata de platano"], "barrio_verificado", f"{L}: El Carmen está en Mata de Plátano."),
    ("goicoechea", "purral (urb. el oasis)", ["goicoechea|purral"], "barrio_verificado", f"{L}: El Oasis está en Purral."),
    ("la union", "concepcion (calle salitrillo)", ["la union|concepcion", "la union|dulce nombre", "la union|tres rios"], "ambigua", f"{L}: Salitrillo tiene 11 puntos en Concepción, 3 en Dulce Nombre y 1 en Tres Ríos (73 % < 90 %). [Corregido tras el red team]"),
    ("la union", "san diego (urb. la mecanizada)", ["la union|san diego"], "barrio_verificado", f"{L}: La Mecanizada está en San Diego."),
    ("la union", "san juan (urb. loma verde", ["la union|san juan", "curridabat|sanchez"], "cerca_limite", f"{L}: Loma Verde está en San Juan, y hay otro punto «Loma Verde» en Sánchez. El Walmart de OSM queda a 114 m del límite con Sánchez. [Vecino agregado tras el red team]"),
    ("la union", "san rafael (el fierro", ["la union|san rafael"], "barrio_verificado", f"{L}: El Fierro está en San Rafael (12)."),
    ("la union", "tres rios (carpintera)", ["la union|tres rios", "la union|san rafael"], "ambigua", f"{L}: «Carpintera» tiene 14 puntos en Tres Ríos y 19 en San Rafael."),
    ("la union", "tres rios (invu tres rios)", ["la union|tres rios"], "barrio_verificado", f"{L}: El INVU está en Tres Ríos (7)."),
    ("la union", "tres rios (la pitahaya)", ["la union|tres rios", "la union|san diego", "la union|san juan", "la union|san rafael", "la union|concepcion", "la union|dulce nombre", "la union|san ramon"], "sin_distrito", f"{L}: no hay ninguna «Pitahaya» en La Unión. Se aplica el criterio de siete distritos de Tres Ríos."),
    ("la union", "tres rios (montfar", ["la union|san diego", "la union|san juan"], "ambigua", f"{L}: Montufar tiene 18 puntos en San Diego y 2 en San Juan; ninguno en el distrito Tres Ríos."),
    ("la union", "tres rios (montufar", ["la union|san diego", "la union|san juan"], "ambigua", f"{L}: Montufar tiene 18 puntos en San Diego y 2 en San Juan; ninguno en el distrito Tres Ríos."),
    ("la union", "tres rios", ["la union|tres rios", "la union|san diego", "la union|san juan", "la union|san rafael", "la union|concepcion", "la union|dulce nombre", "la union|san ramon"], "sin_distrito", "«Tres Ríos» también se usa para referirse a La Unión. Sin barrio confirmado se evalúan siete distritos por preferencia del catálogo."),
    ("la union", "concepcion (tres rios)", ["la union|concepcion"], "distrito_declarado", "Se declara Concepción; «Tres Ríos» describe el cantón."),
    ("la union", "concepcion (frente a terminal cenbus", ["la union|concepcion", "la union|dulce nombre"], "cerca_limite",
     f"{O}: el plantel de Cenbus está en Concepción, a 47 m del límite con Dulce Nombre. [P4]"),
    ("montes de oca", "san pedro (cedros)", ["montes de oca|sabanilla", "montes de oca|san pedro"], "ambigua", f"{L}: «Cedros» está en Sabanilla (10 puntos), no en San Pedro."),
    ("montes de oca", "san pedro (monterrey)", ["montes de oca|san pedro"], "barrio_verificado", f"{L}: Monterrey está en San Pedro (15)."),
    ("montes de oca", "san pedro (barrio pinto)", ["montes de oca|san pedro"], "barrio_verificado", f"{L}: Barrio Pinto está en San Pedro."),
    ("montes de oca", "san pedro (cerca ucr", ["montes de oca|san pedro", "montes de oca|mercedes"], "cerca_limite", "Polígono INEC: el campus principal de la UCR cae en Mercedes. «Cerca UCR» puede quedar en Mercedes o en San Pedro."),
    ("montes de oca", "san rafael (altos de sabanilla)", ["montes de oca|san rafael", "montes de oca|sabanilla"], "cerca_limite", f"{L}: Altos de Sabanilla está en San Rafael, junto al límite con Sabanilla."),
    ("montes de oca", "san rafael (calle mansiones)", ["montes de oca|san rafael"], "barrio_verificado", f"{L}: Mansiones está en San Rafael."),
    ("montes de oca", "sabanilla (cerca", ["montes de oca|sabanilla", "montes de oca|san rafael", "montes de oca|mercedes", "montes de oca|san pedro"], "cerca_limite", "OSM + polígono INEC: «El Cristo» de Sabanilla cae en San Rafael, a 29 m del límite. El texto también nombra la UCR (Mercedes) y Fidélitas (San Pedro). [Candidatos agregados tras el red team]"),
    ("moravia", "san jeronimo (paracito)", ["moravia|san jeronimo"], "barrio_verificado", f"{L}: Paracito está en San Jerónimo."),
    ("moravia", "san vicente (entre moravia y guadalupe)", ["moravia|san vicente", "goicoechea|guadalupe"], "cerca_limite", "La descripción ubica la propiedad entre dos cantones."),
    ("san jose", "mata redonda (residencial roma", ["san jose|mata redonda", "san jose|pavas"], "ambigua", f"{L}: «Roma» tiene 2 puntos en Mata Redonda (Urbanización Roma) y 10 en Pavas (Residencial Roma Oeste)."),
    ("san jose", "pavas (residencial roma)", ["san jose|pavas", "san jose|mata redonda"], "ambigua", f"{L}: «Roma» tiene 2 puntos en Mata Redonda (Urbanización Roma) y 10 en Pavas (Residencial Roma Oeste)."),
    ("san jose", "pavas (rohrmoser", ["san jose|pavas"], "barrio_verificado", f"{L}: Rohrmoser tiene 40 puntos en Pavas y 3 en Mata Redonda. Pavas es el distrito más poblado del estudio y muy heterogéneo."),
    ("san jose", "carmen (parque morazan", ["san jose|carmen", "san jose|catedral"], "cerca_limite", "La descripción menciona Carmen y Catedral. Aranjuez está en Carmen (19)."),
    ("san jose", "catedral (barrio", ["san jose|catedral"], "barrio_verificado", f"{L}: La Cruz y Naciones Unidas están en Catedral."),
    ("san jose", "hatillo (", ["san jose|hatillo"], "barrio_verificado", f"{L}: Hatillo 3 y Sagrada Familia están en Hatillo."),
    ("san jose", "la uruca (urbanizacion carranza)", ["san jose|uruca"], "barrio_verificado", f"{L}: Carranza está en Uruca."),
    ("san jose", "san francisco de dos rios (", ["san jose|san francisco de dos rios"], "barrio_verificado", f"{L}: Los Sauces y Caribe están en San Francisco de Dos Ríos."),
    ("san jose", "san sebastian (paso ancho", ["san jose|san sebastian"], "barrio_verificado", f"{L}: Paso Ancho y San Gerardo están en San Sebastián."),
    ("san jose", "san sebastian (lopez mateos)", ["san jose|san sebastian"], "barrio_verificado", f"{L}: López Mateos está en San Sebastián."),
    ("san jose", "zapote (quesada duran)", ["san jose|zapote"], "barrio_verificado", f"{L}: Quesada Durán está en Zapote."),
    # P4 (22-12-2026): zonas nuevas del catálogo, ubicadas con puntos de referencia públicos de OSM
    # (crosscheck/p4_pois.py, data/raw/osm_p4) dentro de los polígonos distritales del INEC.
    ("goicoechea", "guadalupe (por walmart guadalupe)", ["goicoechea|guadalupe", "goicoechea|calle blancos"], "ambigua",
     f"{O}: el Walmart de Guadalupe cae en Calle Blancos, a 42 m del límite con Guadalupe. [P4]"),
    ("goicoechea", "guadalupe (automercado)", ["goicoechea|guadalupe", "montes de oca|mercedes"], "cerca_limite",
     f"{O}: el Automercado de Guadalupe está en Guadalupe, a 41 m del límite con Mercedes (Montes de Oca). [P4]"),
    ("goicoechea", "guadalupe (cerca antiguo mercado del mueble)", ["goicoechea|guadalupe", "moravia|san vicente"], "cerca_limite",
     f"{O}: el Mercado del Mueble de Guadalupe está a 189 m del límite con San Vicente (Moravia); «cerca» y «antiguo» no permiten fijar el punto. [P4]"),
    ("montes de oca", "san rafael (condominio nuevo milenio", ["montes de oca|san rafael", "curridabat|granadilla"], "cerca_limite",
     f"{O}: el Condominio Nuevo Milenio está en San Rafael, a 27 m del límite con Granadilla (Curridabat). [P4]"),
    ("montes de oca", "san rafael (parque del este)", ["montes de oca|san rafael", "la union|san ramon", "goicoechea|mata de platano"], "cerca_limite",
     f"{O}: el Parque del Este está en San Rafael, pero su borde queda a 55 m de San Ramón (La Unión) y a 138 m de Mata de Plátano. [P4]"),
    ("montes de oca", "san rafael (contiguo al parque del este)", ["montes de oca|san rafael", "la union|san ramon", "goicoechea|mata de platano"], "cerca_limite",
     f"{O}: el Parque del Este está en San Rafael, pero su borde queda a 55 m de San Ramón (La Unión) y a 138 m de Mata de Plátano. [P4]"),
    ("montes de oca", "san pedro (u fidelitas)", ["montes de oca|san pedro", "curridabat|granadilla"], "cerca_limite",
     f"{O}: la Universidad Fidélitas está en San Pedro, a 267 m del límite con Granadilla (Curridabat). [P4]"),
    ("montes de oca", "san pedro (junto a universidad fidelitas)", ["montes de oca|san pedro", "curridabat|granadilla"], "cerca_limite",
     f"{O}: la Universidad Fidélitas está en San Pedro, a 267 m del límite con Granadilla (Curridabat). [P4]"),
    ("moravia", "san vicente (cerca mega super)", ["moravia|san vicente"], "barrio_verificado",
     f"{O}: el Mega Súper de Moravia está en San Vicente, a 305 m del borde. [P4]"),
    ("san jose", "san sebastian (walmart)", ["san jose|san sebastian"], "barrio_verificado",
     f"{O}: el Walmart de San Sebastián está a 512 m del borde del distrito. [P4]"),
    ("san jose", "san sebastian (cerca walmart)", ["san jose|san sebastian"], "barrio_verificado",
     f"{O}: el Walmart de San Sebastián está a 512 m del borde del distrito. [P4]"),
    ("san jose", "uruca (hospital mexico)", ["san jose|uruca"], "barrio_verificado",
     f"{O}: el Hospital México está en Uruca, a 610 m del borde. [P4]"),
    ("san jose", "la uruca (cerca hospital del trauma)", ["san jose|uruca"], "barrio_verificado",
     f"{O}: el Hospital del Trauma está en Uruca, a 407 m del borde. [P4]"),
    ("san jose", "mata redonda (sabana sur)", ["san jose|mata redonda"], "barrio_verificado", f"{L}: Sabana Sur está en Mata Redonda (2). [P4]"),
    ("tibas", "cuatro reinas", ["tibas|colima"], "barrio_verificado", f"{L}: Cuatro Reinas tiene 51 puntos en Colima. Hoy figura como «Datos insuficientes»."),
    ("tibas", "san juan (urb. las rosas)", ["tibas|san juan", "tibas|colima"], "ambigua", f"{L}: «Barrio las Rosas» tiene 26 puntos en San Juan, pero «Urbanización las Rosas» está en Colima. [Corregido tras el red team]"),
]


def resolve(zone, canton):
    z, c = load.norm(zone), load.norm(canton)
    if c == "la union" and re.search(r"\btres rios\b", z) and re.search(r"\brio azul\b", z):
        return ["la union|tres rios", "la union|rio azul"], "ambigua", "El anuncio menciona ambos distritos. Confirmá la ubicación."
    for oc, frag, cands, prec, ev in OVERRIDES:
        if oc == c and z.startswith(frag):
            return cands, prec, ev
    district = load.norm(zone.split("(")[0])
    key = f"{c}|{district}"
    key = PROD_ALIASES.get(key, key)
    if key.endswith("|desamparados centro"):
        key = "desamparados|desamparados"
    keys = list(load.study_districts().ckey)
    if district and district != c and key in keys:
        return [key], "distrito_declarado", "Distrito tomado del texto del anuncio, sin barrio verificable."
    # Sin distrito identificable: se consideran todos los distritos del cantón.
    cands = [k for k in keys if k.startswith(c + "|")]
    why = "La zona solo nombra el cantón" if not district or district == c else f"«{zone.split('(')[0].strip()}» no es un distrito del estudio"
    return cands, "sin_distrito", f"{why}: se consideran los {len(cands)} distritos del cantón." if cands else f"{why}."


BOOT_REPS = 200
BOOT_MIN = 0.8      # «Favorable» exige el mismo veredicto en al menos el 80 % de las réplicas
VARIANTS = ("sin_repeliendo", "sin_duplicados")


def district_tables(end_year=None, end_month=None, boot=BOOT_REPS):
    """Tablas por distrito para la ventana que termina en end_year/end_month (por defecto la del modelo).
    boot=0 omite el bootstrap (historial)."""
    ey, em = end_year or END_YEAR, end_month or END_MONTH
    p = pn.build()
    keys = M.study_keys()
    sd = load.study_districts().set_index("key")
    ck = dict(zip(sd.index, sd.ckey))
    f = M.fit(p, ey, em)
    c = M.model_c(f, p, ey, em).loc[keys]
    cs = M.model_c(f, p, ey, em, spike=True).loc[keys]
    c2 = M.model_c(f, p, ey, em, version=2).loc[keys]
    # Sensibilidad: proyección INEC 2025 como denominador y ventana de 24 meses
    geo25 = json.loads((load.DATA / "inec_pob2025_8cantones.json").read_text("utf8"))
    pm = {f"{load.norm(g['nomb_ugec'])}|{load.norm(g['nomb_uged'])}": g["pob_est_t"] for g in geo25}
    scale = {k: pm[ck[k]] / sd.loc[k, "population"] for k in keys}
    # Sensibilidad del denominador: el modelo usa la serie INEC 2000-2050 (promedio de la ventana);
    # la variante usa la estimación INEC 2022 para TODOS los distritos (tasas nacionales coherentes).
    # Las columnas conservan el nombre «2025» de cuando la variante era la proyección 2025.
    M.POP_SOURCE = "2022"
    f25 = M.fit(p, ey, em)
    c25 = M.model_c(f25, p, ey, em).loc[keys]
    c25s = M.model_c(f25, p, ey, em, spike=True).loc[keys]
    c2_25 = M.model_c(f25, p, ey, em, version=2).loc[keys]
    M.POP_SOURCE = "serie"
    f24 = M.fit(p, ey, em, months=24)
    c24 = M.model_c(f24, p, ey, em).loc[keys]
    c2_24 = M.model_c(f24, p, ey, em, version=2).loc[keys]
    # C2: «Favorable» solo si se mantiene con población −15 % en ese distrito (sensibilidad individual)
    fav2 = c2.index[c2.C_verdict == "Favorable relativo"]
    keep_m15 = {}
    for k in fav2:
        fk = M.fit(p, ey, em, pop_scale={k: 0.85})
        keep_m15[k] = M.model_c(fk, p, ey, em, version=2).loc[k, "C_verdict"] == "Favorable relativo"
    t = c.copy()
    t["Cs_verdict"] = cs.C_verdict
    t["C_pop2025"] = c25.C_verdict
    t["C_pop2025_spike"] = c25s.C_verdict
    t["alert_letal_2025"] = c25.alert_letal
    t["hom_q50_2025"] = c25.hom_q50
    t["C_win24"] = c24.C_verdict
    t["sensitive"] = (t.C_pop2025 != t.C_verdict) | (t.C_win24 != t.C_verdict)
    t["C2_raw"] = c2.C_verdict
    t["C2_pop2025"] = c2_25.C_verdict
    t["C2_win24"] = c2_24.C_verdict
    t["pico12"] = c2.pico12
    t["hom_lvl2"] = c2.hom_lvl
    t["asalto_p_lvl2"] = c2.asalto_p_lvl
    t["alert_letal_2025"] = c2_25.alert_letal
    # Robustez: sin muertes en intervenciones policiales, sin filas duplicadas y bootstrap de meses.
    var = {v: M.model_c(M.fit(pn.build(v), ey, em), pn.build(v), ey, em, version=2).loc[keys] for v in VARIANTS}
    for v in VARIANTS:
        t[f"C2_{v}"] = var[v].C_verdict
        t[f"alert_{v}"] = var[v].alert_letal
    if boot:
        b = M.bootstrap(p, ey, em, reps=boot).loc[keys]
        t["boot_estab"], t["boot_alerta"] = b.estabilidad, b.alerta
    else:
        t["boot_estab"], t["boot_alerta"] = np.nan, np.nan
    boot_ok = t.boot_estab.isna() | (t.boot_estab >= BOOT_MIN)
    robust = pd.Series({k: (c2_25.loc[k, "C_verdict"] == "Favorable relativo") and (c2_24.loc[k, "C_verdict"] == "Favorable relativo")
                        and keep_m15.get(k, False) and all(var[v].loc[k, "C_verdict"] == "Favorable relativo" for v in VARIANTS)
                        and bool(boot_ok[k]) for k in keys})
    # Pruebas que conserva el veredicto base (C2_raw): población 2022, ventana 24 m, las dos variantes y el bootstrap.
    checks = [t.C2_pop2025 == t.C2_raw, t.C2_win24 == t.C2_raw] + [t[f"C2_{v}"] == t.C2_raw for v in VARIANTS]
    t["pruebas_ok"] = sum(c.astype(int) for c in checks) + (t.boot_estab >= BOOT_MIN).astype(int)
    t["pruebas_total"] = len(checks) + (1 if boot else 0)
    t["fav_fragil"] = (t.C2_raw == "Favorable relativo") & ~robust
    t["C2_verdict"] = np.where(t.fav_fragil, "Intermedia", t.C2_raw)
    # Precaución ante la incertidumbre del denominador: la alerta fuerte de homicidios (y con ella la
    # exclusión por defecto) se mantiene si se dispara con CUALQUIERA de las dos poblaciones oficiales.
    t["alert_letal_serie"] = t.alert_letal
    t["hom_q05_2022"] = c2_25.hom_q05
    t["alert_letal"] = t.alert_letal | t.alert_letal_2025
    t["C2_verdict"] = np.where(t.alert_letal, "Precaución alta", t.C2_verdict)
    # Regla estricta (precaución ante la incertidumbre): «Precaución alta» se mantiene si la da la otra
    # población oficial (INEC 2022) o la mayoría de las variantes de robustez.
    var_cols = ["C2_pop2025", "C2_win24"] + [f"C2_{v}" for v in VARIANTS]
    n_alta = sum((t[c] == "Precaución alta").astype(int) for c in var_cols)
    t["n_variantes_alta"] = n_alta
    t["estricta"] = (t.C2_verdict != "Precaución alta") & ((t.C2_pop2025 == "Precaución alta") | (n_alta * 2 > len(var_cols)))
    t["C2_verdict"] = np.where(t.estricta, "Precaución alta", t.C2_verdict)
    t["sensitive2"] = (t.C2_pop2025 != t.C2_raw) | (t.C2_win24 != t.C2_raw)
    t["district"] = sd.district
    t["ckey"] = [ck[k] for k in t.index]
    t["pop2025_ratio"] = [scale[k] for k in t.index]
    return t.set_index("ckey")


SEVERITY = {"Precaución alta": 3, "Sin evidencia suficiente": 2, "Intermedia": 1, "Favorable relativo": 0}


def alerts_for(r):
    a = []
    if r.alert_letal and r.alert_letal_serie:
        a.append("ALERTA FUERTE: el límite inferior del intervalo del 90 % de la tasa de homicidios (36 m) es ≥1,5× la nacional")
    elif r.alert_letal:
        a.append("ALERTA FUERTE por precaución: con la estimación INEC 2022 de población el límite inferior del intervalo "
                 f"del 90 % de homicidios es {r.hom_q05_2022:.2f}× la nacional (≥1,5×); con la serie INEC 2000-2050 es "
                 f"{r.hom_q05:.2f}×".replace(".", ","))
    elif r.hom_lvl == "Alta":
        a.append("Homicidios altos frente a la tasa nacional")
    if r.spike_letal and not r.alert_letal:
        a.append("Pico reciente de homicidios (algún año ≥3× la tasa nacional)")
    if r.pico12 and not r.alert_letal:
        a.append("Homicidios de los últimos 12 meses ≥2× la tasa nacional")
    if r.asalto_p_lvl == "Alta":
        a.append("Asaltos a personas altos")
    if r.peaton_lvl == "Alta":
        a.append("Delitos contra peatones/pasajeros altos")
    if r.vivienda_lvl == "Alta":
        a.append("Delitos contra viviendas altos")
    if r.moto_lvl == "Alta":
        a.append("Robo/tacha de motos alto")
    if r.trend == "Empeorando":
        a.append("Violencia contra personas en aumento (12 m vs 24 m previos)")
    if r.hom_lvl2 == "Incierta" or r.asalto_p_lvl2 == "Incierta":
        a.append("Muy pocos datos: la tasa es incierta (distrito pequeño o pocos hechos esperados)")
    if r.estricta:
        a.append(f"Precaución alta por precaución: el resultado base sería «{r.C2_raw}», pero con "
                 f"{r.n_variantes_alta} de 4 supuestos distintos (incluida la población INEC 2022) sale «Precaución alta»"
                 if r.C2_pop2025 == "Precaución alta" else
                 f"Precaución alta por precaución: el resultado base sería «{r.C2_raw}», pero con "
                 f"{r.n_variantes_alta} de 4 supuestos distintos sale «Precaución alta»")
    if r.fav_fragil:
        a.append("Tendría «Pocos casos registrados», pero el resultado no se sostiene en todas las pruebas de robustez: se muestra como Intermedia")
    if r.share_comercial >= 0.25:
        a.append("Zona con mucha actividad comercial: la tasa por residente es poco representativa")
    if r.population >= 40000:
        a.append("Distrito grande (≥40.000 hab.): probable heterogeneidad interna")
    if abs(r.pop2025_ratio - 1) >= 0.2:
        a.append(f"Población incierta: la proyección INEC 2025 difiere {round((r.pop2025_ratio - 1) * 100):+d} % de la estimación 2022")
    if r.sensitive2:
        a.append("La clasificación cambia con otro denominador o ventana")
    return a
