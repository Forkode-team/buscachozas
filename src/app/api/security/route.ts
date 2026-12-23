import model from '@/lib/security-model.json';
import { MODEL_META, securityPayload } from '@/lib/security-model';

export const dynamic = 'force-dynamic';

const API_VERSION = 'c2';
const MAX_BATCH = 2000;

const assess = (zona: unknown, canton: unknown, id?: unknown) =>
  securityPayload(String(zona ?? ''), String(canton ?? ''), new Date(), String(id ?? ''));

const meta = () => ({
  version: API_VERSION,
  modelo: MODEL_META.version,
  ventana: MODEL_META.window,
  vence: MODEL_META.expires,
  fuentes: MODEL_META.sources,
});

/**
 * Public district aggregates of the audited model (C2). No listings, tracking
 * or unpublished records.
 *   GET  /api/security                       model, districts and criteria
 *   GET  /api/security?zona=...&canton=...   verdict for one location
 *   POST /api/security  [{zona_exacta, canton}, ...]   verdicts in batch
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const headers = { 'Cache-Control': 'no-store' };
  if (params.has('zona') || params.has('canton')) {
    return Response.json({ ...meta(), resultado: assess(params.get('zona'), params.get('canton'), params.get('id_hash')) }, { headers });
  }
  return Response.json(
    {
      ...meta(),
      metodo: model.metodo,
      criterios: model.criterios,
      dimensiones: model.dimensiones,
      tasas_nacionales_100k: model.tasas_nacionales_100k,
      distritos: model.distritos,
    },
    { headers }
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'JSON inválido.' }, { status: 400 });
  }
  const rows = Array.isArray(body) ? body : (body as { filas?: unknown })?.filas;
  if (!Array.isArray(rows) || rows.length > MAX_BATCH) {
    return Response.json(
      { ok: false, error: `Enviá una lista de hasta ${MAX_BATCH} filas {zona_exacta, canton}.` },
      { status: 400 }
    );
  }
  const resultados = rows.map((r) => {
    const row = (r ?? {}) as Record<string, unknown>;
    return assess(row.zona_exacta, row.canton, row.id_hash);
  });
  return Response.json({ ...meta(), resultados }, { headers: { 'Cache-Control': 'no-store' } });
}
