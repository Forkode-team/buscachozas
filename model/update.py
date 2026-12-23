"""Actualiza el modelo de seguridad C2 con los datos más recientes del OIJ, con controles.

Uso (desde web/):
    python -I model/update.py              # descarga, decide y regenera si hace falta
    python -I model/update.py --check      # solo informa qué haría (no escribe)
    python -I model/update.py --end 2026-09 --today 2026-12-21   # reproduce un modelo dado

Pasos:
  1. Descarga el CSV del año en curso y calcula el último mes COMPLETO publicado.
  2. Descarga los años de la ventana de 36 meses que termina en ese mes.
  3. Si la ventana y los hashes son los mismos del modelo publicado: no hace nada.
  4. Controles (si alguno falla, no publica y sale con código 2):
     - la ventana nunca retrocede;
     - formato: filas con 11 o 12 campos y fechas válidas (≥ 99,5 %);
     - volumen: cada mes de la ventana entre 65 % y 135 % de la mediana de la ventana;
     - estabilidad: como máximo MAX_CHANGES distritos cambian de veredicto.
  5. Descarga los CSV desde 2015 para el historial trimestral (history.py).
  6. Escribe src/lib/security-model.json y security-model-huella.json y un resumen en
     model/.cache/summary.md (para el commit). Después hay que correr model/verify.ts y las pruebas.

Los CSV descargados son datos no confiables: solo se leen como texto.
"""
import argparse
import datetime as dt
import hashlib
import json
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog  # noqa: E402
import history  # noqa: E402
import load  # noqa: E402

OIJ = "https://pjcrdatosabiertos.blob.core.windows.net/datosabiertos/PJCROD_POLICIALES_V1/PJCROD_POLICIALES_V1-{}.csv"
UA = {"User-Agent": "buscachozas-model-update/1.0 (public open-data download)"}
MONTHS = 36
MAX_CHANGES = 12          # de 55 distritos; más cambios a la vez sugieren un problema en los datos
VOLUME_BAND = (0.65, 1.35)
MODEL = load.WEB / "src" / "lib" / "security-model.json"
HUELLA = load.WEB / "src" / "lib" / "security-model-huella.json"
SUMMARY = load.CACHE / "summary.md"


class Blocked(Exception):
    """Un control impidió publicar."""


def costa_rica_today():
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=6)).date()


def download(year, optional=False):
    url = OIJ.format(year)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=180) as res:
                data = res.read()
                lm = res.headers.get("Last-Modified")
            break
        except urllib.error.HTTPError as e:
            if optional and e.code == 404:
                return None
            if attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(5 * (attempt + 1))
    path = load.RAW / "oij" / f"oij_{year}.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return {"url": url, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "last_modified": lm}


def scan(year):
    """Fechas por mes y calidad de formato de un CSV ya descargado."""
    text = (load.RAW / "oij" / f"oij_{year}.csv").read_bytes().decode("cp1252")
    lines = text.strip().splitlines()
    bad_fields = bad_dates = 0
    months, max_date = {}, None
    for line in lines:
        f = line.split(",")
        if len(f) not in (11, 12):
            bad_fields += 1
        try:
            d = dt.date.fromisoformat(f[2].strip())
        except (IndexError, ValueError):
            bad_dates += 1
            continue
        months[(d.year, d.month)] = months.get((d.year, d.month), 0) + 1
        max_date = d if max_date is None or d > max_date else max_date
    return {"rows": len(lines), "bad_fields": bad_fields, "bad_dates": bad_dates, "months": months, "max_date": max_date}


def last_complete_month(d):
    nxt = d + dt.timedelta(days=1)
    return (d.year, d.month) if nxt.month != d.month else ((d.year, d.month - 1) if d.month > 1 else (d.year - 1, 12))


def ym(y, m):
    return y * 12 + m - 1


def label(t):
    y, m = divmod(t, 12)
    return f"{y}-{m + 1:02d}"


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # el resumen lleva «→» (consola de Windows en cp1252)
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="no escribe nada")
    ap.add_argument("--force", action="store_true", help="regenera aunque no haya cambios")
    ap.add_argument("--end", help="YYYY-MM: fija el último mes de la ventana")
    ap.add_argument("--today", help="YYYY-MM-DD: fecha de generación (reproducibilidad)")
    args = ap.parse_args(argv)
    today = dt.date.fromisoformat(args.today) if args.today else costa_rica_today()
    current = json.loads(MODEL.read_text("utf8"))
    huella = json.loads(HUELLA.read_text("utf8"))
    cur_end = ym(*map(int, current["ventana"]["hasta"].split("-")))

    # 1. Último mes completo publicado.
    files, scans = {}, {}
    if args.end:
        end = ym(*map(int, args.end.split("-")))
    else:
        year = today.year
        info = download(year, optional=True)
        if info is None or scan(year)["max_date"] is None:   # enero: el CSV del año puede no existir aún
            year -= 1
            info = download(year)
        files[year], scans[year] = info, scan(year)
        end = ym(*last_complete_month(scans[year]["max_date"]))
    if end < cur_end:
        raise Blocked(f"La ventana retrocedería de {label(cur_end)} a {label(end)}: el OIJ quitó datos.")

    # 2. Años de la ventana.
    start = end - (MONTHS - 1)
    years = list(range(start // 12, end // 12 + 1))
    for y in years:
        if y not in files:
            files[y] = download(y)
            scans[y] = scan(y)
    same_hashes = all(huella["archivos"].get(str(y), {}).get("sha256") == files[y]["sha256"] for y in years)
    if end == cur_end and same_hashes and not args.force:
        print(json.dumps({"changed": False, "window_end": label(end), "reason": "sin datos nuevos ni revisiones"}))
        return 0

    # 4. Controles de formato y volumen.
    rows = sum(scans[y]["rows"] for y in years)
    bad = sum(scans[y]["bad_fields"] for y in years)
    bad_d = sum(scans[y]["bad_dates"] for y in years)
    if bad > 0.005 * rows or bad_d > 0.005 * rows:
        raise Blocked(f"Formato inesperado: {bad} filas con campos de más o de menos y {bad_d} fechas inválidas de {rows}.")
    per_month = {}
    for y in years:
        for (yy, mm), n in scans[y]["months"].items():
            t = ym(yy, mm)
            if start <= t <= end:
                per_month[t] = per_month.get(t, 0) + n
    missing = [label(t) for t in range(start, end + 1) if t not in per_month]
    if missing:
        raise Blocked(f"Faltan meses en la ventana: {', '.join(missing)}.")
    med = statistics.median(per_month.values())
    odd = [f"{label(t)} ({n} filas)" for t, n in sorted(per_month.items())
           if not VOLUME_BAND[0] * med <= n <= VOLUME_BAND[1] * med]
    if odd:
        raise Blocked(f"Volumen anómalo frente a la mediana mensual ({med:.0f} filas): {', '.join(odd)}.")

    # Años anteriores, solo para el historial trimestral (no entran a la huella del cron diario).
    hist_files = {}
    for y in range(history.FIRST_YEAR, years[0]):
        hist_files[y] = download(y)

    # Recalcular.
    load.YEARS = sorted(hist_files) + years
    catalog.END_YEAR, catalog.END_MONTH = divmod(end, 12)
    catalog.END_MONTH += 1
    import export_web  # noqa: E402  (después de fijar la ventana)
    meta = {str(y): files[y] for y in years}
    out, new_huella = export_web.main(meta, today=today, write=False, hist_files=hist_files)

    changes = []
    for k, d in out["distritos"].items():
        old = current["distritos"].get(k, {})
        if old.get("veredicto") != d["veredicto"] or old.get("alerta_letal") != d["alerta_letal"]:
            changes.append((d["distrito"], old.get("veredicto"), d["veredicto"], old.get("alerta_letal"), d["alerta_letal"]))
    if end == cur_end and same_hashes and any(a0 and not a1 for _, _, _, a0, a1 in changes):
        raise Blocked("Se perdió una alerta de homicidios sin cambios en los datos.")
    if len(changes) > MAX_CHANGES:
        raise Blocked(f"{len(changes)} distritos cambiarían de veredicto a la vez (máximo {MAX_CHANGES}). Revisar a mano.")

    revised = [y for y in years if huella["archivos"].get(str(y), {}).get("sha256") not in (None, files[y]["sha256"])]
    lines = [
        f"Ventana: {out['ventana']['texto']} (antes {current['ventana']['texto']}).",
        f"Archivos del OIJ revisados: {', '.join(map(str, revised)) or 'ninguno'}.",
        f"Distritos que cambian de veredicto o de alerta: {len(changes)}.",
    ]
    for name, v0, v1, a0, a1 in changes:
        alert = "" if a0 == a1 else (" · ahora con alerta de homicidios" if a1 else " · sin alerta de homicidios")
        lines.append(f"- {name}: {v0} → {v1}{alert}")
    summary = "\n".join(lines)

    if not args.check:
        export_web.WEB.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        export_web.HUELLA.write_text(json.dumps(new_huella, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        SUMMARY.parent.mkdir(parents=True, exist_ok=True)
        SUMMARY.write_text(summary + "\n", encoding="utf-8")
    print(json.dumps({"changed": True, "written": not args.check, "window_end": label(end),
                      "verdict_changes": len(changes), "revised_years": revised}, ensure_ascii=False))
    print(summary)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Blocked as e:
        print(f"BLOQUEADO: {e}", file=sys.stderr)
        sys.exit(2)
