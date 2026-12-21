import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { tracking } from '@/db/schema';
import { propertyExists } from '@/lib/queries';
import { CALL_STATES, PEOPLE } from '@/lib/types';

export const dynamic = 'force-dynamic';

const trackingPatchSchema = z.discriminatedUnion('key', [
  z.object({
    persona: z.enum(PEOPLE),
    key: z.literal('favorito'),
    value: z.boolean(),
  }),
  z.object({
    persona: z.enum(PEOPLE),
    key: z.literal('estado_llamada'),
    value: z.enum(CALL_STATES),
  }),
  z.object({
    persona: z.enum(PEOPLE),
    key: z.literal('nota'),
    value: z.string().max(1200),
    anterior: z.string().max(1200).optional(),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const idHash = decodeURIComponent(id || '').trim();
    if (!idHash || /^[=+@-]/.test(idHash)) {
      return NextResponse.json(
        { ok: false, error: 'Identificador inválido.' },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = trackingPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Cambio inválido.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const exists = await propertyExists(idHash);
    if (!exists) {
      return NextResponse.json(
        { ok: false, error: 'Anuncio no disponible.' },
        { status: 404 }
      );
    }

    const db = getDb();
    const existingRows = await db
      .select()
      .from(tracking)
      .where(eq(tracking.idHash, idHash))
      .limit(1);
    const current = existingRows[0] || {
      idHash,
      favoritoLuis: false,
      favoritoBrenda: false,
      estadoLlamada: '',
      notaLuis: '',
      notaBrenda: '',
      updatedBy: parsed.data.persona,
      updatedAt: new Date(),
    };

    const next = {
      idHash,
      favoritoLuis: current.favoritoLuis,
      favoritoBrenda: current.favoritoBrenda,
      estadoLlamada: current.estadoLlamada,
      notaLuis: current.notaLuis,
      notaBrenda: current.notaBrenda,
      updatedBy: parsed.data.persona,
      updatedAt: new Date(),
    };

    if (parsed.data.key === 'favorito') {
      if (parsed.data.persona === 'Luis') {
        next.favoritoLuis = parsed.data.value;
      } else {
        next.favoritoBrenda = parsed.data.value;
      }
    } else if (parsed.data.key === 'estado_llamada') {
      next.estadoLlamada = parsed.data.value;
    } else if (parsed.data.key === 'nota') {
      const currentNote =
        parsed.data.persona === 'Luis' ? current.notaLuis : current.notaBrenda;
      if (
        parsed.data.anterior !== undefined &&
        currentNote !== parsed.data.anterior
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: 'Otra sesión editó la nota. Actualiza antes de guardar.',
            currentNote,
          },
          { status: 409 }
        );
      }
      if (parsed.data.persona === 'Luis') {
        next.notaLuis = parsed.data.value;
      } else {
        next.notaBrenda = parsed.data.value;
      }
    }

    const [saved] = await db
      .insert(tracking)
      .values(next)
      .onConflictDoUpdate({
        target: tracking.idHash,
        set: {
          favoritoLuis: next.favoritoLuis,
          favoritoBrenda: next.favoritoBrenda,
          estadoLlamada: next.estadoLlamada,
          notaLuis: next.notaLuis,
          notaBrenda: next.notaBrenda,
          updatedBy: next.updatedBy,
          updatedAt: next.updatedAt,
        },
      })
      .returning();

    return NextResponse.json({
      ok: true,
      tracking: {
        id_hash: saved.idHash,
        favorito_luis: saved.favoritoLuis,
        favorito_brenda: saved.favoritoBrenda,
        estado_llamada: saved.estadoLlamada,
        nota_luis: saved.notaLuis,
        nota_brenda: saved.notaBrenda,
        updated_by: saved.updatedBy,
        updated_at: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('PATCH /api/tracking error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error guardando seguimiento' },
      { status: 500 }
    );
  }
}
