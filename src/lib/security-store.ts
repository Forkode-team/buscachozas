import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { executions, properties } from '@/db/schema';
import baseline from './security-baseline.json';
import { lookup, profiles, type Snapshot } from './security';
import { downloadSnapshot } from './security-sources';

const source = 'security:districts:v1';

export async function latestSnapshot(): Promise<Snapshot> {
  const [last] = await getDb().select({ detail: executions.detail }).from(executions)
    .where(eq(executions.source, source)).orderBy(desc(executions.id)).limit(1);
  return last ? JSON.parse(last.detail) : baseline;
}

export async function publishSnapshot(snapshot: Snapshot, apply = false) {
  const db = getDb();
  const index = profiles(snapshot);
  const rows = await db.select({
    id: properties.idHash, zone: properties.zonaExacta, canton: properties.canton,
  }).from(properties);
  const changes = rows.map(row => ({
    ...row, ...lookup(index, row.zone, row.canton),
  }));
  const covered = changes.filter(c => c.indice_seguridad !== index.missing.indice_seguridad).length;
  if (rows.length && !covered) throw new Error('Sin coincidencias distritales. Revisar geografía.');
  let updated = 0;
  if (apply) {
    // One atomic statement. Match the original geography too, in case a sync ran meanwhile.
    const result = await db.execute(sql`
      WITH saved AS (
        INSERT INTO executions (source, detail) VALUES (${source}, ${JSON.stringify(snapshot)})
        RETURNING id
      )
      UPDATE properties AS p SET
        indice_seguridad = d.indice_seguridad,
        detalle_criminalidad = d.detalle_criminalidad,
        fuente_seguridad = d.fuente_seguridad
      FROM saved, jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS d(
        id text, zone text, canton text, indice_seguridad text, detalle_criminalidad text, fuente_seguridad text
      )
      WHERE p.id_hash = d.id AND p.zona_exacta = d.zone AND p.canton = d.canton
        AND (p.indice_seguridad, p.detalle_criminalidad, p.fuente_seguridad)
          IS DISTINCT FROM (d.indice_seguridad, d.detalle_criminalidad, d.fuente_seguridad)
      RETURNING p.id_hash
    `);
    updated = result.rows.length;
  }
  return { year: snapshot.year, checked: snapshot.checked, total: rows.length, covered, updated };
}

export async function refreshSecurity(apply = false) {
  const previous = await latestSnapshot();
  const year = new Date().getUTCFullYear() - 1;
  let next: Snapshot;
  try {
    next = await downloadSnapshot(Math.max(previous.year, year));
  } catch (error) {
    if (year <= previous.year) throw error;
    console.warn('Año nuevo sin validar, revisando el último año disponible', year);
    next = await downloadSnapshot(previous.year);
  }
  return publishSnapshot(next, apply);
}
