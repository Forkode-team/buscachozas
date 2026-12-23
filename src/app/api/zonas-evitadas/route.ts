import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';
import { z } from 'zod';
import { PEOPLE } from '@/lib/types';

export const dynamic = 'force-dynamic';

let ready: Promise<unknown> | null = null;

function sqlClient() {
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

export async function GET() {
  try {
    const { sql, ready: r } = sqlClient();
    await r;
    const rows = (await sql`SELECT zona_key, etiqueta, marcado_por FROM zonas_evitadas ORDER BY created_at`) as Array<{
      zona_key: string;
      etiqueta: string;
      marcado_por: string;
    }>;
    return NextResponse.json(
      {
        ok: true,
        zonas: rows.map((x) => ({ key: x.zona_key, label: x.etiqueta, marcadoPor: x.marcado_por })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/zonas-evitadas error:', err);
    return NextResponse.json({ ok: false, error: 'No se pudieron leer las zonas.' }, { status: 500 });
  }
}

const putSchema = z.object({
  key: z.string().min(3).max(200).regex(/^[dz]:/),
  label: z.string().max(200),
  persona: z.enum(PEOPLE),
  value: z.boolean(),
});

export async function PUT(request: Request) {
  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Cambio inválido.' }, { status: 400 });
  }
  try {
    const { sql, ready: r } = sqlClient();
    await r;
    const { key, label, persona, value } = parsed.data;
    if (value) {
      await sql`INSERT INTO zonas_evitadas (zona_key, etiqueta, marcado_por)
        VALUES (${key}, ${label}, ${persona})
        ON CONFLICT (zona_key) DO UPDATE SET etiqueta = EXCLUDED.etiqueta`;
    } else {
      await sql`DELETE FROM zonas_evitadas WHERE zona_key = ${key}`;
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('PUT /api/zonas-evitadas error:', err);
    return NextResponse.json({ ok: false, error: 'No se pudo guardar la zona.' }, { status: 500 });
  }
}
