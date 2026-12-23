import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { properties } from '@/db/schema';
import { MODEL_META, assessSecurity, securityColumns } from './security-model';

/**
 * Brings the three stored security columns of every property in line with the
 * audited model (C2) deployed with the app. Only rows whose text differs are
 * written, and only those three columns. Reads already recompute the verdict,
 * so this keeps the database itself (and anything reading it directly) honest.
 *
 * The former 0-10 district index (security.ts, v1) is no longer written.
 */
export async function syncSecurityColumns(apply = false, now = new Date()) {
  const db = getDb();
  const rows = await db
    .select({
      id: properties.idHash,
      zone: properties.zonaExacta,
      canton: properties.canton,
      indice: properties.indiceSeguridad,
      detalle: properties.detalleCriminalidad,
      fuente: properties.fuenteSeguridad,
    })
    .from(properties);

  const changes = rows
    .map((row) => {
      const a = assessSecurity(row.zone, row.canton, now, row.id);
      return { row, a, cols: securityColumns(a) };
    })
    .filter(
      ({ row, cols }) =>
        row.indice !== cols.indice_seguridad ||
        row.detalle !== cols.detalle_criminalidad ||
        row.fuente !== cols.fuente_seguridad
    )
    .map(({ row, cols }) => ({ id: row.id, zone: row.zone, canton: row.canton, ...cols }));

  let updated = 0;
  if (apply && changes.length) {
    // One statement. Match the original geography too, in case a sync ran meanwhile.
    const result = await db.execute(sql`
      UPDATE properties AS p SET
        indice_seguridad = d.indice_seguridad,
        detalle_criminalidad = d.detalle_criminalidad,
        fuente_seguridad = d.fuente_seguridad
      FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS d(
        id text, zone text, canton text, indice_seguridad text, detalle_criminalidad text, fuente_seguridad text
      )
      WHERE p.id_hash = d.id AND p.zona_exacta = d.zone AND p.canton = d.canton
        AND (p.indice_seguridad, p.detalle_criminalidad, p.fuente_seguridad)
          IS DISTINCT FROM (d.indice_seguridad, d.detalle_criminalidad, d.fuente_seguridad)
      RETURNING p.id_hash
    `);
    updated = result.rows.length;
  }
  return { model: MODEL_META.version, total: rows.length, pending: changes.length, updated };
}
