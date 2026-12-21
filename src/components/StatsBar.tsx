'use client';

import { Building2, CalendarDays, Heart, PhoneCall } from 'lucide-react';

interface StatsBarProps {
  activeCount: number;
  favoriteCount: number;
  contactedCount: number;
  visitCount: number;
  activeStat: number | null;
  onStatClick: (index: number) => void;
}

export function StatsBar({
  activeCount,
  favoriteCount,
  contactedCount,
  visitCount,
  activeStat,
  onStatClick,
}: StatsBarProps) {
  const items = [
    { label: 'Activas', value: activeCount, icon: Building2 },
    { label: 'Favoritas', value: favoriteCount, icon: Heart },
    { label: 'Contactadas', value: contactedCount, icon: PhoneCall },
    { label: 'Visitas', value: visitCount, icon: CalendarDays },
  ];

  return (
    <div className="wrap stats" id="stats">
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            className="stat"
            aria-pressed={activeStat === i}
            onClick={() => onStatClick(i)}
          >
            <span>
              <Icon size={22} aria-hidden="true" />
            </span>
            <span>
              <b>{item.value}</b>
              <small>{item.label}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
