import { NextResponse } from 'next/server';
import { verifyCronSecret } from '@/lib/auth';
import { sendWeeklyReportEmail } from '@/lib/mailer';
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
    const { checked, bajas } = await revalidateActiveListings();

    let notified = false;
    if (bajas.length > 0 || force) {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;
      await sendWeeklyReportEmail(
        {
          bajas_detectadas: bajas,
          checked_count: checked,
          origen: 'Revisión Semanal Vercel Cron',
        },
        appUrl
      );
      notified = true;
    }

    return NextResponse.json({
      ok: true,
      checked,
      bajasCount: bajas.length,
      notified,
    });
  } catch (err) {
    console.error('GET /api/cron/revalidate error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error revalidando vigencia' },
      { status: 500 }
    );
  }
}
