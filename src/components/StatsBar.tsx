'use client';

import { useEffect, useRef } from 'react';
import { animateStatsEntrance } from '@/lib/animations';

interface StatsBarProps {
  activeCount: number;
  favoriteCount: number;
  contactedCount: number;
  visitCount: number;
  activeStats: boolean[];
  onStatClick: (index: number) => void;
}

export function StatsBar({
  activeCount,
  favoriteCount,
  contactedCount,
  visitCount,
  activeStats,
  onStatClick,
}: StatsBarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    return animateStatsEntrance(containerRef.current);
  }, []);

  // Sin conteo animado: las cifras cambian al instante (plan «menos IA», fase 2.2).
  const items = [
    { label: 'activas', value: activeCount },
    { label: 'favoritas', value: favoriteCount },
    { label: 'contactadas', value: contactedCount },
    { label: 'visitas agendadas', shortLabel: 'visitas', value: visitCount },
  ];

  return (
    <div ref={containerRef} className="wrap stats" id="stats">
      {items.map((item, i) => {
        return (
          <button
            key={item.label}
            type="button"
            className="stat"
            aria-pressed={activeStats[i]}
            onClick={() => onStatClick(i)}
          >
            <span>
              <b>{item.value}</b>
              <small>
                {item.shortLabel ? (
                  <>
                    <em className="stat-long">{item.label}</em>
                    <em className="stat-short">{item.shortLabel}</em>
                  </>
                ) : item.label}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
