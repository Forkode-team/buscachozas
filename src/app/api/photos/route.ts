import { NextResponse } from 'next/server';
import { getPhotosMap } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const photos = await getPhotosMap();
    return NextResponse.json(
      { ok: true, photos },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('GET /api/photos error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error leyendo fotografías' },
      { status: 500 }
    );
  }
}
