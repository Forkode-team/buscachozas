# Modelo de seguridad C2 (pipeline de producción)

Copia de producción del pipeline auditado en `research/security-audit/src` (`load`, `panel`,
`models`, `catalog`, `export_web`), sin los modelos A y B. Con los mismos CSV del OIJ reproduce
byte por byte `src/lib/security-model.json` y `security-model-huella.json`.

## Actualización automática

`.github/workflows/security-model.yml` corre todos los días a las 5:00 (Costa Rica):

1. `model/update.py` descarga el CSV del OIJ del año en curso y fija la ventana de 36 meses en el
   **último mes completo** publicado. Si la ventana y los hashes de los CSV no cambiaron, termina.
2. Controles (si falla alguno, no publica y abre un issue):
   - la ventana nunca retrocede;
   - formato: filas de 11 o 12 campos y fechas válidas (≥ 99,5 %);
   - volumen: cada mes entre 65 % y 135 % de la mediana mensual de la ventana; ningún mes faltante;
   - estabilidad: como máximo 12 de 55 distritos cambian de veredicto a la vez.
3. `model/verify.ts`: el recuento de la app (`security-freshness-check.ts`) sobre los mismos CSV
   tiene que coincidir con la huella nueva (330 conteos y 6 totales).
4. Vitest, `tsc` y `next build`; luego commit a `main` con el resumen de cambios de veredicto y
   despliegue (integración Git de Vercel, o `VERCEL_TOKEN` como secreto del repo).

A las 7:00 la verificación diaria de la app (`/api/cron/security-check`) confirma el resultado; si
la actualización no se publicó, avisa en la app y por correo.

## Población

El denominador es la serie oficial **INEC 2000-2050** (Estimaciones y proyecciones subnacionales,
30-06-2025): para cada distrito, el promedio de la población anual de los meses de la ventana.
`data/inec_proy_distritos.json` se genera con `python -I model/population_series.py` (exporta la
base de consulta del CCP-UCR y comprueba que 2025 coincida con la capa WFS del INEC). Basta con
correrlo una vez al año o cuando el INEC publique una revisión.

Sensibilidad: el modelo se recalcula con la estimación INEC 2022. «Favorable» tiene que sostenerse
con ambas poblaciones, y la alerta fuerte de homicidios (que excluye por defecto) se mantiene si se
dispara con cualquiera de las dos.

## A mano (desde `web/`)

```bash
pip install pandas==2.3.1 numpy==2.3.1 scipy==1.18.1
python -I model/update.py            # --check para no escribir, --force para regenerar igual
npx tsx model/verify.ts
npm test
git add src/lib/security-model*.json && git commit && vercel deploy --prod
python -I -m unittest discover -s model   # pruebas de los controles
```

`--end YYYY-MM --today YYYY-MM-DD --force` reproduce un modelo anterior. Los CSV se guardan en
`model/.cache/` (no versionado).

## Robustez

`catalog.district_tables()` recalcula el veredicto base (C2) con cuatro variantes y un bootstrap:

| Prueba | Qué cambia |
|---|---|
| Población 2022 | Estimación INEC 2022 en vez de la serie 2000-2050 |
| Ventana 24 m | 24 meses en vez de 36 |
| Sin «repeliendo» | Quita los homicidios «REPELIENDO ACTIVIDAD CRIMINAL» (muertes en intervenciones policiales) |
| Sin duplicados | Quita las filas idénticas en todas las columnas (≈9 % del total, 14 % de los homicidios: pueden ser varias víctimas) |
| Bootstrap | 200 réplicas sorteando con reemplazo los meses dentro de cada bloque de 12 de la ventana |

«Favorable relativo» (en la app, «Pocos casos registrados») exige pasar todas: mismo veredicto en las
cuatro variantes, en al menos el 80 % de las réplicas y con −15 % de población. Si falla alguna, se
publica «Intermedia». Las pruebas nunca quitan una «Precaución alta» ni una alerta de homicidios.
Cada distrito exporta `robustez` (pruebas superadas, estabilidad y veredicto de cada variante).

**Regla estricta** (precaución ante la incertidumbre): se publica «Precaución alta» si la da la población
INEC 2022 o la mayoría (≥3 de 4) de las variantes, aunque el resultado base sea otro. Esos distritos
llevan `estricta: true` y un aviso que lo explica. No activa la alerta de homicidios ni la exclusión.

## Historial

`history.py` recalcula el veredicto con la ventana de 36 meses que termina en cada trimestre desde
dic-2017 (primera ventana completa con los CSV desde 2015), con los datos y reglas actuales y sin el
bootstrap (salvo el último punto, que es el publicado). Cada distrito exporta `historial.v` (una letra
por trimestre: L, A, S, I, F) y `historial.hom` (mediana de la razón de homicidios frente al país).
`update.py` descarga los CSV anteriores a la ventana solo para esto: no entran a la huella del cron
diario, que sigue bajando únicamente los años de la ventana.
