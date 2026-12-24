'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { House } from 'lucide-react';
import { animateTrayEnter, animateTrayItemPop, createFlip } from '@/lib/animations';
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
  const [tucked, setTucked] = useState(false);
  const hasItems = items.length > 0;
  const picsRef = useRef<HTMLDivElement | null>(null);
  // Removing a house closes the gap with a glide instead of a jump.
  const picsFlip = useMemo(
    () =>
      createFlip(() => picsRef.current, 'button[data-flip-key]', 'data-flip-key', {
        maxItems: 8,
        ghostHost: () => trayRef.current,
      }),
    []
  );
  useLayoutEffect(() => {
    picsFlip.play({ duration: 220, exitDuration: 140 });
  }, [items, picsFlip]);
  useEffect(() => () => picsFlip.cancel(), [picsFlip]);

  // En celular, la barra se esconde mientras bajás la lista para no tapar
  // Llamar ni WhatsApp, y vuelve al subir o al detenerte.
  useEffect(() => {
    if (!hasItems || typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 719px)');
    let lastY = window.scrollY;
    let idle: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (!mq.matches) return;
      const y = window.scrollY;
      if (y > lastY + 6) setTucked(true);
      else if (y < lastY - 6) setTucked(false);
      lastY = y;
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => setTucked(false), 700);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (idle) clearTimeout(idle);
      setTucked(false);
    };
  }, [hasItems]);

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
    <aside
      ref={trayRef}
      id="tray"
      className={tucked ? 'row is-tucked' : 'row'}
      aria-label="Selección para comparar"
    >
      <div id="trayPics" ref={picsRef}>
        {items.map((p) => {
          const thumb = photosMap[p.id]?.[0];
          return (
            <button
              key={p.id}
              data-flip-key={p.id}
              ref={(el) => {
                itemRefs.current[p.id] = el;
              }}
              type="button"
              aria-label={`Quitar ${p.raw.zona_exacta || p.zone}`}
              onClick={() => {
                picsFlip.record();
                onRemove(p.id);
              }}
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
