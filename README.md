# BuscaChozas

[![Live on Vercel](https://img.shields.io/badge/Live-buscachozas--one.vercel.app-0e1d29?style=for-the-badge&logo=vercel&logoColor=02c2e2)](https://buscachozas-one.vercel.app/)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-1172a1?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Neon Postgres](https://img.shields.io/badge/Neon-Postgres-02c2e2?style=for-the-badge&logo=postgresql&logoColor=0e1d29)](https://neon.tech/)

Explorador y gestor compartido de alquileres independientes en Costa Rica (**Luis & Brenda**), construido con **Next.js 15**, **Neon Postgres (Drizzle ORM)**, **Gmail SMTP**, **anime.js v5** y desplegado en **Vercel**.

**Producción:** [https://buscachozas-one.vercel.app/](https://buscachozas-one.vercel.app/)

**Para continuar el desarrollo**, consultá el [hand-off técnico para agentes](./HANDOFF.md). Incluye los cambios de UI/UX, los contratos de datos, las pruebas de regresión y el procedimiento de publicación.

---

## Características principales

- **Catálogo curado e independiente:** Filtra apartamentos y casas 100% independientes (`>= 2` cuartos, cocina y baño privados) clasificados por coincidencia `ESTRICTA` / `FLEXIBLE`, presupuesto, zonas, servicios incluidos y estado de llamada.
- **Incidencia distrital:** Índice interno comparativo de 55 distritos. Usa [registros anuales del OIJ](https://datosabiertospj.poder-judicial.go.cr/dataset/estadisticas-policiales) y población base del INEC 2022. El detalle muestra metodología, seis tipos de registros, período y enlaces. Sin distrito identificable se presenta «Datos insuficientes».
- **Seguimiento compartido en pareja:** Selector **`Luis | Brenda`** sin login, favoritas propias y exclusivas de la pareja, coincidencias `♥ Ambos`, estado de contacto con opción de deshacer y notas con borradores por pestaña y control de conflictos (`409 Conflict`).
- **Galería y comparador:** Carrusel en portada con indicadores de paginación y gestos táctiles, cajón de detalles con especificaciones 2×2, lightbox pantalla completa (`1x`–`4x` zoom/paneo) y tabla comparativa de hasta 4 propiedades resaltando mejor precio, puntaje y seguridad.
- **Diseño ForKode + Modo Claro/Oscuro:** Paleta `#0e1d29`, `#1172a1`, `#02c2e2`, `#c1c2c3`, `#ffffff` con toggle persistente en `localStorage`, tipografías **IBM Plex Sans** + **Inter** (`tabular-nums`) y animaciones **anime.js v5** respetando `prefers-reduced-motion`.
- **Automatización diaria y exportación:** Revalidación automática de anuncios vía Vercel Cron (`0 14 * * *` UTC — diariamente 8:00 AM Costa Rica), reportes HTML por Gmail SMTP (`nodemailer`) y descarga CSV UTF-8 con BOM protegida contra formula injection.

---

## Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| Base de datos | Neon Postgres + Drizzle ORM |
| Animaciones e iconos | `animejs` v5, `lucide-react` |
| Validación y parsing | `zod`, `papaparse` |
| Correo | `nodemailer` (Gmail SMTP) |
| Pruebas | Vitest |
| Hosting & Cron | Vercel (`vercel.json`) |

---

## Inicio rápido (desarrollo local)

```bash
npm install
cp .env.example .env.local
# Completa las variables en .env.local

npm run db:push   # Empuja el esquema Drizzle a Neon Postgres
npm run db:seed   # Carga propiedades, fotos y tracking inicial (si aplica)
npm run dev       # Inicia servidor local en http://localhost:3000
```

### Scripts disponibles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo Next.js |
| `npm run build` | Build de producción + verificación de tipos |
| `npm run start` | Ejecuta el build de producción |
| `npm test` | Ejecuta suites de pruebas con Vitest |
| `npm run db:push` | Aplica el esquema `src/db/schema.ts` en Neon |
| `npm run db:seed` | Siembra datos iniciales en la base de datos |

---

## Variables de entorno

Copia `.env.example` a `.env.local` (y configúralas en **Vercel → Project Settings → Environment Variables**). Nunca subas `.env.local` al repositorio.

| Variable | Descripción |
| --- | --- |
| `DATABASE_URL` | Cadena de conexión de Neon Postgres (`sslmode=require`) |
| `ALQUILERES_SYNC_KEY` | Clave secreta (>= 32 caracteres hex) para autorizar `POST /api/sync` |
| `CRON_SECRET` | Secreto usado por Vercel Cron para `GET /api/cron/revalidate` |
| `GMAIL_USER` | Cuenta Gmail remitente para reportes HTML |
| `GMAIL_APP_PASSWORD` | Contraseña de aplicación de Gmail (16 caracteres) |
| `REPORT_RECIPIENTS` | Destinatarios separados por coma para reportes semanales |
| `NEXT_PUBLIC_APP_URL` | URL pública de la aplicación (`https://buscachozas-one.vercel.app`) |

---

## Endpoints API y Cron

| Método y ruta | Auth | Propósito |
| --- | --- | --- |
| `GET /api/listings` | Pública | Lista propiedades + tracking (`?format=json` devuelve matriz compatible con el orquestador Python) |
| `GET /api/security` | Pública | Último corte distrital validado, equivalencias y huella SHA-256 del CSV, sin datos de anuncios o personas |
| `GET /api/photos` | Pública | Mapa agrupado de fotos por propiedad (prioriza fotos `manual`) |
| `PATCH /api/tracking/[id]` | Pública | Actualiza favorita, estado de llamada o nota (validación Zod + optimistic lock) |
| `POST /api/sync` | `Bearer` / `syncKey` | Upsert de propiedades y fotos + envío opcional de reporte HTML |
| `GET /api/cron/revalidate` | `CRON_SECRET` | Revalida anuncios y actualiza las estadísticas distritales (cron diario) |
| `GET /api/export` | Pública | Exporta el catálogo actualizado en CSV UTF-8 con BOM |

---

## Despliegue en Vercel

El proyecto está configurado para producción en **[https://buscachozas-one.vercel.app/](https://buscachozas-one.vercel.app/)** bajo el equipo `forkodes-projects`.

- **Configuración de cron:** definida en [`vercel.json`](./vercel.json) (`0 14 * * *` UTC → `/api/cron/revalidate`).
- **Build:** `npm run build` (framework preset: **Next.js**, root directory: `.`).

## Seguridad y vigencia · C2 m2

La vista inicial incluye precaución alta y oculta alertas fuertes de homicidios, zonas evitadas, evidencia insuficiente y confianza baja. Los controles de precaución alta, evidencia y confianza persisten por navegador. Las alertas de homicidios requieren una acción explícita al abrir la aplicación. El acceso por enlace sigue incluyendo el seguimiento compartido.

Aplicar la migración aditiva de `scripts/vigencia.sql` antes de actualizar una base existente. La revisión diaria distingue FICHA, REVISAR y BAJA. Un enlace reconocido no garantiza disponibilidad. El cron empieza por los anuncios con la revisión más antigua y guarda cada lote. Solo una baja explícita o HTTP 404/410 inactiva la propiedad. Una nueva importación con la misma URL conserva la baja.

`POST /api/sync` sigue aceptando matrices de 20 y 26 columnas. Admite además `evidencia`, un objeto por id_hash con los campos opcionales `fecha_publicacion` (AAAA-MM-DD en Costa Rica), `evidencia_deposito` (cita con monto o equivalencia inequívoca) y `condiciones_ocupacion`. El CSV descargable añade estos campos y el estado de revisión al final. La matriz de compatibilidad de `/api/listings?format=json` conserva su estructura.

El indicador de motos incluye las modalidades de reparto, mensajería y cobro. Los resultados de `/api/security` incluyen etiqueta_veredicto, distritos_alerta_letal y motivos_por_distrito. Para publicar, probar una rama con una base de vista previa separada y luego integrar en main mediante Git. No usar el cron de producción para pruebas.

## Cobertura y revisión de distritos · 23 de diciembre de 2026

La regla de cobertura está en `src/lib/coverage.json`. Desamparados solo admite Gravilias identificado. Las fichas fuera de cobertura se conservan en la base con su seguimiento, se omiten del catálogo, del CSV y de las nuevas opciones por correo, y se ignoran en futuras importaciones. El campo `outsideCoverage` devuelve la cantidad omitida. No se cuenta una exclusión geográfica como una baja del portal.

La confianza baja incluye la discrepancia poblacional del 20 % o más que ya evalúa C2 y los datos vencidos. El veredicto estadístico por distrito se conserva en el modelo. Una ficha de confianza baja no recibe la etiqueta de pocos casos registrados. La consulta por ubicación en `/api/security` devuelve `en_cobertura`, `oculta_por_defecto` y `avisos_posteriores`. El indicador histórico `excluida` mantiene su significado de alerta fuerte de homicidios. Enviar `id_hash` para considerar la revisión individual del anuncio.

En `src/lib/location-review.ts` se registran las contradicciones por anuncio y los reportes distritales posteriores al corte, con fecha del hecho y enlaces. Es una revisión manual, sin cobertura exhaustiva de prensa. Los avisos reducen la confianza sin sumar casos al OIJ ni atribuir hechos a una dirección. Dejan de aplicarse cuando el corte alcanza el mes del suceso. Retirar la revisión de una ubicación al comprobar el distrito en origen.

## Distritos y mapas · 23 de diciembre de 2026

Las fichas rotuladas Tres Ríos sin barrio confirmado se contrastan con siete distritos por preferencia de búsqueda. Río Azul conserva su evaluación propia y se incluye si se nombra explícitamente o si solo se conoce el cantón La Unión. El cambio no modifica los conteos de delitos ni confirma la dirección.

Aplicá `scripts/vigencia.sql` antes del despliegue. La revisión periódica de fichas guarda en `maps_url` un enlace de Google Maps de la descripción o un punto aproximado publicado en el mapa o en los datos estructurados de la vivienda. Se descartan puntos inválidos o contradictorios. El mapa es opcional y no influye en la evaluación distrital. También se puede pegar un enlace de Google Maps en las notas compartidas. Los enlaces se abren en otra pestaña al hacer clic.
