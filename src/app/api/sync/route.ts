import { NextResponse } from 'next/server';
import { verifySyncKey } from '@/lib/auth';
import { sendWeeklyReportEmail } from '@/lib/mailer';
import { getListingsWithTracking, syncCatalog } from '@/lib/queries';
import type { SyncPayload } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as SyncPayload;
    if (!verifySyncKey(request, body.syncKey)) {
      return NextResponse.json(
        { ok: false, error: 'No autorizado: syncKey inválida.' },
        { status: 401 }
      );
    }

    const { updated, photosUpdated, outsideCoverage } = await syncCatalog(body);
    let notified = false;
    let emailInfo: { accepted: string[]; messageId: string } | undefined;

    if (body.notify) {
      const origin = new URL(request.url).origin;
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        (origin.startsWith('http://localhost') ? origin : origin);
      const rows = await getListingsWithTracking();
      const summary = body.summary || {};
      // Never reintroduce an ignored or inactive row through an incoming email summary.
      for (const key of ['nuevas_estrictas', 'nuevas_flexibles'] as const) {
        summary[key] = (summary[key] || []).flatMap(item => {
          const row = rows.find(r => item.id_hash ? r.id_hash === item.id_hash : item.url && r.url === item.url);
          if (!row || /^INACTIVO/i.test(row.estado_anuncio)) return [];
          return [{ ...item, id_hash: row.id_hash, zona_exacta: row.zona_exacta, canton: row.canton,
            url: row.url, indice_seguridad: row.indice_seguridad }];
        });
      }
      emailInfo = await sendWeeklyReportEmail(summary, appUrl);
      notified = true;
    }

    return NextResponse.json({
      ok: true,
      updated,
      photosUpdated,
      outsideCoverage,
      notified,
      accepted: emailInfo?.accepted,
      messageId: emailInfo?.messageId,
    });
  } catch (err) {
    console.error('POST /api/sync error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error en sincronización' },
      { status: 500 }
    );
  }
}
