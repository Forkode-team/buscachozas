import { NextResponse } from 'next/server';
import { verifySyncKey } from '@/lib/auth';
import { sendWeeklyReportEmail } from '@/lib/mailer';
import { syncCatalog } from '@/lib/queries';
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

    const { updated, photosUpdated } = await syncCatalog(body);
    let notified = false;
    let emailInfo: { accepted: string[]; messageId: string } | undefined;

    if (body.notify) {
      const origin = new URL(request.url).origin;
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL ||
        (origin.startsWith('http://localhost') ? origin : origin);
      emailInfo = await sendWeeklyReportEmail(body.summary || {}, appUrl);
      notified = true;
    }

    return NextResponse.json({
      ok: true,
      updated,
      photosUpdated,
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
