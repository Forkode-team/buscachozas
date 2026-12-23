import { defaults, hiddenBy } from './precaution';
import { inCoverage } from './coverage';
import { reviews, pendingNotices, portalConflicts } from './location-review';
import model from './security-model.json';

// Local copies avoid a circular import with parser.ts, which calls this module.
const norm = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

const costaRicaDateIso = (date: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(date);

/**
 * Audited security model (C2) from research/security-audit.
 *
 * The statistics are not recomputed here. `security-model.json` is generated
 * by `research/security-audit/src/export_web.py` and is the single source of
 * truth. This module only ports the per-listing rules of `catalog.py`:
 * resolve the location, take the worst candidate district, and never call an
 * ambiguous or near-boundary location "favorable".
 */

export type Verdict =
  | 'Precaución alta'
  | 'Sin evidencia suficiente'
  | 'Intermedia'
  | 'Favorable relativo';

export type Precision =
  | 'barrio_verificado'
  | 'distrito_declarado'
  | 'cerca_limite'
  | 'ambigua'
  | 'sin_distrito';

export type DimKey = 'hom' | 'asalto_p' | 'peaton' | 'vivienda' | 'vehiculo' | 'moto';
export type DimLevel = 'Alta' | 'Media' | 'Baja' | 'Incierta';

export interface DimStat {
  nivel: DimLevel;
  n: number;
  rr: [number, number, number];
}

export interface DistrictModel {
  key: string;
  distrito: string;
  canton: string;
  provincia: string;
  poblacion: number;
  veredicto: Verdict;
  alerta_letal: boolean;
  dims: Record<DimKey, DimStat>;
  tendencia: string;
  pico12: boolean;
  pico_anual: boolean;
  favorable_fragil: boolean;
  /** Precaución alta by the strict rule (other population or most variants), not by the base model. */
  estricta: boolean;
  sensible: boolean;
  poblacion_incierta: boolean;
  comercial: number;
  robustez: Robustness;
  historial: { v: string; hom: number[] };
  alertas: string[];
}

export interface Robustness {
  /** Checks in which the base verdict holds, out of `total`. */
  ok: number;
  total: number;
  /** Share of bootstrap replicates with the same verdict (null when not computed). */
  estabilidad: number | null;
  base: Verdict;
  variantes: Record<string, Verdict>;
}

/** History codes: one letter per quarter (see model.historial.codigos). */
export type HistoryCode = 'L' | 'A' | 'S' | 'I' | 'F';

export interface SecurityAssessment {
  verdict: Verdict;
  slug: 'alta' | 'sin' | 'inter' | 'fav';
  reason: string;
  precision: Precision;
  precisionLabel: string;
  evidence: string;
  candidates: DistrictModel[];
  worst: DistrictModel | null;
  /** Strong lethal-violence alert in any candidate district: hidden by default. */
  excluded: boolean;
  confidence: 'Media' | 'Baja';
  alerts: string[];
  expired: boolean;
  notices: ReturnType<typeof pendingNotices>;
  locationWarning?: string;
}

type Location = { canton: string; fragmento: string; candidatos: string[]; precision: string; evidencia: string };

const DISTRICTS: Record<string, DistrictModel> = Object.fromEntries(
  Object.entries(model.distritos).map(([key, d]) => [key, { key, ...(d as unknown as Omit<DistrictModel, 'key'>) }])
);
const LOCATIONS = model.ubicaciones as Location[];
const ALIASES = model.alias as Record<string, string>;

export const SEVERITY: Record<Verdict, number> = {
  'Precaución alta': 3,
  'Sin evidencia suficiente': 2,
  Intermedia: 1,
  'Favorable relativo': 0,
};

/**
 * Lo que se muestra a la persona. Internamente el modelo sigue llamando
 * «Favorable relativo» al nivel más bajo, pero pocos casos registrados en el
 * OIJ no significan una zona segura: puede haber delitos sin denunciar.
 */
export const VERDICT_LABELS: Record<Verdict, string> = {
  'Precaución alta': 'Precaución alta',
  'Sin evidencia suficiente': 'Sin evidencia suficiente',
  Intermedia: 'Intermedia',
  'Favorable relativo': 'Pocos casos registrados',
};

export function verdictLabel(v: Verdict | string): string {
  return VERDICT_LABELS[v as Verdict] ?? v;
}

const SLUGS: Record<Verdict, SecurityAssessment['slug']> = {
  'Precaución alta': 'alta',
  'Sin evidencia suficiente': 'sin',
  Intermedia: 'inter',
  'Favorable relativo': 'fav',
};

export const PRECISION_LABELS: Record<Precision, string> = {
  barrio_verificado: 'Barrio verificado en fuentes oficiales',
  distrito_declarado: 'Según el distrito que dice el anuncio',
  cerca_limite: 'Cerca de un límite entre distritos',
  ambigua: 'Ubicación ambigua entre distritos',
  sin_distrito: 'Distrito no identificado',
};

export const DIM_LABELS = model.dimensiones as Record<DimKey, string>;
export const DIM_ORDER: DimKey[] = ['hom', 'asalto_p', 'peaton', 'vivienda', 'moto', 'vehiculo'];

export const MODEL_META = {
  version: model.version,
  generated: model.generado,
  expires: model.vence,
  window: model.ventana,
  population: model.poblacion,
  method: model.metodo,
  criteria: model.criterios,
  nationalRates: model.tasas_nacionales_100k as Record<DimKey, number>,
  sources: model.fuentes,
  robustness: model.robustez,
  history: model.historial,
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export function formatShortDate(iso: string): string {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}-${m[1]}` : iso;
}

export function formatRatio(value: number): string {
  return value.toLocaleString('es-CR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

/** "2,56× [2,14–3,03]": median and 90 % interval against the national rate. */
export function formatRR(rr: [number, number, number]): string {
  return `${formatRatio(rr[1])}× [${formatRatio(rr[0])}–${formatRatio(rr[2])}]`;
}

export const HISTORY_LABELS: Record<HistoryCode, string> = {
  L: 'Precaución alta con alerta de homicidios',
  A: 'Precaución alta',
  S: 'Sin evidencia suficiente',
  I: 'Intermedia',
  F: 'Pocos casos registrados',
};

/** Year-month label of the i-th quarter of the history ("jun-2021"). */
export function historyPointLabel(i: number): string {
  const [y, m] = String(MODEL_META.history.desde).split('-').map(Number);
  const t = y * 12 + (m - 1) + i * MODEL_META.history.paso_meses;
  return `${MONTHS[t % 12]}-${Math.floor(t / 12)}`;
}

const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre',
];

/** «marzo de 2025» for the start of quarter i. */
export function historyPointLongLabel(i: number): string {
  const [y, m] = String(MODEL_META.history.desde).split('-').map(Number);
  const t = y * 12 + (m - 1) + i * MODEL_META.history.paso_meses;
  return `${MONTH_NAMES[t % 12]} de ${Math.floor(t / 12)}`;
}

/** Plain-language summary of a district's quarterly history, one idea per sentence. */
export function historyText(d: DistrictModel): string {
  const v = d.historial.v as string;
  if (!v) return '';
  const n = v.length;
  const high = [...v].filter((c) => c === 'L' || c === 'A').length;
  const lethal = [...v].filter((c) => c === 'L').length;
  const last = v[n - 1] as HistoryCode;
  let start = n - 1;
  while (start > 0 && v[start - 1] === last) start--;
  const years = Math.round((n * MODEL_META.history.paso_meses) / 12);
  const sentences: string[] = [];
  if (start === 0) sentences.push(`Siempre dio el mismo resultado: «${HISTORY_LABELS[last]}».`);
  else {
    const prev = v[start - 1] as HistoryCode;
    sentences.push(
      `Desde ${historyPointLongLabel(start)} está en «${HISTORY_LABELS[last]}». Antes estaba en «${HISTORY_LABELS[prev]}».`
    );
  }
  sentences.push(
    high
      ? `En los últimos ${years} años estuvo en precaución alta ${shareOfTime(high / n)}` +
        (lethal ? ', a veces con alerta de homicidios.' : '.')
      : `En los últimos ${years} años nunca estuvo en precaución alta.`
  );
  return sentences.join(' ');
}

/** «cerca de un tercio del tiempo» for a share between 0 and 1. */
export function shareOfTime(f: number): string {
  if (f >= 0.9) return 'casi todo el tiempo';
  if (f > 0.6) return 'la mayor parte del tiempo';
  if (f >= 0.4) return 'cerca de la mitad del tiempo';
  if (f >= 0.28) return 'cerca de un tercio del tiempo';
  if (f >= 0.18) return 'cerca de una cuarta parte del tiempo';
  if (f >= 0.08) return 'pocas veces';
  return 'casi nunca';
}

/** Plain-language summary of how firm the verdict is. */
export function robustnessText(d: DistrictModel): string {
  const r = d.robustez;
  const failed = r.total - r.ok;
  if (d.estricta) {
    return (
      `El cálculo base da «${verdictLabel(r.base)}», pero con criterios un poco más estrictos sale ` +
      '«Precaución alta». Por eso se muestra así, para ir a la segura.'
    );
  }
  if (r.base !== d.veredicto) {
    return (
      `El cálculo base da «${verdictLabel(r.base)}», pero cambia según cómo se calcule. ` +
      `Por eso se muestra «${verdictLabel(d.veredicto)}», para ir a la segura.`
    );
  }
  let text =
    failed <= 1
      ? 'Es un resultado firme: casi no cambia si se calcula de otras formas.'
      : 'Es un resultado poco firme: cambia según cómo se calcule.';
  const variants = Object.values(r.variantes);
  const worse = variants.filter((v) => SEVERITY[v] > SEVERITY[d.veredicto]);
  if (worse.length) {
    const worst = worse.reduce((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a));
    text += ` Calculado de forma más estricta, a veces sale «${verdictLabel(worst)}».`;
  }
  return text;
}

export function getDistrict(key: string): DistrictModel | undefined {
  return DISTRICTS[key];
}

/** Port of catalog.resolve(): curated locations first, then the declared district. */
export function resolveLocation(
  zone: string,
  canton: string
): { candidates: string[]; precision: Precision; evidence: string } {
  const z = norm(zone);
  const c = norm(canton);
  if (c === 'la union' && /\btres rios\b/.test(z) && /\brio azul\b/.test(z)) {
    return { candidates: ['la union|tres rios', 'la union|rio azul'], precision: 'ambigua',
      evidence: 'El anuncio menciona ambos distritos. Confirmá la ubicación.' };
  }
  for (const loc of LOCATIONS) {
    if (loc.canton === c && z.startsWith(loc.fragmento)) {
      return { candidates: loc.candidatos, precision: loc.precision as Precision, evidence: loc.evidencia };
    }
  }
  let district = norm(String(zone ?? '').split('(')[0]);
  if (c === 'desamparados') {
    if (/^(las )?gravilias( de desamparados|, desamparados)?$/.test(district)) district = 'gravilias';
    if (district === 'los guidos') district = 'los guido';
  }
  let key = `${c}|${district}`;
  key = ALIASES[key] || key;
  if (key.endsWith('|desamparados centro')) key = 'desamparados|desamparados';
  if (district && district !== c && DISTRICTS[key]) {
    return {
      candidates: [key],
      precision: 'distrito_declarado',
      evidence: 'Distrito tomado del texto del anuncio, sin barrio verificable.',
    };
  }
  // No identifiable district: every district of the canton is a candidate,
  // so the worst one decides and a lethal alert anywhere in the canton still excludes the property.
  const candidates = Object.keys(DISTRICTS).filter((k) => c && k.startsWith(`${c}|`));
  const why =
    !district || district === c
      ? 'La zona solo nombra el cantón'
      : `«${String(zone).split('(')[0].trim()}» no es un distrito del estudio`;
  return {
    candidates,
    precision: 'sin_distrito',
    evidence: candidates.length ? `${why}: se consideran los ${candidates.length} distritos del cantón.` : `${why}.`,
  };
}

function highDims(d: DistrictModel): DimKey[] {
  return DIM_ORDER.filter((k) => d.dims[k].nivel === 'Alta');
}

/**
 * Plain wording for the national comparison when the verdict is «Intermedia»:
 * the estimate is not high, but the data cannot show that it is low either.
 */
export function homicideComparison(ratio: number): string {
  const r = `${formatRatio(ratio)}×`;
  if (ratio < 0.9) return `Homicidios bajo el promedio del país (${r}), pero con tan pocos casos no se puede decir que sean bajos`;
  if (ratio <= 1.1) return `Homicidios casi iguales al promedio del país (${r})`;
  return `Homicidios algo arriba del promedio del país (${r})`;
}

function reasonFor(verdict: Verdict, worst: DistrictModel | null, precision: Precision, multi: boolean): string {
  const where = worst && multi ? ` (${worst.distrito})` : '';
  if (!worst) return 'No se pudo identificar el distrito';
  const hom = worst.dims.hom;
  if (verdict === 'Precaución alta') {
    if (worst.alerta_letal) return `Homicidios ${formatRatio(hom.rr[1])}× el país${where}`;
    if (worst.estricta) return `Con criterios más estrictos sale Precaución alta${where}`;
    const high = highDims(worst);
    if (high.length) {
      const k = high[0];
      return `${DIM_LABELS[k]} ${formatRatio(worst.dims[k].rr[1])}× el país${where}`;
    }
    if (worst.pico_anual) return `Pico reciente de homicidios${where}`;
    return `Violencia contra personas alta${where}`;
  }
  if (verdict === 'Sin evidencia suficiente') {
    if (precision === 'ambigua' || precision === 'sin_distrito') return 'Ubicación sin confirmar';
    return `Muy pocos datos para opinar${where}`;
  }
  if (verdict === 'Intermedia') {
    if (worst.favorable_fragil) return `Pocos casos registrados, pero el resultado cambia según cómo se calcule${where}`;
    if (precision === 'cerca_limite' && worst.veredicto === 'Favorable relativo') return 'Cerca de un límite distrital';
    if (worst.pico12) return `Muchos homicidios en los últimos 12 meses${where}`;
    const high = highDims(worst);
    if (high.length) return `Muchos casos de ${DIM_LABELS[high[0]].toLowerCase()}${where}`;
    if (worst.tendencia === 'Empeorando') return `Violencia contra personas en aumento${where}`;
    return homicideComparison(hom.rr[1]) + where;
  }
  return 'Pocas denuncias de homicidios y asaltos en el distrito. Puede haber delitos sin denunciar';
}

/** Port of catalog.property_verdict() plus confidence, alerts and exclusion. */
export function assessSecurity(zone: string, canton: string, now = new Date(), id = ''): SecurityAssessment {
  const conflict = Object.hasOwn(portalConflicts, id) ? portalConflicts[id] : undefined;
  const review = Object.hasOwn(reviews, id) ? reviews[id] : undefined;
  const { candidates: keys, precision, evidence } = review
    ? { candidates: review.keys, precision: 'ambigua' as const, evidence: review.evidence }
    : resolveLocation(zone, canton);
  const notices = pendingNotices(keys, MODEL_META.window.hasta, costaRicaDateIso(now));
  const candidates = keys.map((k) => DISTRICTS[k]).filter((d): d is DistrictModel => Boolean(d));
  const expired = costaRicaDateIso(now) > MODEL_META.expires;

  if (!candidates.length) {
    return {
      verdict: 'Sin evidencia suficiente',
      slug: 'sin',
      reason: 'No se pudo identificar el distrito',
      precision,
      precisionLabel: PRECISION_LABELS[precision],
      evidence,
      notices,
      candidates: [],
      worst: null,
      excluded: false,
      confidence: 'Baja',
      alerts: ['No se identificó un distrito'],
      expired,
    };
  }

  // Preserve C2 severity. Resolve tied reasons independently of input order.
  candidates.sort((a, b) => Number(a.alerta_letal) - Number(b.alerta_letal) || a.key.localeCompare(b.key));
  let worst = candidates[0];
  for (const d of candidates) {
    if (SEVERITY[d.veredicto] > SEVERITY[worst.veredicto]) worst = d;
  }
  let verdict: Verdict = worst.veredicto;
  if ((precision === 'ambigua' || precision === 'sin_distrito') && verdict === 'Favorable relativo') {
    verdict = 'Sin evidencia suficiente';
  }
  if (precision === 'cerca_limite' && verdict === 'Favorable relativo') verdict = 'Intermedia';

  const multi = candidates.length > 1;
  const alerts: string[] = [];
  if (precision === 'ambigua') alerts.push('Ubicación ambigua entre distritos con evidencia oficial');
  if (precision === 'sin_distrito') alerts.push('Distrito no identificable: se consideran todos los distritos posibles');
  if (precision === 'cerca_limite') alerts.push('Cerca de un límite distrital');
  for (const d of candidates) {
    for (const a of d.alertas) alerts.push(multi ? `${d.distrito}: ${a}` : a);
  }

  const weak =
    expired ||
    !!conflict ||
    notices.length > 0 ||
    precision === 'ambigua' ||
    precision === 'sin_distrito' ||
    precision === 'cerca_limite' ||
    candidates.some(
      (d) =>
        d.dims.hom.nivel === 'Incierta' ||
        d.dims.asalto_p.nivel === 'Incierta' ||
        d.poblacion_incierta ||
        d.comercial >= 0.25 ||
        d.sensible ||
        d.favorable_fragil ||
        d.robustez.ok < d.robustez.total - 1
    );

  const withheld = weak && verdict === 'Favorable relativo';
  if (withheld) verdict = 'Sin evidencia suficiente';
  if (review) alerts.push(review.evidence);
  if (conflict) alerts.push(conflict);
  return {
    notices,
    locationWarning: conflict ?? review?.evidence,
    verdict,
    slug: SLUGS[verdict],
    reason: withheld ? 'Falta evidencia para evaluar el riesgo actual' : reasonFor(verdict, worst, precision, multi),
    precision,
    precisionLabel: conflict ? 'Ubicación pendiente de confirmar' : PRECISION_LABELS[precision],
    evidence: conflict ? conflict + ' ' + evidence : evidence,
    candidates,
    worst,
    excluded: candidates.some((d) => d.alerta_letal),
    confidence: weak ? 'Baja' : 'Media',
    alerts: [...new Set(alerts)],
    expired,
  };
}

export function securitySeverity(a: Pick<SecurityAssessment, 'verdict'>): number {
  return SEVERITY[a.verdict];
}

export function districtReasons(a: SecurityAssessment) {
  return a.candidates.map(d => ({
    key: d.key, distrito: d.distrito, alerta_letal: d.alerta_letal,
    etiqueta: verdictLabel(d.veredicto),
    motivo: reasonFor(d.veredicto, d, 'distrito_declarado', false),
  })).sort((a, b) => a.key.localeCompare(b.key));
}

export function securityContext(a: SecurityAssessment) {
  const lethal = districtReasons(a).filter(d => d.alerta_letal);
  const lines: string[] = [];
  if (a.locationWarning) lines.push(a.locationWarning);
  if (a.candidates.length > 1) {
    lines.push(`Distrito sin confirmar. Se consideraron ${a.candidates.length} distritos. Confirmá la ubicación.`);
  } else if (a.locationWarning) {
    lines.push('Confirmá la ubicación antes de decidir');
  } else if (a.precision === 'barrio_verificado' && a.worst) {
    lines.push('Distrito ' + a.worst.distrito);
  } else if (a.precision === 'distrito_declarado' && a.candidates.length === 1) {
    // The detail explains that the district comes from the listing; the card only names it.
    lines.push('Distrito ' + a.candidates[0].distrito);
  } else {
    lines.push(a.precisionLabel);
  }
  lines.push(a.reason);
  if (a.candidates.length === 1) {
    const district = a.candidates[0];
    if (district.poblacion_incierta) lines.push('Estimación de población incierta');
    if (district.alertas.some(t => t.startsWith('Distrito grande'))) lines.push('Cambia mucho de un barrio a otro');
  }
  if (lethal.length) lines.push('Alerta fuerte de homicidios en ' + lethal.map(d => d.distrito).join(', '));
  for (const n of a.notices) lines.push(`${n.subject} el ${formatShortDate(n.date)}, después del corte del OIJ. No se conoce la distancia a la vivienda`);
  if (a.expired) lines.push('Datos vencidos. Veredicto pendiente de actualizar');
  return lines.join(' · ');
}

/** Text for export and comparison. */
export function securityText(a: SecurityAssessment): string {
  return `${verdictLabel(a.verdict)} · Confianza ${a.confidence.toLowerCase()} · ${securityContext(a)}`;
}

/** "Homicidios: Alta · 89 casos · 2,56× [2,14–3,03] el país". */
export function dimText(d: DistrictModel, k: DimKey): string {
  const s = d.dims[k];
  return `${s.nivel} · ${s.n} ${s.n === 1 ? 'caso' : 'casos'} · ${formatRR(s.rr)}`;
}

export interface SecurityColumns {
  indice_seguridad: string;
  detalle_criminalidad: string;
  fuente_seguridad: string;
}

/**
 * The three legacy columns (CSV, Sheets, orchestrators, `?format=json`) filled
 * with the audited verdict. Same column names, so nothing downstream breaks;
 * the 0-10 index is gone and no value can be read as a score.
 */
export function securityColumns(a: SecurityAssessment): SecurityColumns {
  const lines = [
    securityText(a),
    `Ubicación: ${a.precisionLabel}. Confianza: ${a.confidence}.`,
  ];
  if (a.excluded) {
    lines.push('Alerta fuerte de homicidios: la app oculta esta propiedad por defecto.');
  }
  for (const d of a.candidates) {
    lines.push(
      `${d.distrito} (${d.canton}), ${verdictLabel(d.veredicto)}: ` +
        DIM_ORDER.map((k) => `${DIM_LABELS[k]} ${dimText(d, k)}`).join('; ')
    );
  }
  for (const n of a.notices) lines.push(n.sources.map(s => s.url).join(' · '));
  for (const alert of a.alerts) lines.push(`Aviso: ${alert}`);
  if (a.expired) lines.push(`Datos vencidos desde el ${formatShortDate(MODEL_META.expires)}.`);
  if (a.worst) {
    const who = a.candidates.length > 1 ? `${a.worst.distrito}: ` : '';
    lines.push(`Historial: ${who}${historyText(a.worst)}`);
    lines.push(`Firmeza: ${who}${robustnessText(a.worst)}`);
  }
  lines.push(
    '«Pocos casos registrados» solo dice que el OIJ tiene pocas denuncias ahí; no significa que la zona sea segura.'
  );
  return {
    indice_seguridad: securityText(a),
    detalle_criminalidad: lines.join('\n'),
    fuente_seguridad:
      `Modelo auditado C2 ${MODEL_META.version} · OIJ ${MODEL_META.window.texto} · ` +
      `vence ${formatShortDate(MODEL_META.expires)} · ${MODEL_META.sources.join(' · ')}`,
  };
}

/** Columns for a listing, resolved from its zone and canton. */
export function securityColumnsFor(zone: string, canton: string, now = new Date(), id = ''): SecurityColumns {
  return securityColumns(assessSecurity(zone, canton, now, id));
}

/** Payload of /api/security for one location (also used by the offline CLI). */
export function securityPayload(zone: string, canton: string, now = new Date(), id = '') {
  const a = assessSecurity(zone, canton, now, id);
  return {
    ...securityColumns(a),
    veredicto: a.verdict,
    etiqueta_veredicto: verdictLabel(a.verdict),
    distritos_alerta_letal: districtReasons(a).filter(d => d.alerta_letal).map(d => d.distrito),
    motivos_por_distrito: districtReasons(a),
    razon: a.reason,
    excluida: a.excluded,
    en_cobertura: inCoverage(zone, canton),
    oculta_por_defecto: !inCoverage(zone, canton) || !!hiddenBy(a, false, defaults),
    avisos_posteriores: a.notices,
    precision: a.precision,
    confianza: a.confidence,
    distritos: a.candidates.map((d) => d.key),
    vencido: a.expired,
  };
}
