import coverage from './coverage.json';

const normalize = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

const restricted: Record<string, string[]> = coverage.restringidos;

// Eligibility is independent of the district's statistical verdict and of user filters.
export function inCoverage(zone: string, canton: string): boolean {
  const c = normalize(canton);
  const z = normalize(zone);
  if (!z || !coverage.cantones.includes(c)) return false;
  const words = ' ' + z.replace(/[^a-z0-9]+/g, ' ') + ' ';
  if (coverage.excluir.some(name => words.includes(' ' + name + ' '))) return false;
  if (c !== 'desamparados' && /\b(desamparados|gravilias)\b/.test(z)) return false;
  if (!restricted[c]) return true;
  // Only a district declaration or a curated neighborhood. Proximity alone is insufficient.
  const district = z.replace(/\s*\((el porvenir|desamparados)\)$/, '').replace(/,\s*desamparados$/, '');
  return restricted[c].includes(district);
}
