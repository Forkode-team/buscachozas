import { NextResponse } from 'next/server';
import { verifyCronSecret } from '@/lib/auth';
import { sendWeeklyReportEmail } from '@/lib/mailer';
import { syncSecurityColumns } from '@/lib/security-store';
import { revalidateActiveListings } from '@/lib/revalidator';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    if (!verifyCronSecret(request)) {
      return NextResponse.json(
        { ok: false, error: 'No autorizado.' },
        { status: 401 }
      );
    }

    const url = new URL(request.url);
    const force = url.searchParams.get('force') === '1';
    const [security, { checked, bajas, pendingCount, remaining }] = await Promise.all([
      syncSecurityColumns(true).catch((err) => {
        console.error('Error al actualizar las columnas de seguridad', err);
        return null;
      }),
      revalidateActiveListings(),
    ]);

    let notified = false;
    if (bajas.length > 0 || force) {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;
      await sendWeeklyReportEmail(
        {
          bajas_detectadas: bajas,
          checked_count: checked,
          origen: 'Revisión diaria Vercel Cron',
        },
        appUrl
      );
      notified = true;
    }

    return NextResponse.json({
      ok: Boolean(security),
      security,
      checked,
      pendingCount, remaining,
      bajasCount: bajas.length,
      notified,
    }, { status: security ? 200 : 503 });
  } catch (err) {
    console.error('GET /api/cron/revalidate error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error revalidando vigencia' },
      { status: 500 }
    );
  }
}
