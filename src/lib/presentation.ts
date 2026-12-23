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

export function sentenceCase(value: string) {
  const text = (value || '').trim();
  if (!text || text !== text.toUpperCase()) return text;
  return text.charAt(0) + text.slice(1).toLowerCase();
}

const REASON_LABELS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^Fecha\s*>\s*45d o sin fecha visible$/i, () => 'Publicado hace más de 45 días o sin fecha'],
  [/^Zona conexa\s*\((.+)\)$/i, (m) => `Zona vecina: ${m[1]}`],
  [/^Zona conexa$/i, () => 'Zona vecina'],
];

/** Plain-language version of one reason written by the catalog's classifier. */
export function humanizeReason(part: string) {
  const text = part.trim();
  for (const [re, label] of REASON_LABELS) {
    const m = text.match(re);
    if (m) return label(m);
  }
  return text;
}

export function fitReason(value: string) {
  const raw = value.match(/^\d+%\s*\((.+)\)$/)?.[1] || '';
  if (!raw) return '';
  // Split on commas that are outside parentheses so inner details stay together.
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of raw) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map(humanizeReason).filter(Boolean).join(' · ');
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

export type ProsCons = {
  pros: string;
  contras: string;
  evidencia: string;
  otro: string;
};

/** Separa el texto «PROS: … CONTRAS: … | EVIDENCIA: …» en partes legibles. */
export function splitProsCons(text: string | null | undefined): ProsCons {
  const raw = (text || '').trim();
  const empty = { pros: '', contras: '', evidencia: '', otro: '' };
  if (!raw) return empty;
  const m = raw.match(
    /^\s*PROS:\s*([\s\S]*?)\s*\|?\s*CONTRAS:\s*([\s\S]*?)\s*(?:\|\s*EVIDENCIA:\s*([\s\S]*))?$/i
  );
  if (!m) return { ...empty, otro: raw };
  const clean = (t?: string) => (t || '').trim().replace(/^["“]|["”]$/g, '').trim();
  return { pros: clean(m[1]), contras: clean(m[2]), evidencia: clean(m[3]), otro: '' };
}
