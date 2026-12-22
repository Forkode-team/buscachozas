import { NextResponse } from 'next/server';
import { freshnessNotice } from '@/lib/security-freshness';
import { latestFreshness } from '@/lib/security-freshness-store';
import { MODEL_META } from '@/lib/security-model';

export const dynamic = 'force-dynamic';

/** Last automatic check of the security data against the OIJ (public data only). */
export async function GET() {
  try {
    const report = await latestFreshness();
    return NextResponse.json({
      model: { version: MODEL_META.version, window: MODEL_META.window, expires: MODEL_META.expires },
      notice: freshnessNotice(report, MODEL_META.version),
      report,
    });
  } catch (err) {
    console.error('GET /api/security/freshness error:', err);
    return NextResponse.json({ ok: false, error: 'No se pudo leer la verificación.' }, { status: 500 });
  }
}
