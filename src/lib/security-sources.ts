import { createHash } from 'node:crypto';
import population from './population.json';
import { aggregate, atlas, catalogue, csvUrl, type Snapshot } from './security';

const metadata = 'https://datosabiertospj.poder-judicial.go.cr/api/3/action/package_show?id=estadisticas-policiales';
const digest = (bytes: ArrayBuffer) => createHash('sha256').update(new Uint8Array(bytes)).digest('hex');

async function read(url: string) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(new URL(url).hostname + ' HTTP ' + res.status);
  return res;
}

export async function downloadSnapshot(year: number): Promise<Snapshot> {
  const [catalog, map, book, info, csv] = await Promise.all([
    read(catalogue).then(r => r.text()),
    read(atlas).then(r => r.text()),
    read(population.url).then(r => r.arrayBuffer()),
    read(metadata).then(r => r.json()),
    read(csvUrl(year)).then(r => r.arrayBuffer()),
  ]);
  if (!/Estadísticas Policiales/i.test(catalog) || !/Atlas de Incidencia/i.test(map) ||
      !info.result?.resources?.some((item: { url: string }) => item.url === csvUrl(year))) {
    throw new Error('Revisar enlaces y catálogo oficial antes de publicar un nuevo corte');
  }
  if (digest(book) !== population.sha256) {
    throw new Error('El libro del INEC cambió. Revisar denominadores antes de reemplazar el corte.');
  }
  return {
    year, checked: new Date().toISOString().slice(0, 10), digest: digest(csv),
    counts: aggregate(new TextDecoder('windows-1252').decode(csv), year),
  };
}
