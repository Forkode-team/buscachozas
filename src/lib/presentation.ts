import { formatMoney, getSecurityLevel } from './parser';
import { formatShortDate } from './security-alerts';
import { CALL_STATES, type ParsedListing } from './types';

export const LOW_INCIDENCE_LABEL =
  'Menor incidencia total entre 55 distritos (no mide violencia letal)';

/** Shown when a district is not on the alert list. It is not a clean bill. */
export const NO_HOMICIDE_ALERT = 'No está en la lista de alerta (no implica seguridad)';

export const CONTACT_LABELS = CALL_STATES.map((state) =>
  state === 'Llamado' ? 'Contactado' : state
);

export function formatScore(score: number) {
  return score ? score.toLocaleString('es-CR', { minimumFractionDigits: 1 }) + '/10' : 'Sin evaluar';
}

export function formatSecurity(value: string) {
  // Never show "safe" or an unqualified "lower incidence": the index counts a
  // homicide like a vehicle break-in, so a high score can hide lethal violence.
  return value
    .replace(/^(\d+)\.(\d+)(?=\/10)/, '$1,$2')
    .replace(/\bSegura\b(?: \((Riesgo Bajo)\))?/i, 'Riesgo Bajo')
    .replace(/Incidencia menor/i, LOW_INCIDENCE_LABEL);
}

/**
 * The stored detail says "Corte verificado el <date>", which reads as fresh data
 * even when the OIJ year has not changed. Show the period the data covers.
 */
export function formatSecurityDetail(detail: string) {
  const year = detail.match(/^OIJ (\d{4}) ·/m)?.[1];
  return detail.replace(/^Corte verificado el (\d{4}-\d{2}-\d{2})\s*$/m, (_, checked: string) =>
    year
      ? `Datos OIJ hasta 31-dic-${year} · revisado ${formatShortDate(checked)}`
      : `Revisado ${formatShortDate(checked)}`
  );
}

/**
 * Ids of the compared listings with the highest district incidence (lowest
 * index). The comparison marks the worst cell, never the best one. Nothing is
 * marked when fewer than two listings have a score or when all scores tie.
 */
export function worstSecurityIds(
  items: Array<Pick<ParsedListing, 'id' | 'secScore' | 'secStr'>>
): Set<string> {
  const scored = items.filter(
    (p) => p.secScore > 0 && getSecurityLevel(p.secScore, p.secStr) !== 'none'
  );
  if (scored.length < 2) return new Set();
  const min = Math.min(...scored.map((p) => p.secScore));
  if (scored.every((p) => p.secScore === min)) return new Set();
  return new Set(scored.filter((p) => p.secScore === min).map((p) => p.id));
}

export function fitReason(value: string) {
  return value.match(/^\d+%\s*\((.+)\)$/)?.[1] || '';
}

export function formatEntryCost(rent: number, deposit: string) {
  // Only add unambiguous amounts in CRC. Never guess a currency or exchange rate.
  const amount = deposit?.trim().match(
    /^(?:₡|CRC)?\s*(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:\s*CRC)?(?:\s*\(depósito completo\))?$/i
  );
  if (!amount || !Number.isFinite(rent) || rent <= 0) return 'Por confirmar';
  const value = Number(amount[1].replace(/\D/g, ''));
  return Number.isSafeInteger(value) ? formatMoney(rent + value) : 'Por confirmar';
}
