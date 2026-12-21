'use client';

import { House } from 'lucide-react';
import type { ParsedListing } from '@/lib/types';

interface ComparisonTrayProps {
  items: ParsedListing[];
  photosMap: Record<string, string[]>;
  onRemove: (id: string) => void;
  onCompare: () => void;
  onClear: () => void;
}

export function ComparisonTray({
  items,
  photosMap,
  onRemove,
  onCompare,
  onClear,
}: ComparisonTrayProps) {
  if (!items.length) return null;

  return (
    <aside id="tray" className="row" aria-label="Selección para comparar">
      <div id="trayPics">
        {items.map((p) => {
          const thumb = photosMap[p.id]?.[0];
          return (
            <button
              key={p.id}
              type="button"
              aria-label={`Quitar ${p.raw.zona_exacta || p.zone}`}
              onClick={() => onRemove(p.id)}
            >
              {thumb ? (
                <img src={thumb} alt="" referrerPolicy="no-referrer" />
              ) : (
                <House size={18} aria-hidden="true" />
              )}
              <span>×</span>
            </button>
          );
        })}
      </div>
      <b id="trayCount">{items.length} de 4</b>
      <button
        id="compareNow"
        type="button"
        disabled={items.length < 2}
        onClick={onCompare}
      >
        Comparar
      </button>
      <button
        id="clearCompare"
        type="button"
        aria-label="Vaciar comparación"
        onClick={onClear}
      >
        Limpiar
      </button>
    </aside>
  );
}
