"""Extract the district denominators from INEC, table 11. Run from web/."""
import hashlib
import io
import json
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

URL = "https://admin.inec.cr/sites/default/files/2023-11/reResultadosEstimacionPoblacionVivienda2022_3.xlsx"
TARGETS = {"San José": {"San José", "Montes de Oca", "Tibás", "Goicoechea", "Desamparados",
                       "Moravia", "Curridabat"}, "Cartago": {"La Unión"}}


def extract(data):
    book = zipfile.ZipFile(io.BytesIO(data))
    strings = [''.join(s.itertext()) for s in ET.fromstring(book.read('xl/sharedStrings.xml'))]
    rows = ET.fromstring(book.read('xl/worksheets/sheet12.xml')).findall('.//{*}row')
    if strings[int(rows[0][0].findtext('{*}v'))] != 'CUADRO 11':
        raise ValueError("Revisar la estructura del libro del INEC")
    province = canton = None
    districts = []
    for row in rows[8:]:
        if len(row) < 2 or row[0].get('t') != 's':
            continue
        name = strings[int(row[0].findtext('{*}v'))].strip()
        style = row[0].get('s')
        if style == '56':
            province, canton = name, None
        elif style == '127':
            canton = name
        elif style == '121' and canton in TARGETS.get(province, set()):
            districts.append(dict(province=province, canton=canton, district=name,
                                  population=int(row[1].findtext('{*}v'))))
    return districts


if __name__ == '__main__':
    with urllib.request.urlopen(URL, timeout=20) as res:
        data = res.read()
    districts = extract(data)
    print(len(districts), [d['district'] for d in districts])
    if len(districts) != 55:
        raise ValueError('Revisar cobertura antes de cambiar la referencia')
    output = dict(url=URL, year=2022, sha256=hashlib.sha256(data).hexdigest(), districts=districts)
    Path('src/lib/population.json').write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
