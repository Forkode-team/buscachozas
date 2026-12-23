"""Historial trimestral del veredicto C2 por distrito, recalculado con los datos actuales del OIJ.

Para cada fin de trimestre desde FIRST (la primera ventana de 36 meses completa con los CSV desde
2015) hasta el último mes del modelo, se aplica la misma regla publicada (C2 + favorable frágil +
alerta con cualquiera de las dos poblaciones + variantes de robustez), salvo el bootstrap, que es
caro. El último punto es el veredicto publicado (con bootstrap).

No es lo que la app mostraba en cada fecha: es lo que el modelo de hoy dice de cada ventana con los
datos de hoy (el OIJ revisa años cerrados). Sirve para ver si una zona es persistente o cambia.

Códigos: L = Precaución alta con alerta fuerte de homicidios, A = Precaución alta,
S = Sin evidencia suficiente, I = Intermedia, F = Favorable relativo (se muestra «Pocos casos registrados»).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog  # noqa: E402

FIRST_YEAR = 2015          # primer CSV del OIJ que se descarga para el historial
FIRST = (2017, 12)         # primera ventana completa de 36 meses
STEP = 3                   # meses entre puntos
CODES = {"Precaución alta": "A", "Sin evidencia suficiente": "S", "Intermedia": "I", "Favorable relativo": "F"}


def code(verdict, alert):
    return "L" if alert else CODES[verdict]


def points(end_year, end_month):
    end = end_year * 12 + end_month - 1
    first = FIRST[0] * 12 + FIRST[1] - 1
    out = []
    t = end
    while t >= first:
        out.append(divmod(t, 12))
        t -= STEP
    return [(y, m + 1) for y, m in reversed(out)]


def compute(end_year, end_month, current):
    """current: tabla publicada de catalog.district_tables() (con bootstrap) para el último punto."""
    pts = points(end_year, end_month)
    series = {ck: {"v": "", "hom": []} for ck in current.index}
    for y, m in pts:
        t = current if (y, m) == (end_year, end_month) else catalog.district_tables(y, m, boot=0)
        for ck in current.index:
            r = t.loc[ck]
            series[ck]["v"] += code(r.C2_verdict, bool(r.alert_letal))
            series[ck]["hom"].append(round(float(r.hom_q50), 2))
    return {
        "desde": f"{pts[0][0]}-{pts[0][1]:02d}",
        "hasta": f"{pts[-1][0]}-{pts[-1][1]:02d}",
        "paso_meses": STEP,
        "codigos": {"L": "Precaución alta con alerta fuerte de homicidios", **{v: k for k, v in CODES.items()}},
        "nota": ("Veredicto de la ventana de 36 meses que termina en cada trimestre, recalculado con los datos "
                 "actuales del OIJ y las reglas actuales (sin el bootstrap, salvo en el último punto)."),
        "distritos": series,
    }
