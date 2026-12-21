import { AlquileresApp } from '@/components/AlquileresApp';
import { getListingsWithTracking, getPhotosMap } from '@/lib/queries';
import type { RawListing } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let initialListings: RawListing[] = [];
  let initialPhotos: Record<string, string[]> = {};
  let initialError: string | null = null;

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
    />
  );
}
