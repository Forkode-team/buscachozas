import { assessSecurity, verdictLabel } from './security-model';
import { CALL_STATES, type ParsedListing, type RawListing } from './types';

export const norm = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

const numFmt = new Intl.NumberFormat('es-CR', { maximumFractionDigits: 0 });

export const formatMoney = (v: number): string =>
  Number.isFinite(v) ? `₡${numFmt.format(v)}` : 'Consultar precio';

export function parsePrice(v: string): number {
  const cleaned = String(v ?? '')
    .replace(/₡|crc|\s/gi, '')
    .replace(/[.,](?=\d{3}(?:[.,]|$))/g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return n > 0 && Number.isFinite(n) ? n : Infinity;
}

export function parseDateMs(v: string): number {
  let s = String(v ?? '').trim();
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(.*)$/);
  if (m) {
    s = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4]}`;
  }
  return /^\d{4}-\d\d-\d\d/.test(s) ? Date.parse(s) || 0 : 0;
}

export function extractPhones(v: string): string[] {
  const matches =
    String(v ?? '').match(/(?<!\d)(?:\+?506[\s.-]*)?[2-9]\d{3}[\s.-]*\d{4}(?!\d)/g) || [];
  return [...new Set(matches.map((s) => `506${s.replace(/\D/g, '').slice(-8)}`))];
}

export function formatCrPhone(digits506: string): string {
  return `${digits506.slice(3, 7)}-${digits506.slice(7)}`;
}

export function getCostaRicaClock(date = new Date()) {
  return Object.fromEntries(
    new Intl.DateTimeFormat('es-CR', {
      timeZone: 'America/Costa_Rica',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', string>;
}

export function getCostaRicaDateIso(date = new Date()): string {
  const c = getCostaRicaClock(date);
  return `${c.year}-${c.month}-${c.day}`;
}

export function getCostaRicaDayUtc(date = new Date()): number {
  const c = getCostaRicaClock(date);
  return Date.UTC(Number(c.year), Number(c.month) - 1, Number(c.day));
}

export function ageDays(timeMs: number, todayUtc = getCostaRicaDayUtc()): number {
  if (!timeMs) return Infinity;
  return todayUtc / 86400000 - Math.floor(timeMs / 86400000);
}

export function isNewListing(
  p: Pick<ParsedListing, 'time' | 'inactive'>,
  todayUtc = getCostaRicaDayUtc()
): boolean {
  if (!p.time || p.inactive) return false;
  const age = ageDays(p.time, todayUtc);
  return age >= 0 && age < 3;
}

export function isTruthyFlag(v: unknown): boolean {
  return ['si', '1', 'true'].includes(norm(v));
}

export function parseListing(raw: RawListing, index: number, readAt = new Date()): ParsedListing {
  const zonaExacta = (raw.zona_exacta || '').trim();
  const canton = (raw.canton || '').trim();
  const location = norm(`${zonaExacta} ${canton}`);
  const zone = canton || 'Sin cantón';
  const zones = [
    zone,
    ...['San Pedro', 'Sabanilla'].filter(
      (z) => norm(zonaExacta).includes(norm(z)) && z !== zone
    ),
  ];

  const svc = norm(raw.servicios_incluidos);
  const priv = norm(raw.privacidad_confirmada);
  const unknown =
    /^(?:-|n\/?a|no indicado|no especificado|sin (?:dato|datos|confirmar)|por confirmar|desconocid[oa]|consultar)?$/;
  const included =
    !unknown.test(svc) &&
    svc
      .split(/[,;]|\bpero\b/)
      .some(
        (t) =>
          !/(?:\bno\b|ningun|aparte|sin |separado|adicional|exclui|por cuenta|sin confirmar)/.test(
            t
          ) &&
          /\b(si|true|1|agua|luz|internet|electricidad|wifi|cable|gas|seguridad|cuota (?:condominal|de mantenimiento)|incluye|incluidos?|todos)\b/.test(
            t
          )
      );

  const privacy = /cocina por confirmar/i.test(raw.porcentaje_ajuste || '') ? 'Cocina privada por confirmar' :
    /^(si|true|1|confirmada|apartamento_independiente|casa_independiente)\b/.test(priv)
      ? 'Privacidad confirmada'
      : /^(no|false|0)\b/.test(priv)
        ? 'Sin privacidad'
        : 'Privacidad sin confirmar';

  const scoreRaw = Number(String(raw.score_1_a_10 || '').replace(',', '.'));
  const score = scoreRaw >= 1 && scoreRaw <= 10 ? scoreRaw : 0;
  const tel = extractPhones(raw.telefono_contacto || '');

  const tier: 'ESTRICTA' | 'FLEXIBLE' =
    (raw.tipo_coincidencia || 'ESTRICTA').trim().toUpperCase() === 'FLEXIBLE'
      ? 'FLEXIBLE'
      : 'ESTRICTA';
  const pctFit = (raw.porcentaje_ajuste || (tier === 'ESTRICTA' ? '100%' : '')).trim();
  const adStatus = (raw.estado_anuncio || 'ACTIVO').trim() || 'ACTIVO';
  const inactive = adStatus.toUpperCase().startsWith('INACTIVO');

  const secStr = (raw.indice_seguridad || '').trim();
  const secScore = parseSecurityScore(secStr);
  const secDetail = (raw.detalle_criminalidad || '').trim();
  const secSource = (raw.fuente_seguridad || '').trim();
  const security = assessSecurity(zonaExacta, canton, readAt, raw.id_hash);

  let url = '';
  try {
    const parsedUrl = new URL((raw.url || '').trim());
    if (['http:', 'https:'].includes(parsedUrl.protocol)) {
      url = parsedUrl.href;
    }
  } catch {
    url = '';
  }

  const favLuis =
    raw.favorito_luis != null
      ? isTruthyFlag(raw.favorito_luis)
      : isTruthyFlag(raw.favorito);
  const favBrenda = isTruthyFlag(raw.favorito_brenda);

  return {
    raw,
    index,
    id: (raw.id_hash || '').trim(),
    zone,
    zones,
    included,
    privacy,
    tel,
    url,
    price: parsePrice(raw.precio_crc || ''),
    score,
    time: parseDateMs(raw.fecha_hallazgo || ''),
    tier,
    pctFit,
    adStatus,
    inactive,
    secStr,
    secScore,
    secDetail,
    secSource,
    security,
    search: norm(
      [
        location,
        raw.notas_pros_contras,
        raw.nombre_contacto,
        raw.telefono_contacto,
        tier,
        pctFit,
        verdictLabel(security.verdict),
        security.reason,
        secDetail,
        ...tel,
      ].join(' ')
    ),
    initialState: CALL_STATES.findIndex(
      (s) => norm(s) === norm(raw.estado_llamada || '')
    ),
    favLuis,
    favBrenda,
    notaLuis: raw.nota_luis ?? '',
    notaBrenda: raw.nota_brenda ?? '',
  };
}

export function escapeCsvFormula(value: string): string {
  const s = String(value ?? '');
  if (/^(?!\+506[ -]?\d{4}[ -]?\d{4}$)(?:[\t\r\n]|\s*[=+@-])/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function formatDeposit(value: string): string {
  const trimmed = (value || '').trim();
  if (/^\d+$/.test(trimmed)) return formatMoney(Number(trimmed));
  return trimmed || 'Sin confirmar';
}

/**
 * Reads only an explicit "N/10" score. Any other number in the text, such as a
 * fit percentage or a count, must never be taken as the security score.
 */
export function parseSecurityScore(secStr: string): number {
  const match = String(secStr ?? '').match(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*\/\s*10(?!\d)/);
  const value = match ? Number(match[1].replace(',', '.')) : 0;
  return Number.isFinite(value) && value > 0 && value <= 10 ? value : 0;
}

/**
 * 'low' means lower total incidence than the other districts in the group. It
 * is a neutral level, never "safe": the index weighs a homicide like a vehicle
 * break-in, so it does not measure lethal violence.
 */
export type SecurityLevel = 'low' | 'warn' | 'high' | 'none';

export function getSecurityLevel(secScore: number, secStr = ''): SecurityLevel {
  const s = norm(secStr);
  // The new index compares reported incidence within the reference group.
  // Legacy scores below use a different scale.
  if (s.includes('incidencia mayor')) return 'high';
  if (s.includes('incidencia media')) return 'warn';
  if (s.includes('incidencia menor')) return 'low';
  if (s.includes('datos insuficientes')) return 'none';
  if (
    /\briesgo\s+(?:alto|medio[\s-]*alto)\b/.test(s) ||
    /\bmedio[\s-]*alto\b/.test(s) ||
    (secScore > 0 && secScore < 6)
  ) {
    return 'high';
  }
  if (
    /\b(?:riesgo\s+(?:bajo|bajo[\s-]*medio|medio[\s-]*bajo)|bajo[\s-]*medio|medio[\s-]*bajo|segura)\b/.test(s) ||
    secScore >= 7.2
  ) {
    return 'low';
  }
  if (/\briesgo\s+medio\b/.test(s) || secScore >= 6) {
    return 'warn';
  }
  return 'none';
}
