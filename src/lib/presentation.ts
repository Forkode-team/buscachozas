import { formatMoney, parsePrice } from './parser';
import { securitySeverity } from './security-model';
import { CALL_STATES, type ParsedListing } from './types';

export const CONTACT_LABELS = CALL_STATES.map((state) =>
  state === 'Llamado' ? 'Contactado' : state
);

export function formatScore(score: number) {
  return score ? score.toLocaleString('es-CR', { minimumFractionDigits: 1 }) + '/10' : 'Sin evaluar';
}

/** «Encaja 7,8 de 10»: the same score, said the way a person would. */
export function formatFit(score: number) {
  return score
    ? `Encaja ${score.toLocaleString('es-CR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} de 10`
    : 'Sin evaluar';
}

const dayFmt = (timeZone: string) =>
  new Intl.DateTimeFormat('es-CR', { timeZone, dateStyle: 'medium' });

/**
 * «7 dic 2026». Date-only values (2026-12-07) are calendar days, so they are
 * formatted in UTC to avoid moving them a day back in Costa Rica.
 */
export function formatDay(value: string | null | undefined): string {
  const text = (value || '').trim();
  if (!text) return '';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const date = new Date(dateOnly ? `${text}T00:00:00Z` : text);
  if (Number.isNaN(date.getTime())) return text;
  return dayFmt(dateOnly ? 'UTC' : 'America/Costa_Rica').format(date);
}

/** Writes colón amounts inside free text the same way as the rest of the app. */
export function normalizeMoneyText(text: string): string {
  return text.replace(/₡\s?(\d{1,3}(?:[,.]\d{3})+)(?![\d,.]\d)/g, (_, n) => formatMoney(parsePrice(n)));
}

/** Database-style keys such as EXCEPCION_SUPERIOR: are never shown. */
const RAW_KEY = /\b[A-ZÁÉÍÓÚÑ]{2,}(?:_[A-ZÁÉÍÓÚÑ]+)+:\s*/g;

/** The catalog's generic contact label, in a person's words. */
/**
 * "Cumple 4 de 5" from the catalog's fit percentage. The search checks five
 * requirements, so the percentage moves in steps of 20. Any other value is
 * shown as a percentage rather than guessed into a count.
 */
export function fitCount(pctFit: string | null | undefined, tier?: string) {
  const pct = Number((pctFit || '').match(/^(\d+)\s*%/)?.[1]);
  if (!Number.isFinite(pct)) return tier === 'ESTRICTA' ? 'Cumple todo' : '';
  if (pct % 20 === 0 && pct <= 100) return `Cumple ${pct / 20} de 5`;
  return `Cumple el ${pct} %`;
}

/** One plain line for the services a rent includes, without an icon to decode. */
export function servicesLine(raw: string | null | undefined) {
  const text = (raw || '').trim();
  if (!text) return 'Servicios sin confirmar';
  if (/^no\s+incluye/i.test(text)) return 'No incluye servicios';
  if (/^incluye\b/i.test(text)) return text;
  return `Incluye ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/** Text shown in place of a phone number when the listing has none. */
export function phoneFallback(raw: string | null | undefined) {
  const text = (raw || '').trim();
  if (!text || /portal|bot[oó]n|sin tel/i.test(text)) return 'Sin teléfono en el anuncio';
  return text;
}

export function contactName(name: string | null | undefined) {
  const text = (name || '').trim();
  if (!text || /^propietario\s*\/\s*anunciante$/i.test(text)) return 'Contacto';
  return text;
}

const NOTE_WORDS: Array<[RegExp, string]> = [
  [/precio en margen flexible\s*\(([^)]+)\)/gi, 'precio un poco arriba del tope ($1)'],
  [/margen flexible/gi, 'un poco arriba del tope'],
  [/zona conexa\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñ]*(?:\s+(?:de\s+)?[A-ZÁÉÍÓÚÑ][\wáéíóúñ]*)*)/g, 'queda en $1, fuera de sus zonas'],
  [/zona conexa/gi, 'fuera de sus zonas'],
];

/** Replaces the catalog's internal words in a free-text note with plain ones. */
export function plainNote(text: string | null | undefined) {
  let out = (text || '').trim();
  for (const [re, rep] of NOTE_WORDS) out = out.replace(re, rep);
  return out;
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
  [/^Contacto en portal$/i, () => 'Sin teléfono directo'],
  [
    /^Precio\s*\+\s*(\d+)\s*%\s*\((.+)\)$/i,
    (m) => `${formatMoney(parsePrice(m[2]))}, un ${m[1]} % arriba del tope`,
  ],
  [/^Zona conexa\s*\((.+)\)$/i, () => 'Fuera de sus zonas'],
  [/^Zona conexa$/i, () => 'Fuera de sus zonas'],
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
  /** What makes up for the cons (EXCEPCION_SUPERIOR in the catalog). */
  compensa: string;
  evidencia: string;
  otro: string;
};

/** Separa el texto «PROS: … CONTRAS: … | EVIDENCIA: …» en partes legibles. */
export function splitProsCons(text: string | null | undefined): ProsCons {
  const raw = (text || '').trim();
  const empty = { pros: '', contras: '', compensa: '', evidencia: '', otro: '' };
  if (!raw) return empty;
  const unquote = (t?: string) => (t || '').trim().replace(/^["“]|["”]$/g, '').trim();
  const clean = (t?: string) => normalizeMoneyText(unquote(t).replace(RAW_KEY, '').trim());
  const m = raw.match(
    /^\s*PROS:\s*([\s\S]*?)\s*\|?\s*CONTRAS:\s*([\s\S]*?)\s*(?:\|\s*EVIDENCIA:\s*([\s\S]*))?$/i
  );
  if (!m) return { ...empty, otro: clean(raw) };
  const [contras, ...extra] = m[2].split(/\s*\|\s*EXCEPCION_SUPERIOR:\s*/i);
  return {
    pros: clean(m[1]),
    contras: clean(contras),
    compensa: clean(extra.join(' ')),
    // The ad's own words stay as quoted.
    evidencia: unquote(m[3]),
    otro: '',
  };
}
