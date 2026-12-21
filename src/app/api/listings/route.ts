import { NextResponse } from 'next/server';
import { getListingsWithTracking, listingsToMatrix } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const listings = await getListingsWithTracking();
    const { searchParams } = new URL(request.url);
    if (searchParams.get('format') === 'json') {
      return NextResponse.json(listingsToMatrix(listings), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return NextResponse.json(
      { ok: true, listings, updatedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/listings error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error leyendo propiedades' },
      { status: 500 }
    );
  }
}
