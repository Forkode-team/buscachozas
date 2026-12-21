import { eq } from 'drizzle-orm';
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

export function classifyDeadListing(
  url: string,
  status: number,
  html: string,
  finalUrl = url
): string {
  if (status === 404 || status === 410 || status >= 500) {
    return `HTTP ${status}`;
  }
  if (status === 401 || status === 403 || status === 429) {
    return '';
  }

  try {
    const origParsed = new URL(url);
    const finalParsed = new URL(finalUrl);
    if (
      origParsed.hostname.includes('encuentra24.com') &&
      /\/bienes-raices-alquiler-(?:apartamentos|casas)\/?$/i.test(finalParsed.pathname)
    ) {
      return `Redirección genérica (${finalParsed.pathname})`;
    }
  } catch {
    // ignore URL parse error
  }

  const parsed = stripHtmlToText(html);
  const normTitle = parsed.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    url.includes('encuentra24.com') &&
    (normTitle.startsWith('apartamentos costa rica | alquiler de apartamentos en costa rica') ||
      normTitle.startsWith('casas costa rica | alquiler de casas en costa rica'))
  ) {
    return 'Título genérico Encuentra24';
  }

  for (const rx of DEAD_PATTERNS) {
    if (rx.test(parsed.text)) {
      return 'Anuncio desactivado/no disponible';
    }
  }

  return '';
}

export async function checkUrlDead(
  url: string,
  fetchFn: typeof fetch = fetch
): Promise<string> {
  try {
    const resp = await fetchFn(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });
    if (resp.status === 404 || resp.status === 410 || resp.status >= 500) {
      return `HTTP ${resp.status}`;
    }
    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      return '';
    }
    const html = (await resp.text()).slice(0, 200000);
    return classifyDeadListing(url, resp.status, html, resp.url || url);
  } catch {
    return '';
  }
}

export async function revalidateActiveListings(): Promise<{
  checked: number;
  bajas: WeeklyReportItem[];
}> {
  const db = getDb();
  const [allProps, allTracking] = await Promise.all([
    db.select().from(properties),
    db.select().from(tracking),
  ]);

  const favSet = new Set(
    allTracking
      .filter((t) => t.favoritoLuis || t.favoritoBrenda)
      .map((t) => t.idHash)
  );

  const active = allProps.filter((p) => {
    const status = (p.estadoAnuncio || 'ACTIVO').toUpperCase();
    return !status.startsWith('INACTIVO') && p.url.startsWith('http');
  });

  const today = getCostaRicaDateIso();
  const bajas: WeeklyReportItem[] = [];
  const batchSize = 12;

  for (let i = 0; i < active.length; i += batchSize) {
    const batch = active.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (row) => ({
        row,
        motivo: await checkUrlDead(row.url),
      }))
    );

    for (const { row, motivo } of results) {
      if (motivo) {
        const nuevoEstado = `INACTIVO (${today}: ${motivo})`;
        await db
          .update(properties)
          .set({ estadoAnuncio: nuevoEstado, updatedAt: new Date() })
          .where(eq(properties.idHash, row.idHash));
        bajas.push({
          id_hash: row.idHash,
          zona_exacta: row.zonaExacta,
          precio_crc: row.precioCrc,
          portal_origen: row.portalOrigen,
          favorita: favSet.has(row.idHash),
          motivo,
          url: row.url,
        });
      }
    }
  }

  if (bajas.length > 0) {
    await db.insert(executions).values({
      source: 'Vigencia-Vercel-Cron',
      detail: `${bajas.length} bajas de ${active.length} activas`,
    });
  }

  return { checked: active.length, bajas };
}
