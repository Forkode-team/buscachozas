import { readAvoidedZones } from '@/lib/avoided-store';
import { AlquileresApp } from '@/components/AlquileresApp';
import { getListingsWithTracking, getPhotosMap } from '@/lib/queries';
import { freshnessNotice, type FreshnessReport } from '@/lib/security-freshness';
import { latestFreshness } from '@/lib/security-freshness-store';
import { MODEL_META } from '@/lib/security-model';
import type { RawListing } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let initialAvoided: Awaited<ReturnType<typeof readAvoidedZones>> = [];
  let initialListings: RawListing[] = [];
  let initialPhotos: Record<string, string[]> = {};
  let initialError: string | null = null;
  // A failed read must not hide the warning: null means "never verified".
  const freshness: FreshnessReport | null = await latestFreshness().catch(() => null);

  try {
    [initialListings, initialPhotos, initialAvoided] = await Promise.all([
      getListingsWithTracking(),
      getPhotosMap(),
      readAvoidedZones(),
    ]);
  } catch {
    initialError = 'No se pudieron cargar las propiedades. Probá con Actualizar.';
  }

  return (
    <AlquileresApp
      initialReadAt={new Date().toISOString()}
      initialAvoided={initialAvoided}
      initialListings={initialListings}
      initialPhotos={initialPhotos}
      initialError={initialError}
      freshness={freshness}
      freshnessNotice={freshnessNotice(freshness, MODEL_META.version)}
    />
  );
}
