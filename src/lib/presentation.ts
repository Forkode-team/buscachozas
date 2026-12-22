import { formatMoney } from './parser';
import { securitySeverity } from './security-model';
import { CALL_STATES, type ParsedListing } from './types';

export const CONTACT_LABELS = CALL_STATES.map((state) =>
  state === 'Llamado' ? 'Contactado' : state
);

export function formatScore(score: number) {
  return score ? score.toLocaleString('es-CR', { minimumFractionDigits: 1 }) + '/10' : 'Sin evaluar';
}

/**
 * Ids of the compared listings with the most severe security verdict. The
 * comparison marks the worst cell, never the best one. Nothing is marked when
 * fewer than two listings are compared or when all verdicts tie.
 */
export function worstSecurityIds(
  items: Array<Pick<ParsedListing, 'id' | 'security'>>
): Set<string> {
  if (items.length < 2) return new Set();
  const sev = items.map((p) => securitySeverity(p.security));
  const max = Math.max(...sev);
  if (sev.every((s) => s === max)) return new Set();
  return new Set(items.filter((_, i) => sev[i] === max).map((p) => p.id));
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
