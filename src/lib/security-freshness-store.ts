import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { executions } from '@/db/schema';
import type { FreshnessReport } from './security-freshness';

// One row per daily check in the existing `executions` table (no schema change).
export const FRESHNESS_SOURCE = 'security:freshness:v1';

export async function latestFreshness(): Promise<FreshnessReport | null> {
  const [last] = await getDb()
    .select({ detail: executions.detail })
    .from(executions)
    .where(eq(executions.source, FRESHNESS_SOURCE))
    .orderBy(desc(executions.id))
    .limit(1);
  if (!last) return null;
  try {
    return JSON.parse(last.detail) as FreshnessReport;
  } catch {
    return null;
  }
}

export async function saveFreshness(report: FreshnessReport): Promise<void> {
  await getDb()
    .insert(executions)
    .values({ source: FRESHNESS_SOURCE, detail: JSON.stringify(report) });
}

/** What makes a notice "new": months available and the exact changed counts. */
export function freshnessSignature(r: FreshnessReport): string {
  return [
    r.modelVersion,
    r.ultimoMesCompleto,
    r.cambios.map((c) => `${c.key}:${c.dim}:${c.ahora}`).join(','),
    r.nacional.map((c) => `${c.dim}:${c.ahora}`).join(','),
  ].join('|');
}

/**
 * Email only when there is something new to act on (new months or a revision)
 * that was not emailed before. Failures are shown in the app, not emailed, so a
 * day with the OIJ server down does not create noise.
 */
export function shouldNotify(prev: FreshnessReport | null, next: FreshnessReport): boolean {
  if (next.status !== 'datos_nuevos' && next.status !== 'revisado') return false;
  return freshnessSignature(next) !== (prev?.notificado ?? null);
}

/** A failed check keeps the last known findings so the app does not lose them. */
export function failedReport(prev: FreshnessReport | null, error: unknown, now = new Date()): FreshnessReport {
  const message = error instanceof Error ? error.message : String(error);
  const base: FreshnessReport = prev ?? {
    version: 1,
    checkedAt: now.toISOString(),
    modelVersion: '',
    windowTo: '',
    status: 'error',
    fechaMax: null,
    ultimoMesCompleto: null,
    mesesNuevos: 0,
    cambios: [],
    nacional: [],
    archivos: [],
  };
  return {
    ...base,
    status: 'error',
    checkedAt: now.toISOString(),
    error: message.slice(0, 300),
    ultimoOk: prev ? (prev.status === 'error' ? prev.ultimoOk ?? null : prev.checkedAt) : null,
    notificado: prev?.notificado ?? null,
  };
}
