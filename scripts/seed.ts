import { config as loadEnv } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import { sql } from 'drizzle-orm';

loadEnv({ path: '.env.local' });
loadEnv({ path: '.env' });

import { getDb } from '../src/db';
import { executions, tracking } from '../src/db/schema';
import { syncCatalog } from '../src/lib/queries';
import { isTruthyFlag } from '../src/lib/parser';
import { CALL_STATES } from '../src/lib/types';

const LEGACY_SHEET_URL =
  'https://script.google.com/macros/s/AKfycbwEbRRN5TsTpgJR3guX4gpx_EInpqOFlQkHwdfXjafn5EMTnfwKfyGHsVk6N5RPp-qt9Q/exec?format=json';

async function fetchLegacyTracking(): Promise<
  Array<{
    idHash: string;
    favoritoLuis: boolean;
    favoritoBrenda: boolean;
    estadoLlamada: string;
    notaLuis: string;
    notaBrenda: string;
  }>
> {
  try {
    const resp = await fetch(LEGACY_SHEET_URL, {
      signal: AbortSignal.timeout(12000),
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as unknown;
    if (!Array.isArray(data) || data.length < 2 || !Array.isArray(data[0])) {
      return [];
    }
    const headers = (data[0] as string[]).map((h) => String(h ?? '').trim());
    const idx = (name: string) => headers.indexOf(name);
    const iId = idx('id_hash');
    const iFav = idx('favorito');
    const iFavL = idx('favorito_luis');
    const iFavB = idx('favorito_brenda');
    const iNotaL = idx('nota_luis');
    const iNotaB = idx('nota_brenda');
    const iEstado = idx('estado_llamada');
    if (iId < 0) return [];

    const validStates = new Set<string>(CALL_STATES);
    const items = [];
    for (const rawRow of data.slice(1)) {
      if (!Array.isArray(rawRow)) continue;
      const idHash = String(rawRow[iId] ?? '').trim();
      if (!idHash) continue;
      const favLuis =
        iFavL >= 0 ? isTruthyFlag(rawRow[iFavL]) : iFav >= 0 ? isTruthyFlag(rawRow[iFav]) : false;
      const favBrenda = iFavB >= 0 ? isTruthyFlag(rawRow[iFavB]) : false;
      const notaLuis = iNotaL >= 0 ? String(rawRow[iNotaL] ?? '') : '';
      const notaBrenda = iNotaB >= 0 ? String(rawRow[iNotaB] ?? '') : '';
      const rawEstado = iEstado >= 0 ? String(rawRow[iEstado] ?? '').trim() : '';
      const estadoLlamada = validStates.has(rawEstado) ? rawEstado : '';

      if (favLuis || favBrenda || notaLuis || notaBrenda || estadoLlamada) {
        items.push({
          idHash,
          favoritoLuis: favLuis,
          favoritoBrenda: favBrenda,
          estadoLlamada,
          notaLuis,
          notaBrenda,
        });
      }
    }
    return items;
  } catch {
    console.warn('Aviso: no se pudo leer el seguimiento legado de Google Sheets; se omite migración de votos.');
    return [];
  }
}

function parseCsvFile(filePath: string): string[][] {
  const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const parsed = Papa.parse<string[]>(raw, {
    delimiter: ',',
    skipEmptyLines: 'greedy',
  });
  if (parsed.errors.length > 0) {
    throw new Error(`Error parseando ${filePath}: ${parsed.errors[0].message}`);
  }
  return parsed.data;
}

async function main() {
  const rootDir = path.resolve(process.cwd(), '..');
  const masterPath = path.join(rootDir, 'alquileres_master.csv');
  const photosPath = path.join(rootDir, 'alquileres_fotos.csv');

  if (!fs.existsSync(masterPath)) {
    throw new Error(`No existe ${masterPath}`);
  }

  const rows = parseCsvFile(masterPath);
  const fotos = fs.existsSync(photosPath) ? parseCsvFile(photosPath) : null;

  const { updated, photosUpdated } = await syncCatalog({
    agente: 'Seed-Inicial',
    rows,
    fotos,
  });

  const legacyTracking = await fetchLegacyTracking();
  let trackingMigrated = 0;
  if (legacyTracking.length > 0) {
    const db = getDb();
    for (let i = 0; i < legacyTracking.length; i += 50) {
      const batch = legacyTracking.slice(i, i + 50).map((t) => ({
        ...t,
        updatedBy: 'Migracion-Sheets',
        updatedAt: new Date(),
      }));
      await db
        .insert(tracking)
        .values(batch)
        .onConflictDoUpdate({
          target: tracking.idHash,
          set: {
            favoritoLuis: sql`excluded.favorito_luis OR ${tracking.favoritoLuis}`,
            favoritoBrenda: sql`excluded.favorito_brenda OR ${tracking.favoritoBrenda}`,
            estadoLlamada: sql`CASE WHEN ${tracking.estadoLlamada} <> '' THEN ${tracking.estadoLlamada} ELSE excluded.estado_llamada END`,
            notaLuis: sql`CASE WHEN ${tracking.notaLuis} <> '' THEN ${tracking.notaLuis} ELSE excluded.nota_luis END`,
            notaBrenda: sql`CASE WHEN ${tracking.notaBrenda} <> '' THEN ${tracking.notaBrenda} ELSE excluded.nota_brenda END`,
            updatedAt: new Date(),
          },
        });
    }
    trackingMigrated = legacyTracking.length;
    await db.insert(executions).values({
      source: 'Seed-Inicial',
      detail: `${trackingMigrated} registros de seguimiento migrados desde Google Sheets`,
    });
  }

  console.log(
    JSON.stringify({
      ok: true,
      properties: updated,
      photos: photosUpdated,
      trackingMigrated,
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
