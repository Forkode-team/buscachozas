'use client';

import { useEffect, useRef } from 'react';
import { Download, Moon, RefreshCw, Sun } from 'lucide-react';
import {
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
  const switchRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const themeBtnRef = useRef<HTMLButtonElement | null>(null);
  const didMeasureRef = useRef(false);
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const wasLoadingRef = useRef(loading);

  // The dot stays still and rings once when fresh data has just arrived.
  useEffect(() => {
    const finished = wasLoadingRef.current && !loading;
    wasLoadingRef.current = loading;
    const dot = dotRef.current;
    if (!finished || !dot) return;
    dot.classList.remove('is-pinged');
    void dot.offsetWidth;
    dot.classList.add('is-pinged');
    const done = () => dot.classList.remove('is-pinged');
    dot.addEventListener('animationend', done, { once: true });
    return () => dot.removeEventListener('animationend', done);
  }, [loading]);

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
      <div className="wrap">
        <div className="row">
          <div>
            <h1>
              Busca<span className="brand-accent">Chozas</span>
            </h1>
            <small id="source">
              <span ref={dotRef} className="status-dot" aria-hidden="true" />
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
            title="Actualizar propiedades"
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
      {/* Línea de circuito de ForKode en lugar de degradados (plan «menos IA», fase 2.5). */}
      <span className="circuit" aria-hidden="true" />
    </header>
  );
}
