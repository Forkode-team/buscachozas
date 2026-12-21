'use client';

import { useEffect, useRef } from 'react';
import { House } from 'lucide-react';
import { animateTrayEnter, animateTrayItemPop } from '@/lib/animations';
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
  const trayRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wasVisibleRef = useRef(false);
  const prevIdsRef = useRef<string[]>([]);

  useEffect(() => {
    if (items.length > 0 && !wasVisibleRef.current) {
      wasVisibleRef.current = true;
      animateTrayEnter(trayRef.current);
    } else if (items.length === 0) {
      wasVisibleRef.current = false;
    }

    const prevIds = prevIdsRef.current;
    for (const p of items) {
      if (!prevIds.includes(p.id) && itemRefs.current[p.id]) {
        animateTrayItemPop(itemRefs.current[p.id]);
      }
    }
    prevIdsRef.current = items.map((p) => p.id);
  }, [items]);

  if (!items.length) return null;

  return (
    <aside ref={trayRef} id="tray" className="row" aria-label="Selección para comparar">
      <div id="trayPics">
        {items.map((p) => {
          const thumb = photosMap[p.id]?.[0];
          return (
            <button
              key={p.id}
              ref={(el) => {
                itemRefs.current[p.id] = el;
              }}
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
