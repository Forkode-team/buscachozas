import { portalMap } from './maps';
import { inCoverage } from './coverage';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { executions, properties, tracking } from '@/db/schema';
import { getCostaRicaDateIso } from './parser';
import type { WeeklyReportItem } from './types';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const DEAD_PATTERNS: RegExp[] = [
  /\b(?:este|el)?\s*anuncio\s+(?:esta\s+)?(?:desactivado|inactivo|pausado|vencido|expirado|eliminado|suspendido)\b/,
  /\b(?:este|el)?\s*anuncio\s+(?:ya\s+)?no\s+esta\s+disponible\b/,
  /\banuncio\s+no\s+disponible\b/,
  /\b(?:esta\s+propiedad|la\s+publicacion)\s+(?:ya\s+)?no\s+(?:esta\s+disponible|existe)\b/,
];

export function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
  const body = html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const text = `${title} ${body.slice(0, 12000)}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return { title, text };
}

export type Review = { status: 'BAJA' | 'REVISAR' | 'FICHA'; reason: string; map?: string };
const pending = (reason: string): Review => ({ status: 'REVISAR', reason });
const dead = (reason: string): Review => ({ status: 'BAJA', reason });

export function classifyListing(url: string, status: number, html: string, finalUrl = url): Review {
  if (status === 404 || status === 410) return dead(`HTTP ${status}`);
  if (status !== 200) return pending(`HTTP ${status}`);
  const { text, title } = stripHtmlToText(html);
  const path = new URL(finalUrl).pathname;
  if (/^\/$|\/bienes-raices-alquiler-(apartamentos|casas)\/?$|^\/alquileres(\/|$)/i.test(path)
      || /^(apartamentos|casas) costa rica \| alquiler de/i.test(title)) {
    return pending('Redirección o página de categoría');
  }
  if (/captcha|just a moment|access denied|verifica que eres humano/i.test(title)) return pending('Acceso bloqueado');
  if (DEAD_PATTERNS.some(rx => rx.test(text))) return dead('Anuncio desactivado/no disponible');
  if (!/apartamento|casa|alquiler|habitaciones|dormitorios/.test(text)
      || !/(?:[₡¢$]|crc|usd)\s*\d|\d[., ]?\d{3}\b|\d+\s*(?:mil|colones)/.test(text)) {
    return pending('No se pudo reconocer la ficha');
  }
  return { status: 'FICHA', reason: '' };
}

const portals = new Set(['anuntico.com','mercadotop.cr','encuentra24.com','alquilacr.com','chozi.com','casa506.com','terranovacr.com']);
export async function checkListing(url: string, fetchFn: typeof fetch = fetch): Promise<Review> {
  try {
    const signal = AbortSignal.timeout(8000);
    let target = new URL(url);
    for (let step = 0; step < 5; step++) {
      if (target.protocol !== 'https:' || target.port || target.username || target.password ||
          !portals.has(target.hostname.replace(/^www\./, ''))) return pending('Portal pendiente de comprobación');
      const resp = await fetchFn(target.href, {
        redirect: 'manual', signal, cache: 'no-store',
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      });
      const location = resp.headers.get('location');
      if (resp.status >= 300 && resp.status < 400 && location) {
        await resp.body?.cancel();
        target = new URL(location, target);
        continue;
      }
      if (resp.status !== 200) {
        await resp.body?.cancel();
        return classifyListing(url, resp.status, '', target.href);
      }
      const html = (await resp.text()).slice(0, 1500000);
      const review = classifyListing(url, resp.status, html, target.href);
      if (review.status === 'FICHA') review.map = portalMap(html);
      return review;
    }
    return pending('Demasiadas redirecciones');
  } catch {
    return pending('Error de red o tiempo agotado');
  }
}

export async function revalidateActiveListings(fetchFn: typeof fetch = fetch, budget = 41000) {
  const deadline = Date.now() + budget;
  const db = getDb();
  const [rows, favorites] = await Promise.all([
    db.select().from(properties).orderBy(properties.revisionFecha, properties.idHash),
    db.select({ id: tracking.idHash }).from(tracking)
      .where(sql`${tracking.favoritoLuis} OR ${tracking.favoritoBrenda}`),
  ]);
  const today = getCostaRicaDateIso();
  const active = rows.filter(p => inCoverage(p.zonaExacta, p.canton) && !/^INACTIVO/i.test(p.estadoAnuncio)
    && (!p.revisionFecha || getCostaRicaDateIso(new Date(p.revisionFecha)) !== today));
  const bajas: WeeklyReportItem[] = [];
  let checked = 0, pendingCount = 0;
  // Oldest first. Each batch commits atomically. A duplicate run cannot repeat a transition.
  for (let i = 0; i < active.length && Date.now() < deadline; i += 12) {
    const batch = active.slice(i, i + 12);
    const checks = await Promise.all(batch.map(async p => ({
      id: p.idHash, url: p.url, previous: p.revisionFecha, prior: p.estadoAnuncio,
      ...await checkListing(p.url, fetchFn),
    })));
    const at = new Date().toISOString();
    const result = await db.execute(sql`
      UPDATE properties AS p SET revision_estado = d.status, revision_fecha = ${at}, revision_motivo = d.reason,
        maps_url = CASE WHEN d.status = 'FICHA' THEN COALESCE(d.map, '') ELSE p.maps_url END,
        revision_fallos = CASE WHEN d.status = 'REVISAR' THEN p.revision_fallos + 1 ELSE 0 END,
        estado_anuncio = CASE WHEN d.status = 'BAJA' THEN 'INACTIVO (' || ${today} || ': ' || d.reason || ')' ELSE p.estado_anuncio END,
        updated_at = now()
      FROM jsonb_to_recordset(${JSON.stringify(checks)}::jsonb)
        AS d(id text, url text, previous text, prior text, status text, reason text, map text)
      WHERE p.id_hash = d.id AND p.url = d.url AND p.revision_fecha = d.previous AND p.estado_anuncio = d.prior
      RETURNING p.id_hash
    `);
    const saved = new Set(result.rows.map(x => x.id_hash));
    for (const [idx, check] of checks.entries()) {
      if (!saved.has(check.id)) continue;
      checked++;
      if (check.status === 'REVISAR') pendingCount++;
      const p = batch[idx];
      if (check.status === 'BAJA') bajas.push({
        id_hash: p.idHash, zona_exacta: p.zonaExacta, precio_crc: p.precioCrc,
        portal_origen: p.portalOrigen, favorita: favorites.some(f => f.id === check.id),
        motivo: check.reason, url: p.url,
      });
    }
  }
  const remaining = active.length - checked;
  if (checked) await db.insert(executions).values({
    source: 'Vigencia-Vercel-Cron',
    detail: JSON.stringify({ checked, bajas: bajas.length, pendingCount, remaining }),
  });
  return { checked, bajas, pendingCount, remaining };
}
