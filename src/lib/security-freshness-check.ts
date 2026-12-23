import { createHash } from 'node:crypto';
import huella from './security-model-huella.json';
import { getDistrict, type DimKey } from './security-model';
import type { CountChange, FreshnessReport } from './security-freshness';

/**
 * Server-only: downloads the OIJ yearly CSVs and recounts, with the exact
 * rules of research/security-audit/src/panel.py, the cases per district and
 * dimension inside the model window. Any difference with the counts the model
 * used means the OIJ revised its data; complete months after the window mean
 * the model can be updated.
 */

type Fingerprint = {
  version: string;
  ventana: { desde: string; hasta: string };
  n: Record<string, Record<DimKey, number>>;
  archivos: Record<string, { url: string; sha256: string; bytes: number; last_modified: string }>;
  nacional: Record<DimKey, number>;
  nombres_oij: Record<string, string[]>;
  subvictimas: { peaton: string[]; moto: string[] };
};

const H = huella as unknown as Fingerprint;
const DIMS: DimKey[] = ['hom', 'asalto_p', 'peaton', 'vivienda', 'vehiculo', 'moto'];
const MOTOS = new Set(H.subvictimas.moto);
const STREET = new Set(H.subvictimas.peaton);
const VEHICLE = new Set(['ROBO DE VEHICULO', 'TACHA DE VEHICULO']);

const norm = (v: string): string =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean).join(' ');

const ym = (s: string): number => {
  const [y, m] = s.split('-').map(Number);
  return y * 12 + m - 1;
};
const ymText = (n: number): string => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;

export const csvUrl = (year: number): string =>
  H.archivos[String(year)]?.url ??
  `https://pjcrdatosabiertos.blob.core.windows.net/datosabiertos/PJCROD_POLICIALES_V1/PJCROD_POLICIALES_V1-${year}.csv`;

export interface Recount {
  districts: Record<string, Record<DimKey, number>>;
  national: Record<DimKey, number>;
  maxDate: string | null;
}

/** Recount one or more decoded CSV texts (no header, 11 or 12 fields). */
export function recount(texts: string[], from = H.ventana.desde, to = H.ventana.hasta): Recount {
  const byName = new Map<string, string>();
  for (const [key, names] of Object.entries(H.nombres_oij)) for (const n of names) byName.set(n, key);
  const zero = () => Object.fromEntries(DIMS.map((d) => [d, 0])) as Record<DimKey, number>;
  const districts: Record<string, Record<DimKey, number>> = {};
  for (const key of Object.keys(H.nombres_oij)) districts[key] = zero();
  const national = zero();
  const lo = ym(from);
  const hi = ym(to);
  let maxDate: string | null = null;

  for (const text of texts) {
    for (const line of text.trim().split(/\r\n|\n|\r/)) {
      const f = line.split(',');
      if (f.length < 9) continue;
      const fecha = f[2].trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue;
      if (!maxDate || fecha > maxDate) maxDate = fecha;
      const t = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1;
      if (t < lo || t > hi) continue;
      const delito = f[0].trim();
      const victima = f[3].trim();
      const sub = f[4].trim();
      const vehicle = VEHICLE.has(delito);
      const hits: Record<DimKey, boolean> = {
        hom: delito === 'HOMICIDIO',
        asalto_p: delito === 'ASALTO' && victima === 'PERSONA',
        peaton: (delito === 'ASALTO' || delito === 'HURTO') && STREET.has(sub),
        vivienda: victima === 'VIVIENDA',
        vehiculo: vehicle,
        moto: vehicle && MOTOS.has(sub),
      };
      const [p, c, d] = f.slice(-3).map((x) => norm(x.trim()));
      const key = byName.get(`${p}|${c}|${d}`);
      for (const dim of DIMS) {
        if (!hits[dim]) continue;
        national[dim]++;
        if (key) districts[key][dim]++;
      }
    }
  }
  return { districts, national, maxDate };
}

/** Last month fully covered by the data: the month of maxDate if it ends there, otherwise the previous one. */
export function lastCompleteMonth(maxDate: string | null): string | null {
  if (!maxDate) return null;
  const [y, m, d] = maxDate.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const t = y * 12 + m - 1 - (d === lastDay ? 0 : 1);
  return ymText(t);
}

export function compare(
  rc: Recount,
  files: FreshnessReport['archivos'],
  now = new Date()
): FreshnessReport {
  const cambios: CountChange[] = [];
  for (const [key, dims] of Object.entries(H.n)) {
    for (const dim of DIMS) {
      const antes = dims[dim];
      const ahora = rc.districts[key]?.[dim] ?? 0;
      if (antes !== ahora) cambios.push({ key, distrito: getDistrict(key)?.distrito ?? key, dim, antes, ahora });
    }
  }
  const nacional = DIMS.filter((d) => H.nacional[d] !== rc.national[d]).map((dim) => ({
    dim,
    antes: H.nacional[dim],
    ahora: rc.national[dim],
  }));
  const last = lastCompleteMonth(rc.maxDate);
  const mesesNuevos = last ? Math.max(0, ym(last) - ym(H.ventana.hasta)) : 0;
  const revised = cambios.length > 0 || nacional.length > 0;
  return {
    version: 1,
    checkedAt: now.toISOString(),
    modelVersion: H.version,
    windowTo: H.ventana.hasta,
    status: revised ? 'revisado' : mesesNuevos > 0 ? 'datos_nuevos' : 'al_dia',
    fechaMax: rc.maxDate,
    ultimoMesCompleto: last,
    mesesNuevos,
    cambios,
    nacional,
    archivos: files,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function download(url: string, optional: boolean, fetchImpl: typeof fetch, retryMs: number) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(retryMs);
    try {
      const res = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
      if (optional && res.status === 404) return null;
      if (!res.ok) throw new Error(`${new URL(url).hostname} HTTP ${res.status}`);
      return { bytes: await res.arrayBuffer(), lastModified: res.headers.get('last-modified') };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Downloads the window years plus every later year up to `now` (a new year's
 * file may not exist yet: 404 is fine there) and compares with the model.
 */
export async function checkSecurityFreshness(
  now = new Date(),
  fetchImpl: typeof fetch = fetch,
  retryMs = 3000
): Promise<FreshnessReport> {
  const first = Number(H.ventana.desde.slice(0, 4));
  const windowLast = Number(H.ventana.hasta.slice(0, 4));
  const current = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(now)
  );
  const years: number[] = [];
  for (let y = first; y <= Math.max(windowLast, current); y++) years.push(y);

  const results = await Promise.all(
    years.map((y) => download(csvUrl(y), y > windowLast, fetchImpl, retryMs).then((r) => ({ y, r })))
  );
  const decoder = new TextDecoder('windows-1252');
  const texts: string[] = [];
  const files: FreshnessReport['archivos'] = [];
  for (const { y, r } of results) {
    if (!r) continue;
    const sha256 = createHash('sha256').update(new Uint8Array(r.bytes)).digest('hex');
    texts.push(decoder.decode(r.bytes));
    files.push({
      year: y,
      sha256,
      bytes: r.bytes.byteLength,
      lastModified: r.lastModified,
      cambiado: H.archivos[String(y)] ? H.archivos[String(y)].sha256 !== sha256 : true,
    });
  }
  const rc = recount(texts);
  if (rc.maxDate === null || Object.values(rc.national).every((v) => v === 0)) {
    throw new Error('Los CSV del OIJ no traen registros válidos en la ventana del modelo.');
  }
  return compare(rc, files, now);
}
