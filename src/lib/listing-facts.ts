import { z } from 'zod';

export const evidenceSchema = z.object({
  fecha_publicacion: z.string().date().optional(),
  evidencia_deposito: z.string().trim().max(300).optional(),
  condiciones_ocupacion: z.string().trim().max(300).optional(),
}).strict();

const pending = 'Se exige depósito, monto por confirmar';
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function supportedDeposit(raw: string, rent: string, evidence: string) {
  const e = norm(evidence || '');
  if (!/\d/.test(raw)) return raw || (e.includes('deposito') ? pending : 'Sin confirmar');
  if (!e.includes('deposito')) return 'Sin confirmar';
  if (/deposito (?:sin monto|completo)/.test(e)) return pending;
  const amount = raw.replace(/\D/g, '');
  const dollars = /usd|\$/i.test(raw);
  const equal = /deposito (?:de garantia )?(?:igual al (?:monto del? )?alquiler|mismo monto|(?:1|un) mes de alquiler)/.test(e);
  if (!dollars && equal && amount === rent.replace(/\D/g, '')) return raw;
  const match = e.match(/deposito\s*(?:de\s*)?[:=]?\s*((?:[₡¢$]|crc|usd)?\s*\d[\d,. ]*(?:usd|mil)?)/)
    ?? e.match(/((?:[₡¢$]|crc|usd)?\s*\d[\d,. ]*(?:usd|mil)?)\s+de deposito/);
  if (!match || dollars !== /usd|\$/.test(match[1])) return pending;
  const observed = match[1].replace(/\D/g, '') + (match[1].includes('mil') ? '000' : '');
  return observed === amount ? raw : pending;
}

export function occupation(notes: string) {
  return notes.match(/(?:m[aá]x(?:imo)?\.?\s*\d(?:-\d)? (?:personas|adultos)(?: y 1 niño)?|para pareja con orden patronal|para 2 adultos sin niños|agua extra si son 3 personas|solo para una mujer)/i)?.[0] || '';
}

/**
 * Answers that mean the portal turned the checker away (anti-bot walls, rate
 * limits, timeouts), not that the listing is gone. Encuentra24 and MercadoTop
 * answer most checks this way.
 */
const BLOCKED = /HTTP (?:401|403|429|503)|Acceso bloqueado|Error de red|tiempo agotado|Portal pendiente/i;

/** The portal did not let the checker look; says nothing about the listing itself. */
export function revisionBlocked(r: Record<string, string>) {
  return r.revision_estado === 'REVISAR' && BLOCKED.test(r.revision_motivo || '');
}

/**
 * How the last link check went, in plain words. The raw status and reason
 * (REVISAR, HTTP 403…) are never shown in the app; revisionRaw() is for debugging.
 */
export function revisionText(r: Record<string, string>) {
  if (!r.revision_fecha) return 'Todavía no revisamos el enlace';
  const date = new Intl.DateTimeFormat('es-CR', { timeZone: 'America/Costa_Rica', dateStyle: 'medium' }).format(new Date(r.revision_fecha));
  if (r.revision_estado === 'FICHA') return 'Enlace revisado el ' + date;
  if (r.revision_estado === 'BAJA') return `El anuncio ya no está publicado (revisado el ${date})`;
  if (revisionBlocked(r)) return `El ${date} el portal no nos dejó revisar el anuncio`;
  return `El ${date} no pudimos abrir el anuncio. Puede que ya no esté`;
}

/**
 * The link check on a card, only when it points to a real problem: the listing
 * is gone, or it failed in a way that is not a block for two checks in a row.
 * A working link, a block or a single failure says nothing.
 */
export function revisionNote(r: Record<string, string>) {
  if (!r.revision_fecha || r.revision_estado === 'FICHA') return '';
  if (r.revision_estado === 'REVISAR' && (revisionBlocked(r) || Number(r.revision_fallos || 0) < 2)) return '';
  return revisionText(r);
}

/** «REVISAR · HTTP 403», for debugging only. */
export function revisionRaw(r: Record<string, string>) {
  return [r.revision_estado, r.revision_motivo].filter(Boolean).join(' · ');
}
