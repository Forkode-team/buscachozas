import alerts from './security-alerts-2026-12.json';
import { getCostaRicaDateIso, norm } from './parser';

/**
 * Static homicide alert from the December 2026 audit (research/security-audit).
 * It does not change the deployed index. It shows, next to the index, what the
 * index hides: lethal violence above the national rate. It is temporary and
 * expires on `vence`. After that date it stays visible and is labeled as
 * outdated, because hiding it would be worse than showing an old warning.
 */

export type HomicideAlertLevel = 'fuerte' | 'sobre_pais';

export interface HomicideAlert {
  key: string;
  district: string;
  level: HomicideAlertLevel;
  label: string;
  homicides: number;
  ratio: number;
  note: string;
  window: string;
  audited: string;
  expires: string;
  expired: boolean;
}

type AlertEntry = {
  distrito: string;
  nivel: string;
  homicidios: number;
  razon: number;
  nota?: string;
};

export const HOMICIDE_ALERT_LABELS: Record<HomicideAlertLevel, string> = {
  fuerte: 'Alerta fuerte de homicidios',
  sobre_pais: 'Homicidios por encima del país',
};

export const HOMICIDE_ALERT_META = {
  version: alerts.version,
  audited: alerts.auditada,
  expires: alerts.vence,
  window: alerts.ventana,
  source: alerts.fuente,
  criteria: alerts.criterios,
};

const ENTRIES = alerts.distritos as Record<string, AlertEntry>;
const ZONE_ALIASES: Record<string, string> = {
  'san jose|la uruca': 'san jose|uruca',
};
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

export function formatShortDate(iso: string): string {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}-${m[1]}`;
}

/** The first line of the stored detail is "District · Canton · Province". */
export function districtKeyFromDetail(detail: string): string {
  const parts = String(detail ?? '').split(/\r?\n/)[0].split(' · ');
  if (parts.length !== 3 || !parts.every((part) => part.trim())) return '';
  return `${norm(parts[1])}|${norm(parts[0])}`;
}

function districtKeyFromZone(zone: string, canton: string): string {
  const district = norm(String(zone ?? '').split('(')[0]);
  const c = norm(canton);
  if (!district || !c || district === c) return '';
  const key = `${c}|${district}`;
  return ZONE_ALIASES[key] || key;
}

export function getHomicideAlert(
  source: { secDetail?: string; zone?: string; canton?: string },
  now = new Date()
): HomicideAlert | null {
  // Prefer the district that produced the shown index. Fall back to the
  // listing text only when no district was identified.
  const key =
    districtKeyFromDetail(source.secDetail || '') ||
    districtKeyFromZone(source.zone || '', source.canton || '');
  const entry = key ? ENTRIES[key] : undefined;
  if (!entry || (entry.nivel !== 'fuerte' && entry.nivel !== 'sobre_pais')) return null;
  const level = entry.nivel as HomicideAlertLevel;
  return {
    key,
    district: entry.distrito,
    level,
    label: HOMICIDE_ALERT_LABELS[level],
    homicides: entry.homicidios,
    ratio: entry.razon,
    note: entry.nota || '',
    window: alerts.ventana,
    audited: alerts.auditada,
    expires: alerts.vence,
    expired: getCostaRicaDateIso(now) > alerts.vence,
  };
}

export function homicideAlertSummary(alert: HomicideAlert): string {
  const ratio = alert.ratio.toLocaleString('es-CR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
  return (
    `${alert.district}: ${alert.homicides} homicidios registrados en ${alert.window}. ` +
    `Tasa estimada ≈ ${ratio} veces la nacional.`
  );
}

export function homicideAlertValidity(alert: HomicideAlert): string {
  return alert.expired
    ? `Revisión vencida desde el ${formatShortDate(alert.expires)}: la lista puede estar desactualizada.`
    : `Lista de la auditoría del ${formatShortDate(alert.audited)}, vigente hasta el ${formatShortDate(alert.expires)}.`;
}

/** Plain text for the email and the comparison table. */
export function homicideAlertText(alert: HomicideAlert | null): string {
  if (!alert) return '';
  return `${alert.label}${alert.expired ? ' (revisión vencida)' : ''}`;
}
