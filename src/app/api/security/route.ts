import { profiles } from '@/lib/security';
import { latestSnapshot } from '@/lib/security-store';

export const dynamic = 'force-dynamic';

// Public district aggregates only. No listings, tracking, or unpublished records.
export async function GET() {
  const snapshot = await latestSnapshot();
  return Response.json({ ...profiles(snapshot), digest: snapshot.digest }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
