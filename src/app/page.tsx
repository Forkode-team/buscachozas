import { AlquileresApp } from '@/components/AlquileresApp';
import { getListingsWithTracking, getPhotosMap } from '@/lib/queries';
import { freshnessNotice, type FreshnessReport } from '@/lib/security-freshness';
import { latestFreshness } from '@/lib/security-freshness-store';
import { MODEL_META } from '@/lib/security-model';
import type { RawListing } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let initialListings: RawListing[] = [];
  let initialPhotos: Record<string, string[]> = {};
  let initialError: string | null = null;
  // A failed read must not hide the warning: null means "never verified".
  const freshness: FreshnessReport | null = await latestFreshness().catch(() => null);

  try {
    [initialListings, initialPhotos] = await Promise.all([
      getListingsWithTracking(),
      getPhotosMap(),
    ]);
  } catch {
    initialError = 'No se pudieron cargar las propiedades. Probá con Actualizar.';
  }

  return (
    <AlquileresApp
      initialListings={initialListings}
      initialPhotos={initialPhotos}
      initialError={initialError}
      freshness={freshness}
      freshnessNotice={freshnessNotice(freshness, MODEL_META.version)}
    />
  );
}
