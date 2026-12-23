import { neon } from '@neondatabase/serverless';

let ready: Promise<unknown> | null = null;

export function sqlClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está configurada.');
  const sql = neon(url);
  // Additive table, created on first use (no existing data is touched).
  ready ??= sql`CREATE TABLE IF NOT EXISTS zonas_evitadas (
    zona_key text PRIMARY KEY,
    etiqueta text NOT NULL DEFAULT '',
    marcado_por text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`.catch((err) => {
    ready = null;
    throw err;
  });
  return { sql, ready };
}

export async function readAvoidedZones() {
    const { sql, ready: r } = sqlClient();
    await r;
    const rows = (await sql`SELECT zona_key, etiqueta, marcado_por FROM zonas_evitadas ORDER BY created_at`) as Array<{
      zona_key: string;
      etiqueta: string;
      marcado_por: string;
    }>;
    return rows.map(x => ({ key: x.zona_key, label: x.etiqueta, marcadoPor: x.marcado_por }));
}
