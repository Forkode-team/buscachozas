import type { DimKey } from './security-model';

/**
 * Result of the daily check that compares the audited model with the OIJ
 * files that are online today. Pure types and helpers: safe for the browser.
 * The download and recount live in `security-freshness-check.ts` (server only).
 */

export type FreshnessStatus = 'al_dia' | 'datos_nuevos' | 'revisado' | 'error';

export interface CountChange {
  key: string; // canton|distrito, same keys as security-model.json
  distrito: string;
  dim: DimKey;
  antes: number;
  ahora: number;
}

export interface FreshnessReport {
  version: 1;
  checkedAt: string; // ISO timestamp
  modelVersion: string;
  windowTo: string; // YYYY-MM, last month used by the model
  status: FreshnessStatus;
  fechaMax: string | null; // latest record date published by the OIJ
  ultimoMesCompleto: string | null; // YYYY-MM
  mesesNuevos: number;
  cambios: CountChange[]; // district counts inside the model window that changed
  nacional: { dim: DimKey; antes: number; ahora: number }[];
  archivos: { year: number; sha256: string; bytes: number; lastModified: string | null; cambiado: boolean }[];
  error?: string;
  /** Last check without error, kept when the current one fails. */
  ultimoOk?: string | null;
  /** Signature of the last notice emailed, carried from row to row. */
  notificado?: string | null;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export function formatYearMonth(ym: string | null): string {
  const m = String(ym ?? '').match(/^(\d{4})-(\d{2})/);
  return m ? `${MONTHS[Number(m[2]) - 1]}-${m[1]}` : '—';
}

/** Days since the last successful check, or Infinity when there is none. */
export function daysSinceOk(r: FreshnessReport | null, now = new Date()): number {
  const ok = r ? (r.status === 'error' ? r.ultimoOk : r.checkedAt) : null;
  if (!ok) return Infinity;
  return (now.getTime() - new Date(ok).getTime()) / 86_400_000;
}

/** Changes that affect any of the given districts. */
export function changesFor(
  r: FreshnessReport | null,
  keys: string[],
  modelVersion: string
): CountChange[] {
  if (!r || r.modelVersion !== modelVersion) return [];
  const set = new Set(keys);
  return r.cambios.filter((c) => set.has(c.key));
}

/**
 * One sentence for the banner, or null when the verdicts are backed by the
 * data online today. Never reassures: a missing or stale check is reported.
 */
export function freshnessNotice(r: FreshnessReport | null, modelVersion: string, now = new Date()): string | null {
  if (!r) return 'Todavía no hay una verificación automática de los datos del OIJ.';
  // Findings about an older model do not apply after it was regenerated; the
  // next run re-checks the new one. Staleness and failures always apply.
  const current = r.modelVersion === modelVersion;
  const stale = daysSinceOk(r, now);
  const parts: string[] = [];
  if (!current) parts.push('La nueva versión está pendiente de verificación contra el OIJ.');
  if (current && (r.cambios.length || r.nacional.length)) {
    const districts = new Set(r.cambios.map((c) => c.distrito)).size;
    parts.push(
      `El OIJ revisó datos que usa el modelo${districts ? ` (${districts} ${districts === 1 ? 'distrito' : 'distritos'} del catálogo con conteos distintos)` : ' (totales nacionales distintos)'}: los veredictos están pendientes de recalcular.`
    );
  }
  if (current && r.mesesNuevos > 0) {
    parts.push(
      `El OIJ ya publicó datos hasta ${formatYearMonth(r.ultimoMesCompleto)}; los veredictos usan hasta ${formatYearMonth(r.windowTo)}.`
    );
  }
  if (r.status === 'error' || stale > 3) {
    parts.push(
      Number.isFinite(stale)
        ? `No se pudo verificar contra el OIJ desde hace ${Math.floor(stale)} días.`
        : 'No se pudo verificar contra el OIJ.'
    );
  }
  return parts.length ? parts.join(' ') : null;
}
