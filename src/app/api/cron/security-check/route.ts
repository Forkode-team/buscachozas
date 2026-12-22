import { NextResponse } from 'next/server';
import { verifyCronSecret } from '@/lib/auth';
import { sendSecurityFreshnessEmail } from '@/lib/mailer';
import { checkSecurityFreshness } from '@/lib/security-freshness-check';
import {
  failedReport,
  freshnessSignature,
  latestFreshness,
  saveFreshness,
  shouldNotify,
} from '@/lib/security-freshness-store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Daily: recount the OIJ CSVs and compare with the counts behind the audited
 * verdicts. It only reads public files and appends one row to `executions`;
 * it never changes the model, the listings or the verdicts.
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
  }
  try {
    const prev = await latestFreshness().catch(() => null);
    let report;
    try {
      report = { ...(await checkSecurityFreshness()), notificado: prev?.notificado ?? null };
    } catch (err) {
      console.error('No se pudo verificar el OIJ', err);
      report = failedReport(prev, err);
    }

    let notified = false;
    if (shouldNotify(prev, report)) {
      try {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
        await sendSecurityFreshnessEmail(report, appUrl);
        report.notificado = freshnessSignature(report);
        notified = true;
      } catch (err) {
        // Not marked as notified: the next run tries again.
        console.error('No se pudo enviar el aviso de datos del OIJ', err);
      }
    }
    await saveFreshness(report);

    return NextResponse.json(
      {
        ok: report.status !== 'error',
        status: report.status,
        fechaMax: report.fechaMax,
        ultimoMesCompleto: report.ultimoMesCompleto,
        mesesNuevos: report.mesesNuevos,
        cambios: report.cambios.length,
        nacional: report.nacional.length,
        notified,
      },
      { status: report.status === 'error' ? 503 : 200 }
    );
  } catch (err) {
    console.error('GET /api/cron/security-check error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error verificando el OIJ' },
      { status: 500 }
    );
  }
}
