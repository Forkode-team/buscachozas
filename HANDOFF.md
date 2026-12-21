# BuscaChozas · Hand-off técnico para agentes

**Actualizado el 21 de diciembre de 2026** · [Repositorio](https://github.com/Forkode-team/buscachozas) · [Producción](https://buscachozas-one.vercel.app/) · [Commit de referencia e0f869f](https://github.com/Forkode-team/buscachozas/commit/e0f869fbcd5a5d2db5f9fe587c76dbaf2c3c43a3) · [Deploy verificado](https://vercel.com/forkodes-projects/buscachozas/A2czKz59JZF6SiF2AVKwLWWogCiF)

El commit y el deploy de arriba documentan la fase inicial de UI/UX. La revisión de incidencia distrital descrita en la sección 3 es posterior a ese commit.

Las tres fases de UI/UX están implementadas en `main` y publicadas. El commit reúne 13 archivos, incluidos el editor de notas, los formateadores de presentación, sus pruebas y las exclusiones de Vercel. Se mantuvieron las dependencias, el esquema de Neon y las interfaces públicas.

## 1. Contexto para retomar el trabajo

Luis y Brenda usan BuscaChozas para explorar alquileres en Costa Rica, elegir finalistas y coordinar contactos y visitas. Usan celular y computadora por igual. Prefieren ajustes pequeños que conserven la identidad ForKode y las interacciones conocidas. Las tres etapas tienen igual prioridad.

La raíz Git es `web/` dentro de `agy_workspace`. En un clon independiente, usá la raíz del repositorio. Todas las rutas y comandos de este documento parten de ahí. Antes de editar, revisá `git status -sb` y `git log -1 --oneline` para identificar cambios posteriores a esta referencia. El [README](./README.md) documenta configuración local, variables y endpoints. Para trabajar en la interfaz con una base ya configurada basta con `npm run dev`. Los comandos de esquema y carga inicial modifican datos.

### Arquitectura y propiedad del estado

- **Servidor.** Next.js 15 App Router, React 19 y TypeScript. [page.tsx](./src/app/page.tsx) usa `force-dynamic`, consulta `getListingsWithTracking()` y `getPhotosMap()` en paralelo mediante Drizzle y Neon Postgres, y entrega los datos iniciales al cliente. Los errores de carga y actualización se presentan con una acción sugerida.
- **Cliente.** [AlquileresApp.tsx](./src/components/AlquileresApp.tsx) controla los datos, perfil, tema, filtros, selección de comparación, propiedad abierta, guardados y avisos. Deriva las propiedades parseadas, conteos, resultados y elementos visibles con `useMemo`. Los componentes secundarios reciben datos y callbacks. El texto en edición pertenece a `NoteEditor`.
- **Actualización.** El sondeo de 60 s consulta `/api/listings` y `/api/photos`. Se omite con la pestaña oculta, un diálogo abierto o guardados pendientes. Favoritos y estado de contacto tienen actualización optimista. Las notas requieren guardado explícito.
- **Tema.** [layout.tsx](./src/app/layout.tsx) aplica `data-theme` antes del primer pintado. [globals.css](./src/app/globals.css) define temas, componentes y puntos de corte con propiedades personalizadas de CSS. IBM Plex Sans se usa en títulos, precios e indicadores. Inter se usa en controles y datos tabulares. Paleta ForKode: `#0e1d29`, `#1172a1`, `#02c2e2`, `#c1c2c3`, `#ffffff`.

| Dato | Ubicación | Comportamiento |
| --- | --- | --- |
| Perfil | `sessionStorage['alquileres.person']` | Luis = 0, Brenda = 1. Luis es el perfil inicial. |
| Borrador | `sessionStorage['buscachozas.draft:<persona>:<id>']` | JSON con `base` y `text`. Se recupera en la misma pestaña. |
| Tema | `localStorage['buscachozas.theme']` | `light` o `dark`. |
| Orden | `localStorage['alquileres.sortIndex']` | Índice de 0 a 4. Limpiar filtros conserva el orden. |
| Filtros, comparación y detalle | Estado React | Se reinician al recargar, salvo el orden. |
| Favoritos, notas guardadas y contacto | Neon, vía `PATCH /api/tracking/[id]` | Favoritos y notas por persona. Estado de contacto compartido. |

**Privacidad.** El selector de persona funciona sin autenticación. Las notas guardadas son visibles para quien tenga acceso al enlace. El borrador local se envía al pulsar «Guardar nota». Evitá usar datos sensibles en pruebas, capturas o ejemplos.

## 2. Cambios implementados

### Fase 1 · Filtros y protección de notas

[FilterBar.tsx](./src/components/FilterBar.tsx) y [StatsBar.tsx](./src/components/StatsBar.tsx) comparten el estado de filtros del contenedor.

- Los indicadores preservan las demás restricciones. «Activas» cambia la categoría a `activas`. «Favoritas» alterna `only/all`. «Contactadas» y «Visitas» alternan `callState` entre `contact` o `3` y vacío. El arreglo `activeStats` permite señalar varios criterios simultáneos.
- Los conteos superiores resumen el catálogo activo. El total de resultados y «Ver N resultados» reflejan la intersección de filtros. Por ejemplo, si se elige «Estrictas» y luego «Favoritas», se conserva «Estrictas».
- Hasta 900 px, el panel móvil distribuye las cuatro categorías en 2×2. Los chips removibles incluyen categorías distintas de «Activas» y cualquier presupuesto habilitado, incluso ₡385.000. El límite inicial está desactivado mediante `unlimited: true`. La búsqueda admite el atajo `/`.
- En pantallas estrechas se ajustaron el presupuesto, la cuadrícula de especificaciones y el encabezado. A 320 px debe quedar visible el botón de exportación. En tema oscuro los títulos de ubicación y enlaces del comparador usan `#60c6f3`.

#### Ciclo del borrador y conflicto 409

[DetailDrawer.tsx](./src/components/DetailDrawer.tsx) monta [NoteEditor.tsx](./src/components/NoteEditor.tsx) con una clave React por persona y propiedad. El límite es de 1200 caracteres.

1. Cada edición conserva el texto y la versión guardada de partida. Cerrar con Escape, usar un gesto, navegar con las flechas o recargar la pestaña permite recuperar el borrador. Si el navegador bloquea el almacenamiento, el editor advierte que el texto se perderá al cerrar.
2. «Guardar nota» envía `{ persona, key: 'nota', value, anterior }`. El valor de `anterior` debe ser la base del borrador. Cambiar de propiedad durante la solicitud debe mantener aislados ambos editores.
3. Ante un 409, el contenedor incorpora `currentNote` a la nota de esa persona. Si coincide con el texto enviado, trata la operación como guardada. Si difiere, el editor muestra la versión remota y bloquea el guardado mientras exista el conflicto.
4. «Descartar borrador» recupera la versión guardada. «Revisé los cambios y quiero usar mi borrador» actualiza la base y conserva el texto local. Todavía hace falta pulsar «Guardar nota». Nunca reintentar automáticamente con la base remota.
5. Guardar con éxito, descartar o volver al texto ya guardado limpia el borrador correspondiente. Un error de red conserva la edición para reintentar.

### Fase 2 · Tarjetas, detalle y presentación

- [PropertyCard.tsx](./src/components/PropertyCard.tsx) usa `.cover-empty` para las portadas sin fotografías. En móvil tienen un mínimo de 88 px. Las portadas con foto conservan el carrusel y la proporción. La clase `.no-photo` pertenece a la galería del detalle y tiene otro fondo.
- El precio incluye «/ mes» cuando existe un importe finito. Las tarjetas flexibles muestran hasta dos líneas del motivo incluido en `porcentaje_ajuste`. `fitReason` conserva paréntesis internos y omite el motivo si falta.
- La tarjeta conserva selección de números, copia, llamada, WhatsApp y enlace al anuncio según disponibilidad. El nombre del contacto y la información completa siguen en el detalle. Sin teléfono, la acción principal dirige al portal.
- [presentation.ts](./src/lib/presentation.ts) centraliza `formatScore`, `formatSecurity`, `fitReason`, `formatEntryCost` y `CONTACT_LABELS`. Los puntajes usan coma decimal y se simplifica «Segura (Riesgo Bajo)» sin cambiar la clasificación. El orden muestra «Mejor puntaje», «Mayor seguridad» y «Menor precio». Las bajas se presentan como «Inactivas».
- [HeaderBar.tsx](./src/components/HeaderBar.tsx) conserva el skyline, selector de persona, tema, actualización y CSV. El estado comunica hora de actualización o guardado. El detalle usa «Notas de la propiedad» y mantiene la barra de contacto inferior.

### Fase 3 · Pareja, comparación y seguimiento

| `QuickMode` | Vista | Regla |
| --- | --- | --- |
| `all` | Todas | Sin restricción adicional de favoritas o antigüedad. |
| `only` | Mis favoritas | Incluye las coincidencias de ambos. |
| `other` | De Brenda / De Luis | La otra persona la marcó y el perfil activo todavía no. No implica que esté sin revisar. |
| `both` | Ambos | Ambos marcaron la propiedad. |
| `fresh` | Nuevas | Activas de hoy y los dos días anteriores según el calendario de Costa Rica. |

La barra rápida admite desplazamiento horizontal y mantiene visible la selección al cambiar de modo, perfil o ancho. Al marcar una favorita desde `other`, la tarjeta sale de esa vista y entra en `both`. Los avisos distinguen una favorita propia, una coincidencia y la eliminación de una marca que la pareja conserva.

- [ComparisonTray.tsx](./src/components/ComparisonTray.tsx) admite una selección de hasta cuatro propiedades. [ComparisonModal.tsx](./src/components/ComparisonModal.tsx) compara de dos a cuatro. «Solo diferencias» compara el texto presentado en cada fila, incluidos los valores ausentes. Un `ResizeObserver` detecta si hace falta mostrar la indicación de desplazamiento. Se mantienen fijas la cabecera y la primera columna.
- **Costo de entrada** suma alquiler mensual y depósito en colones. Se admite cero explícito como depósito y se interpretan los importes numéricos sin moneda como CRC. Si falta el alquiler, el depósito es ambiguo o figura en dólares, se muestra «Por confirmar». No se convierten divisas ni se estiman gastos adicionales.
- **Contacto.** El contrato de [types.ts](./src/lib/types.ts) conserva los valores de `CALL_STATES` en orden: `Pendiente`, `Llamado`, `Sin respuesta`, `Visita agendada`, `Descartado`. La interfaz muestra «Contactado» para `Llamado`. «Contactadas» incluye los índices 1, 2 y 3. Abrir WhatsApp, el portal o el teléfono deja intacto el estado.
- **Deshacer.** Tras confirmar el cambio, un aviso de 5 s permite enviar otro PATCH con el valor previo. Los avisos sin acción duran 3 s. El aviso se monta dentro del diálogo cuando el detalle está abierto. El identificador de versión evita que el cierre animado de un aviso viejo elimine el nuevo.

## 3. Invariantes que hay que conservar

### Datos y seguridad de zona

- [security.ts](./src/lib/security.ts) calcula un índice interno de incidencia relativa. Cada fila del CSV anual del OIJ cuenta una vez. Se agrupan hurto, asalto, robo, robo de vehículo, tacha de vehículo y homicidio. Se usa la provincia, cantón y distrito del registro. Se omiten territorios desconocidos. La base es el cuadro 11 de [INEC 2022](https://admin.inec.cr/sites/default/files/2023-11/reResultadosEstimacionPoblacionVivienda2022_3.xlsx), extraído por `python scripts/population.py` para ocho cantones de San José y Cartago.
- La tasa de referencia es `registros × 10000 / población de 2022`. La puntuación es `10 × (distritos con tasa mayor + 0,5 × distritos empatados) / 55`, con un decimal. No es una probabilidad individual ni una calificación oficial. En [parser.ts](./src/lib/parser.ts), `getSecurityLevel` da prioridad a «Incidencia mayor» (hasta 3,3), «media» (3,4–6,6) y «menor» (desde 6,7). Los umbrales anteriores solo sirven para datos heredados.
- La identificación usa el cantón y el distrito antes del paréntesis, con equivalencias explícitas. Los cantones sin distrito confirmado quedan sin puntaje. `GET /api/security` entrega los perfiles, equivalencias y la huella del archivo. Los auditores locales AGY, Opus y Codex usan la misma fuente mediante `.agents/orchestrator/indice_seguridad_cr.py`. Las skills mantienen `Provincia > Cantón > Distrito (Barrio)`. `/api/sync` recalcula los tres campos aunque entren valores antiguos.
- El cron de los lunes revisa catálogo, CSV, Atlas y libro del INEC, y consulta el año calendario cerrado más reciente. Si falta el nuevo año, vuelve a comprobar el último disponible. Si falla la validación, devuelve 503 y conserva el corte anterior. El reporte de bajas sigue funcionando. No llamar al cron real para hacer pruebas.
- [security-store.ts](./src/lib/security-store.ts) guarda los agregados en `executions` con origen `security:districts:v1` y actualiza solo `indice_seguridad`, `detalle_criminalidad` y `fuente_seguridad`. Se incluye un corte de respaldo de 2025. Para verificar sin escribir, ejecutar `npx tsx scripts/security.ts`. Con `--apply` se publica en la base configurada. Si cambia la fuente del INEC, revisar período, denominadores, cobertura y hash antes de regenerar la referencia y actualizar textos y pruebas. El denominador de 2022 permanece fijo hasta esa revisión.
- `GET /api/listings` entrega un objeto con `ok`, `listings` y `updatedAt`. [La variante `?format=json`](./src/app/api/listings/route.ts) entrega una **matriz con encabezados** consumida por `.agents/orchestrator/auditor_orquestador_agy.py` en el espacio de trabajo superior. Conservar el formato y orden de columnas.
- Preservar el tracking sin `ON DELETE CASCADE` y las fotos de origen `manual`. La revalidación semanal sigue definida en [vercel.json](./vercel.json) para los lunes a las 14:00 UTC, 08:00 en Costa Rica.

### Movimiento, gestos y accesibilidad

- [animations.ts](./src/lib/animations.ts) es el único punto de importación de anime.js v5. WAAPI gestiona transformaciones y opacidad. `animate()` cubre números, indicadores y trazos SVG. `createScope` gestiona limpieza y movimiento reducido. Los resortes se crean por uso: `snappy` 320 ms, `tactile` 420 ms y `gentle` 280 ms.
- La entrada de la cuadrícula depende solo de `filterAnimKey`. Nunca agregar `rawListings` como dependencia. Se muestran 24 tarjetas iniciales y se agregan 16 por lote con `IntersectionObserver`. Mantener `data-revealed="1"` y limpiar estilos en la salida de efectos para evitar tarjetas ocultas o reanimadas.
- En botones internos preservar la protección de doble clic y selección. En carruseles mantener `touch-action: pan-y` y confirmar intención horizontal con `abs(dx) > 10` y `abs(dx) > abs(dy) * 1.2`. El indicador deslizante omite controles de ancho cero.
- [PhotoGallery.tsx](./src/components/PhotoGallery.tsx) conserva zoom 1×–4×, paneo, miniaturas, flechas y Escape. Para cierres animados de diálogos, proteger con `closingRef` y esperar la salida antes de llamar a `close()`. Respetar `prefers-reduced-motion` y la vibración opcional.
- El SVG global define una sola vez `matchHeartGrad`. Las partículas de coincidencia se montan en el diálogo más cercano o en `document.body` para evitar recortes y se eliminan al finalizar.

## 4. Verificación y publicación

**Resultado para e0f869f.** Pasaron 24 pruebas Vitest en cuatro archivos y el build de producción con TypeScript. Las 13 pruebas nuevas de [presentation.test.ts](./src/lib/__tests__/presentation.test.ts) cubren etiquetas, motivos, formatos de seguridad y costos confirmados o ambiguos. Los flujos de navegador se probaron por separado en Chrome con Playwright, con tamaños emulados y escrituras interceptadas. Esos escenarios no forman parte de `npm test`. No se hicieron pruebas en dispositivos físicos.

**Revisión de incidencia distrital.** Pasaron 35 pruebas, incluidas ocho sobre datos y tres sobre el cron con dependencias simuladas. El 21 de diciembre de 2026 se actualizaron 133 registros, 116 con cobertura y 17 con datos insuficientes. No fijar esos conteos en verificaciones futuras.

### Lista de regresión para el siguiente agente

- [ ] Revisar 320, 360, 390, 768, 1280 y 1440 px en ambos temas. Comprobar exportación, contraste, filtros 2×2, foco, atajo `/`, Escape y movimiento reducido.
- [ ] Aplicar «Estrictas» y ₡385.000. Confirmar ambos chips y el mismo resultado al entrar a favoritas por cualquiera de los dos accesos. Cambiar de perfil y comprobar `other` y `both`.
- [ ] Escribir una nota, navegar, cerrar y recargar. Verificar aislamiento entre personas y propiedades. Simular 409 con texto distinto, revisar la versión remota, guardar y descartar. Probar también fallo de red.
- [ ] Comparar de dos a cuatro opciones, activar «Solo diferencias», verificar desplazamiento, depósitos desconocidos y alertas. Cambiar y deshacer el contacto desde tarjeta y detalle con respuestas simuladas.
- [ ] Deslizar fotografías y recorrer el listado. Verificar que mutar favoritos o notas no reinicie la animación del grid. Usar datos de prueba o interceptar PATCH para evitar cambios reales.

### Comandos desde la raíz Git

Antes de cada commit, ejecutar y comprobar que concluyan correctamente:

```sh
npm test
npm run build
git diff --check
```

Para publicar una versión autorizada, usar el flujo de Vercel CLI del equipo mientras no esté habilitado el despliegue automático de GitHub:

```sh
vercel deploy --prod --yes --scope forkodes-projects
```

Comprobar que Vercel informe `READY`, que el alias sea `buscachozas-one.vercel.app` y que la portada y `/api/listings?format=json` respondan HTTP 200 con la forma esperada. La publicación y el push a GitHub son pasos independientes.

[.vercelignore](./.vercelignore) excluye `.env*`, `.neon`, `.vercel`, `.next`, `node_modules` y `*.tsbuildinfo` de la carga. Revisar también los archivos preparados para Git. Nunca incluir credenciales, archivos locales de entorno ni configuración privada en commits, mensajes o capturas.
