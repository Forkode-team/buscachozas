'use client';

import { useEffect, useRef } from 'react';
import { Download, House, Moon, RefreshCw, Sun } from 'lucide-react';
import {
  animateSkyline,
  animateSlidingIndicator,
  animateThemeIcon,
} from '@/lib/animations';
import { PEOPLE, type Person } from '@/lib/types';

interface HeaderBarProps {
  statusText: string;
  person: Person;
  theme: 'light' | 'dark';
  loading: boolean;
  hasListings: boolean;
  onPersonChange: (person: Person) => void;
  onToggleTheme: () => void;
  onRefresh: () => void;
}

export function HeaderBar({
  statusText,
  person,
  theme,
  loading,
  hasListings,
  onPersonChange,
  onToggleTheme,
  onRefresh,
}: HeaderBarProps) {
  const skyRef = useRef<SVGSVGElement | null>(null);
  const switchRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const themeBtnRef = useRef<HTMLButtonElement | null>(null);
  const didMeasureRef = useRef(false);

  useEffect(() => {
    return animateSkyline(skyRef.current);
  }, []);

  useEffect(() => {
    const instant = !didMeasureRef.current;
    didMeasureRef.current = true;
    animateSlidingIndicator(
      switchRef.current,
      indicatorRef.current,
      'button[aria-pressed="true"]',
      instant
    );
    const onResize = () => {
      animateSlidingIndicator(
        switchRef.current,
        indicatorRef.current,
        'button[aria-pressed="true"]',
        true
      );
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [person]);

  return (
    <header>
      <svg
        ref={skyRef}
        className="sky"
        viewBox="0 0 400 106"
        aria-hidden="true"
        strokeWidth="1"
      >
        <path d="M0 96L38 62L74 96M12 86V106M63 106V88L101 55L132 82V106M78 106V81H92V106M119 70V24H175V106M130 24V14H164V24M136 41H158M136 54H158M136 67H158M136 80H158M175 72L214 39L258 76M185 64V106M244 64V106M207 106V77H222V106M261 106V14H306V106M275 30V91M290 30V91M306 74L337 47L397 97M317 66V106M351 106V79H366V106" />
        <circle cx="210" cy="20" r="13" />
      </svg>
      <div className="wrap">
        <div className="row">
          <span className="logo" aria-hidden="true">
            <House size={24} />
          </span>
          <div>
            <h1>
              Busca<span className="brand-accent">Chozas</span>
            </h1>
            <small id="source">
              <span className="status-dot" aria-hidden="true" />
              {statusText}
            </small>
          </div>
        </div>
        <div className="row">
          <div
            ref={switchRef}
            className="person-switch has-indicator"
            role="group"
            aria-label="Perfil activo"
          >
            <span
              ref={indicatorRef}
              className="pill-indicator"
              aria-hidden="true"
            />
            {PEOPLE.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={person === p}
                title={`Usar perfil de ${p}`}
                onClick={() => onPersonChange(p)}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            ref={themeBtnRef}
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
            onClick={() => {
              animateThemeIcon(themeBtnRef.current);
              onToggleTheme();
            }}
          >
            {theme === 'dark' ? (
              <Sun size={18} aria-hidden="true" />
            ) : (
              <Moon size={18} aria-hidden="true" />
            )}
          </button>
          <button
            id="reload"
            type="button"
            className={`icon-mobile${loading ? ' is-loading' : ''}`}
            aria-label="Actualizar"
            title="Actualizar desde Neon Postgres"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw size={18} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
          <a
            className="btn primary"
            id="export"
            href={hasListings ? '/api/export' : undefined}
            aria-disabled={!hasListings}
            aria-label="Exportar CSV actualizado"
            title="Exportar CSV actualizado"
          >
            <Download size={18} aria-hidden="true" />
            <span>Exportar CSV</span>
          </a>
        </div>
      </div>
    </header>
  );
}
