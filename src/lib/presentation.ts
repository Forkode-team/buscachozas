import { formatMoney } from './parser';
import { CALL_STATES } from './types';

export const CONTACT_LABELS = CALL_STATES.map((state) =>
  state === 'Llamado' ? 'Contactado' : state
);

export function formatScore(score: number) {
  return score ? score.toLocaleString('es-CR', { minimumFractionDigits: 1 }) + '/10' : 'Sin evaluar';
}

export function formatSecurity(value: string) {
  return value
    .replace(/^(\d+)\.(\d+)(?=\/10)/, '$1,$2')
    .replace(/Segura \((Riesgo Bajo)\)/i, '$1');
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
