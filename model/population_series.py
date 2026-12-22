"""Serie oficial INEC de población por distrito (Estimaciones y proyecciones subnacionales 2000-2050,
publicada el 30-06-2025), exportada desde la base de consulta del CCP-UCR, que replica la del INEC.

Uso (una vez al año, o cuando el INEC publique una revisión):
    python -I model/population_series.py            # descarga del CCP-UCR y escribe data/inec_proy_distritos.json
    python -I model/population_series.py ruta.csv   # usa un CSV ya descargado

El CSV trae una fila por distrito («10101- Carmen») y una columna por año, con la población al 30 de junio.
Los códigos se enlazan con los nombres oficiales de la capa WFS del INEC (data/inec_wfs_uged_pob2025_nacional.json).
"""
import csv
import datetime as dt
import hashlib
import http.cookiejar
import io
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data" / "inec_proy_distritos.json"
FORM = "https://ccp.ucr.ac.cr/censos/crproydi/consulta/"
METHOD = "https://admin.inec.cr/sites/default/files/2025-06/mepoblaceppsubnac2000-2050_0.pdf"
YEARS = range(2010, 2041)  # suficiente para cualquier ventana de 36 meses hasta 2040
UA = {"User-Agent": "buscachozas-model/1.0"}


def download():
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    html = op.open(urllib.request.Request(FORM, headers=UA), timeout=60).read().decode("utf8")
    token = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', html).group(1)
    data = urllib.parse.urlencode({
        "csrfmiddlewaretoken": token, "fila_variable": "distrito", "fila_modo": "simple",
        "columna_variable": "ano", "columna_modo": "simple", "celdas": "peso", "celdas_variable": "pob",
    }).encode()
    res = op.open(urllib.request.Request(FORM, data=data, headers={**UA, "Referer": FORM}), timeout=120)
    result = res.geturl().rstrip("/") + "/descargar/csv/"
    return op.open(urllib.request.Request(result, headers=UA), timeout=120).read(), result


def build(raw, source):
    text = raw.decode("utf-8-sig")
    rows = list(csv.reader(io.StringIO(text)))
    head = rows[0]
    years = [int(h.split("-")[0]) if h[:4].isdigit() else None for h in head[1:]]  # última columna: «Total»
    wfs = json.loads((ROOT / "data" / "inec_wfs_uged_pob2025_nacional.json").read_text("utf8"))["features"]
    names = {x["properties"]["cod_uged"]: x["properties"] for x in wfs}
    out = {}
    for r in rows[1:]:
        m = re.match(r"^(\d{5})-", r[0])
        if not m:
            continue  # fila «Total»
        cod = m.group(1)
        p = names.get(cod)
        if p is None:
            raise SystemExit(f"Código {cod} ({r[0]}) no está en la capa WFS del INEC")
        out[cod] = {
            "provincia": p["nomb_ugep"], "canton": p["nomb_ugec"], "distrito": p["nomb_uged"],
            "pob": {str(y): int(v) for y, v in zip(years, r[1:]) if y in YEARS},
        }
    assert len(out) >= 480, f"Solo {len(out)} distritos"
    # Control: el valor 2025 coincide con la capa WFS del INEC. El CCP suma grupos de edad redondeados,
    # así que difiere en unas pocas personas (máximo 13 en la exportación del 22-12-2026): se toleran 15 personas o 0,2 %.
    bad = [c for c, d in out.items() if names[c].get("pob_est_t")
           and abs(d["pob"]["2025"] - names[c]["pob_est_t"]) > max(15, 0.002 * names[c]["pob_est_t"])]
    assert not bad, f"La serie no coincide con el WFS 2025 en {bad[:5]}"
    return {
        "fuente": "INEC, Estimaciones y proyecciones subnacionales de población 2000-2050 (30-06-2025), "
                  "exportadas de la base de consulta del CCP-UCR",
        "metodologia": METHOD,
        "consulta": source,
        "descargado": dt.date.today().isoformat(),
        "sha256_csv": hashlib.sha256(raw).hexdigest(),
        "distritos": out,
    }


if __name__ == "__main__":
    if len(sys.argv) > 1:
        raw, src = Path(sys.argv[1]).read_bytes(), FORM
    else:
        raw, src = download()
    data = build(raw, src)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(data['distritos'])} distritos -> {OUT.name}")
