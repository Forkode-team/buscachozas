'use client';

import { useEffect, useRef } from 'react';
import { Building2, CalendarDays, Heart, PhoneCall } from 'lucide-react';
import { animateNumberValue, animateStatsEntrance } from '@/lib/animations';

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
  const numRefs = useRef<Array<HTMLElement | null>>([]);
  const prevValuesRef = useRef<number[]>([
    activeCount,
    favoriteCount,
    contactedCount,
    visitCount,
  ]);

  useEffect(() => {
    return animateStatsEntrance(containerRef.current);
  }, []);

  useEffect(() => {
    const nextValues = [activeCount, favoriteCount, contactedCount, visitCount];
    const anims = nextValues.map((val, i) => {
      const prev = prevValuesRef.current[i] ?? val;
      return animateNumberValue(numRefs.current[i], prev, val);
    });
    prevValuesRef.current = nextValues;
    return () => {
      for (const a of anims) a?.cancel();
    };
  }, [activeCount, favoriteCount, contactedCount, visitCount]);

  const items = [
    { label: 'Activas', value: activeCount, icon: Building2 },
    { label: 'Favoritas', value: favoriteCount, icon: Heart },
    { label: 'Contactadas', value: contactedCount, icon: PhoneCall },
    { label: 'Visitas agendadas', shortLabel: 'Visitas', value: visitCount, icon: CalendarDays },
  ];

  return (
    <div ref={containerRef} className="wrap stats" id="stats">
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            className="stat"
            aria-pressed={activeStats[i]}
            onClick={() => onStatClick(i)}
          >
            <span>
              <Icon size={21} aria-hidden="true" />
            </span>
            <span>
              <b
                ref={(el) => {
                  numRefs.current[i] = el;
                }}
              >
                {item.value}
              </b>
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
