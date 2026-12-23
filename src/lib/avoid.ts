import type { ParsedListing } from './types';

/** A zone the couple marked as one they prefer to avoid, shared by both. */
export interface AvoidedZone {
  key: string;
  label: string;
  marcadoPor: string;
}

function normZone(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The zone a listing belongs to for the «zona que preferimos evitar» mark: the
 * district when the security model resolves exactly one, otherwise the zone
 * text of the listing itself.
 */
export function avoidKeyFor(p: ParsedListing): { key: string; label: string } {
  const c = p.security.candidates;
  if (c.length === 1) {
    return { key: `d:${c[0].key}`, label: `${c[0].distrito}, ${c[0].canton}` };
  }
  const zone = (p.zone || p.raw.zona_exacta || '').trim();
  return { key: `z:${normZone(zone)}`, label: zone || 'Zona sin nombre' };
}
