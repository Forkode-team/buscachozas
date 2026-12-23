import { MapPinned } from 'lucide-react';
import { mapsLink } from '@/lib/maps';
import type { ParsedListing } from '@/lib/types';

export function MapLinks({ listing: p }: { listing: ParsedListing }) {
  const notes = mapsLink(p.notaLuis) || mapsLink(p.notaBrenda);
  const ad = mapsLink(p.raw.notas_pros_contras) || mapsLink(p.raw.maps_url);
  if (!ad && !notes) return null;
  return (
    <div className="map-links">
      {notes && <a href={notes} target="_blank" rel="noopener noreferrer">
        <MapPinned size={16} aria-hidden="true" />Google Maps · Notas
      </a>}
      {ad && ad !== notes && <a href={ad} target="_blank" rel="noopener noreferrer">
        <MapPinned size={16} aria-hidden="true" />Google Maps · Ubicación aproximada
      </a>}
    </div>
  );
}
