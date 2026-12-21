'use client';

import { Download, House, RefreshCw } from 'lucide-react';
import { PEOPLE, type Person } from '@/lib/types';

interface HeaderBarProps {
  statusText: string;
  person: Person;
  loading: boolean;
  hasListings: boolean;
  onPersonChange: (person: Person) => void;
  onRefresh: () => void;
}

export function HeaderBar({
  statusText,
  person,
  loading,
  hasListings,
  onPersonChange,
  onRefresh,
}: HeaderBarProps) {
  return (
    <header>
      <svg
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
          <span className="logo">
            <House size={38} aria-hidden="true" />
          </span>
          <div>
            <h1>Alquileres</h1>
            <small id="source">{statusText}</small>
          </div>
        </div>
        <div className="row">
          <select
            id="person"
            title="Perfil sin clave"
            aria-label="Perfil activo"
            value={person}
            onChange={(e) => onPersonChange(e.target.value as Person)}
          >
            {PEOPLE.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button
            id="reload"
            type="button"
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
