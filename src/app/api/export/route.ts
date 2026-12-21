import { NextResponse } from 'next/server';
import Papa from 'papaparse';
import { escapeCsvFormula, getCostaRicaClock } from '@/lib/parser';
import { getListingsWithTracking } from '@/lib/queries';
import { FULL_EXPORT_COLUMNS } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const listings = await getListingsWithTracking();
    const data = listings.map((item) =>
      FULL_EXPORT_COLUMNS.map((col) => escapeCsvFormula(item[col] ?? ''))
    );
    const csv = Papa.unparse([[...FULL_EXPORT_COLUMNS], ...data]);
    const c = getCostaRicaClock();
    const filename = `alquileres_actualizado_${c.year}-${c.month}-${c.day}_${c.hour}${c.minute}.csv`;

    return new NextResponse(`\uFEFF${csv}`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('GET /api/export error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error exportando CSV' },
      { status: 500 }
    );
  }
}
