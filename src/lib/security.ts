import population from './population.json';

export const catalogue = 'https://datosabiertospj.poder-judicial.go.cr/dataset/estadisticas-policiales';
export const atlas = 'https://observatorio.mj.go.cr/index.php/atlas-de-incidencia-de-delitos-2025';
export const csvUrl = (year: number) =>
  'https://pjcrdatosabiertos.blob.core.windows.net/datosabiertos/PJCROD_POLICIALES_V1/PJCROD_POLICIALES_V1-' + year + '.csv';

const categories = ['Hurto', 'Asalto', 'Robo', 'Robo de vehículo', 'Tacha de vehículo', 'Homicidio'];
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
const districtKey = (canton: string, district: string) => norm(canton) + '|' + norm(district);
const officialKey = (province: string, canton: string, district: string) =>
  norm(province) + '|' + districtKey(canton, district).replace('|mata platano', '|mata de platano');

export interface Snapshot {
  year: number;
  checked: string;
  digest: string;
  counts: Record<string, number[]>;
}

export type SecurityFields = {
  indice_seguridad: string;
  detalle_criminalidad: string;
  fuente_seguridad: string;
};

export const aliases: Record<string, string> = {
  'san jose|la uruca': 'san jose|uruca',
  'tibas|llorente': 'tibas|anselmo llorente',
  'curridabat|curridabat centro': 'curridabat|curridabat',
  'curridabat|ciudad curridabat': 'curridabat|curridabat',
  'desamparados|desamparados centro': 'desamparados|desamparados',
  'desamparados|damas / dos cercas': 'desamparados|damas',
};

// Source CSV has no header. Four 2025 rows contain an extra comma in the
// middle. Read only the fixed leading columns and the three trailing fields.
export function aggregate(csv: string, year: number) {
  const types = categories.map(norm);
  const counts: Snapshot['counts'] = {};
  for (const d of population.districts) {
    counts[officialKey(d.province, d.canton, d.district)] = categories.map(() => 0);
  }
  const months = Array(12).fill(0);
  let throughDecember = false;
  for (const line of csv.trim().split(/\r?\n/)) {
    const fields = line.split(',');
    const [kind, , date] = fields;
    const type = types.indexOf(norm(kind));
    if (fields.length < 11 || fields.length > 12 || type < 0 ||
        !/^\d{4}-(0[1-9]|1[0-2])-[0-3]\d$/.test(date) || !date.startsWith(year + '-')) {
      throw new Error('Esquema o período del CSV del OIJ inesperado');
    }
    months[Number(date.slice(5, 7)) - 1]++;
    if (date === year + '-12-31') throughDecember = true;
    const [province, canton, district] = fields.slice(-3);
    const row = counts[officialKey(province, canton, district)];
    if (row) row[type]++;
  }
  if (!throughDecember || months.some(n => n < 1000) ||
      Object.values(counts).some(row => !row.some(Boolean))) {
    throw new Error('Cobertura anual o territorial incompleta. Conservar el último corte válido.');
  }
  return counts;
}

export function profiles(data: Snapshot) {
  const sources = [catalogue, csvUrl(data.year), population.url, atlas].join(' · ');
  const districts = population.districts.map(d => {
    const counts = data.counts[officialKey(d.province, d.canton, d.district)];
    if (counts?.length !== categories.length || counts.some(n => !Number.isSafeInteger(n) || n < 0)) {
      throw new Error('Corte distrital inválido');
    }
    const total = counts.reduce((a, b) => a + b, 0);
    return { ...d, counts, total, rate: total * 10000 / d.population };
  });
  const values: Record<string, SecurityFields> = {};
  for (const d of districts) {
    const higher = districts.filter(other => other.rate > d.rate).length;
    const equal = districts.filter(other => other.rate === d.rate).length;
    const score = (10 * (higher + equal / 2) / districts.length).toFixed(1);
    const band = Number(score) >= 6.7 ? 'menor' : Number(score) >= 3.4 ? 'media' : 'mayor';
    const detail = [
      [d.district, d.canton, d.province].join(' · '),
      'OIJ ' + data.year + ' · ' + d.total + ' registros · ' + d.rate.toFixed(1).replace('.', ',') + ' por 10.000 habitantes',
      'Población base INEC ' + population.year + ': ' + d.population.toLocaleString('es-CR'),
      categories.map((label, i) => label + ': ' + d.counts[i]).join(' · '),
      'Datos OIJ hasta 31-dic-' + data.year + ' · revisado ' + data.checked,
    ];
    values[districtKey(d.canton, d.district)] = {
      indice_seguridad: score + '/10 · Incidencia ' + band + ' · Índice interno',
      detalle_criminalidad: detail.join('\n'),
      fuente_seguridad: sources,
    };
  }
  const missing = {
    indice_seguridad: 'Datos insuficientes',
    detalle_criminalidad: 'No se pudo identificar un distrito con cobertura a partir de la zona y el cantón. No se asignó puntaje.',
    fuente_seguridad: sources,
  };
  return { year: data.year, checked: data.checked, values, missing, aliases };
}

export function lookup(index: ReturnType<typeof profiles>, zone: string, canton: string) {
  const district = zone.split('(')[0].trim();
  const key = districtKey(canton, district);
  // A canton name alone does not identify its central district.
  if (!district || norm(district) === norm(canton)) return index.missing;
  return index.values[index.aliases[key] || key] || index.missing;
}
