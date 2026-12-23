import { reviews } from './location-review';
import { inCoverage } from './coverage';
import { evidenceSchema, occupation, supportedDeposit } from './listing-facts';
import { eq, inArray, sql } from 'drizzle-orm';
import { securityColumnsFor } from './security-model';
import { getDb } from '@/db';
import { executions, photos, properties, tracking } from '@/db/schema';
import {
  CSV_COLUMNS,
  FULL_EXPORT_COLUMNS,
  LEGACY_CSV_COLUMNS,
  type RawListing,
  type SyncPayload,
} from './types';

function propertyRowToValues(row: Record<string, string>) {
  return {
    idHash: row.id_hash,
    fechaHallazgo: row.fecha_hallazgo || '',
    orquestador: row.orquestador || '',
    zonaExacta: row.zona_exacta || '',
    canton: row.canton || '',
    precioCrc: row.precio_crc || '',
    precioOriginal: row.precio_original || '',
    serviciosIncluidos: row.servicios_incluidos || '',
    deposito: row.deposito || '',
    cuartos: row.cuartos || '',
    banos: row.banos || '',
    privacidadConfirmada: row.privacidad_confirmada || '',
    telefonoContacto: row.telefono_contacto || '',
    nombreContacto: row.nombre_contacto || '',
    portalOrigen: row.portal_origen || '',
    url: row.url || '',
    notasProsContras: row.notas_pros_contras || '',
    score1A10: row.score_1_a_10 || '',
    nivelVerificacion: row.nivel_verificacion || '',
    estadoLlamada: row.estado_llamada || '',
    tipoCoincidencia: row.tipo_coincidencia || 'ESTRICTA',
    porcentajeAjuste: row.porcentaje_ajuste || '100%',
    estadoAnuncio: row.estado_anuncio || 'ACTIVO',
    indiceSeguridad: row.indice_seguridad || '',
    detalleCriminalidad: row.detalle_criminalidad || '',
    fuenteSeguridad: row.fuente_seguridad || '',
    updatedAt: new Date(),
  };
}

export async function getListingsWithTracking(): Promise<RawListing[]> {
  const db = getDb();
  const [propRows, trackRows] = await Promise.all([
    db.select().from(properties),
    db.select().from(tracking),
  ]);

  const trackById = new Map(trackRows.map((t) => [t.idHash, t]));

  return propRows.filter(p => inCoverage(p.zonaExacta, p.canton)).map((p) => {
    const t = trackById.get(p.idHash);
    const favLuis = t ? t.favoritoLuis : false;
    const favBrenda = t ? t.favoritoBrenda : false;
    // Always the audited verdict of the deployed model, whatever the row stored.
    const sec = securityColumnsFor(p.zonaExacta, p.canton, new Date(), p.idHash);
    return {
      id_hash: p.idHash,
      fecha_hallazgo: p.fechaHallazgo,
      orquestador: p.orquestador,
      zona_exacta: reviews[p.idHash]?.label ?? p.zonaExacta,
      canton: p.canton,
      precio_crc: p.precioCrc,
      precio_original: p.precioOriginal,
      servicios_incluidos: p.serviciosIncluidos,
      deposito: supportedDeposit(p.deposito, p.precioCrc, p.evidenciaDeposito),
      condiciones_ocupacion: p.condicionesOcupacion || occupation(p.notasProsContras || ''),
      fecha_publicacion: String(p.fechaPublicacion ?? ''),
      evidencia_deposito: String(p.evidenciaDeposito ?? ''),
      maps_url: p.mapsUrl || '',
      revision_estado: String(p.revisionEstado ?? ''),
      revision_motivo: String(p.revisionMotivo ?? ''),
      revision_fecha: String(p.revisionFecha ?? ''),
      revision_fallos: String(p.revisionFallos ?? ''),

      cuartos: p.cuartos,
      banos: p.banos,
      privacidad_confirmada: p.privacidadConfirmada,
      telefono_contacto: p.telefonoContacto,
      nombre_contacto: p.nombreContacto,
      portal_origen: p.portalOrigen,
      url: p.url,
      notas_pros_contras: p.notasProsContras,
      score_1_a_10: p.score1A10,
      nivel_verificacion: p.nivelVerificacion,
      estado_llamada: t?.estadoLlamada || p.estadoLlamada,
      tipo_coincidencia: p.tipoCoincidencia,
      porcentaje_ajuste: p.porcentajeAjuste,
      estado_anuncio: p.estadoAnuncio,
      indice_seguridad: sec.indice_seguridad,
      detalle_criminalidad: sec.detalle_criminalidad,
      fuente_seguridad: sec.fuente_seguridad,
      favorito: favLuis || favBrenda ? 'SI' : 'NO',
      favorito_luis: favLuis ? 'SI' : 'NO',
      favorito_brenda: favBrenda ? 'SI' : 'NO',
      nota_luis: t?.notaLuis || '',
      nota_brenda: t?.notaBrenda || '',
    };
  });
}

export function listingsToMatrix(listings: RawListing[]): string[][] {
  return [
    [...FULL_EXPORT_COLUMNS],
    ...listings.map((item) => FULL_EXPORT_COLUMNS.map((col) => item[col] ?? '')),
  ];
}

export async function getPhotosMap(): Promise<Record<string, string[]>> {
  const db = getDb();
  const [rows, catalog] = await Promise.all([
    db.select().from(photos),
    db.select({ id: properties.idHash, zone: properties.zonaExacta, canton: properties.canton }).from(properties),
  ]);
  const allowed = new Set(catalog.filter(p => inCoverage(p.zone, p.canton)).map(p => p.id));
  const grouped = new Map<string, Array<{ url: string; orden: number; manual: boolean }>>();

  for (const r of rows) {
    if (!allowed.has(r.idHash)) continue;
    let validUrl = '';
    try {
      const parsed = new URL(r.urlFoto);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        validUrl = parsed.href;
      }
    } catch {
      continue;
    }
    if (!r.idHash || !validUrl) continue;
    const list = grouped.get(r.idHash) || [];
    list.push({
      url: validUrl,
      orden: Number.isFinite(r.orden) ? r.orden : 999,
      manual: r.origen.trim().toLowerCase() === 'manual',
    });
    grouped.set(r.idHash, list);
  }

  const out: Record<string, string[]> = {};
  for (const [id, items] of grouped) {
    items.sort((a, b) => Number(b.manual) - Number(a.manual) || a.orden - b.orden);
    out[id] = [...new Set(items.map((x) => x.url))].slice(0, 20);
  }
  return out;
}

export async function syncCatalog(payload: SyncPayload): Promise<{
  updated: number;
  photosUpdated: number;
  outsideCoverage: number;
}> {
  const db = getDb();
  const table = payload.rows;
  if (!Array.isArray(table) || table.length < 2) {
    throw new Error('Selecciona el maestro completo con propiedades válidas.');
  }

  const header = table[0].map((h) => String(h ?? '').trim());
  const isLegacy = JSON.stringify(header) === JSON.stringify(LEGACY_CSV_COLUMNS);
  const isCurrent = JSON.stringify(header) === JSON.stringify(CSV_COLUMNS);
  if (!isLegacy && !isCurrent) {
    throw new Error('Las columnas no coinciden con las 20 o 26 columnas oficiales.');
  }

  const ignored = new Set<string>();
  const seenIds = new Set<string>();
  const propValues = table.slice(1).flatMap((rawArr) => {
    const arr = rawArr.map((v) => String(v ?? ''));
    const padded = isLegacy && arr.length === 20
      ? [...arr, 'ESTRICTA', '100%', 'ACTIVO', '', '', '']
      : arr;

    if (padded.length !== CSV_COLUMNS.length) {
      throw new Error('Hay una fila incompleta en el payload.');
    }
    const idHash = padded[0].trim();
    if (!idHash || seenIds.has(idHash) || /^[=+@-]/.test(idHash)) {
      throw new Error(`Identificador inválido o repetido: ${idHash}`);
    }
    seenIds.add(idHash);

    const record: Record<string, string> = {};
    CSV_COLUMNS.forEach((col, i) => {
      record[col] = i === 0 ? idHash : padded[i];
    });
    if (!inCoverage(record.zona_exacta, record.canton)) {
      ignored.add(idHash);
      return [];
    }
    // Recompute even for legacy uploads, so stale CSV values cannot restore old scores.
    Object.assign(record, securityColumnsFor(record.zona_exacta, record.canton, new Date(), idHash));
    const facts = evidenceSchema.parse(payload.evidencia?.[idHash] ?? {});
    return {
      ...propertyRowToValues(record),
      fechaPublicacion: facts.fecha_publicacion ?? '',
      evidenciaDeposito: facts.evidencia_deposito ?? '',
      condicionesOcupacion: facts.condiciones_ocupacion ?? '',
    };
  });

  const batchSize = 50;
  for (let i = 0; i < propValues.length; i += batchSize) {
    const batch = propValues.slice(i, i + batchSize);
    await db
      .insert(properties)
      .values(batch)
      .onConflictDoUpdate({
        target: properties.idHash,
        set: {
          fechaHallazgo: sql`excluded.fecha_hallazgo`,
          orquestador: sql`excluded.orquestador`,
          zonaExacta: sql`excluded.zona_exacta`,
          canton: sql`excluded.canton`,
          precioCrc: sql`excluded.precio_crc`,
          precioOriginal: sql`excluded.precio_original`,
          serviciosIncluidos: sql`excluded.servicios_incluidos`,
          deposito: sql`CASE WHEN properties.url = excluded.url
            AND properties.evidencia_deposito <> '' AND excluded.evidencia_deposito = ''
            AND properties.precio_crc = excluded.precio_crc THEN properties.deposito ELSE excluded.deposito END`,
          cuartos: sql`excluded.cuartos`,
          banos: sql`excluded.banos`,
          privacidadConfirmada: sql`excluded.privacidad_confirmada`,
          telefonoContacto: sql`excluded.telefono_contacto`,
          nombreContacto: sql`excluded.nombre_contacto`,
          portalOrigen: sql`excluded.portal_origen`,
          url: sql`excluded.url`,
          notasProsContras: sql`excluded.notas_pros_contras`,
          score1A10: sql`excluded.score_1_a_10`,
          nivelVerificacion: sql`excluded.nivel_verificacion`,
          estadoLlamada: sql`excluded.estado_llamada`,
          tipoCoincidencia: sql`excluded.tipo_coincidencia`,
          porcentajeAjuste: sql`excluded.porcentaje_ajuste`,
          estadoAnuncio: sql`CASE WHEN properties.url = excluded.url
            AND (properties.revision_estado = 'BAJA' OR properties.estado_anuncio ILIKE 'INACTIVO%')
            THEN properties.estado_anuncio ELSE excluded.estado_anuncio END`,
          fechaPublicacion: sql`CASE WHEN properties.url = excluded.url THEN COALESCE(NULLIF(excluded.fecha_publicacion, ''), properties.fecha_publicacion) ELSE excluded.fecha_publicacion END`,
          evidenciaDeposito: sql`CASE WHEN properties.url = excluded.url THEN COALESCE(NULLIF(excluded.evidencia_deposito, ''), properties.evidencia_deposito) ELSE excluded.evidencia_deposito END`,
          condicionesOcupacion: sql`CASE WHEN properties.url = excluded.url THEN COALESCE(NULLIF(excluded.condiciones_ocupacion, ''), properties.condiciones_ocupacion) ELSE excluded.condiciones_ocupacion END`,
          mapsUrl: sql`CASE WHEN properties.url = excluded.url THEN properties.maps_url ELSE '' END`,
          revisionEstado: sql`CASE WHEN properties.url = excluded.url THEN properties.revision_estado ELSE excluded.revision_estado END`,
          revisionMotivo: sql`CASE WHEN properties.url = excluded.url THEN properties.revision_motivo ELSE excluded.revision_motivo END`,
          revisionFecha: sql`CASE WHEN properties.url = excluded.url THEN properties.revision_fecha ELSE excluded.revision_fecha END`,
          revisionFallos: sql`CASE WHEN properties.url = excluded.url THEN properties.revision_fallos ELSE excluded.revision_fallos END`,

          indiceSeguridad: sql`excluded.indice_seguridad`,
          detalleCriminalidad: sql`excluded.detalle_criminalidad`,
          fuenteSeguridad: sql`excluded.fuente_seguridad`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }

  let photosUpdated = 0;
  const rawPhotos = payload.fotos;
  if (Array.isArray(rawPhotos) && rawPhotos.length > 1) {
    const photoHeader = rawPhotos[0].map((h) => String(h ?? '').trim());
    const expectedPhotoHeader = [
      'id_hash',
      'orden',
      'url_foto',
      'origen',
      'fecha_verificacion',
    ];
    if (JSON.stringify(photoHeader) === JSON.stringify(expectedPhotoHeader)) {
      const validPhotos = rawPhotos
        .slice(1)
        .map((r) => ({
          idHash: String(r[0] ?? '').trim(),
          orden: Number(r[1]),
          urlFoto: String(r[2] ?? '').trim(),
          origen: String(r[3] ?? '').trim(),
          fechaVerificacion: String(r[4] ?? '').trim(),
        }))
        .filter(
          (p) =>
            p.idHash && seenIds.has(p.idHash) && !ignored.has(p.idHash) &&
            Number.isInteger(p.orden) &&
            p.orden >= 0 &&
            /^https:\/\/[^\s@/]+\//i.test(p.urlFoto)
        );

      // Remove non-manual rows only for IDs being refreshed, preserving manual uploads.
      const incomingIds = [...new Set(validPhotos.map((p) => p.idHash))];
      for (let i = 0; i < incomingIds.length; i += 100) {
        const idBatch = incomingIds.slice(i, i + 100);
        await db
          .delete(photos)
          .where(
            sql`${inArray(photos.idHash, idBatch)} AND LOWER(${photos.origen}) <> 'manual'`
          );
      }

      for (let i = 0; i < validPhotos.length; i += 100) {
        const batch = validPhotos.slice(i, i + 100);
        await db
          .insert(photos)
          .values(batch)
          .onConflictDoUpdate({
            target: [photos.idHash, photos.urlFoto],
            set: {
              orden: sql`CASE WHEN LOWER(${photos.origen}) = 'manual' THEN ${photos.orden} ELSE excluded.orden END`,
              origen: sql`CASE WHEN LOWER(${photos.origen}) = 'manual' THEN ${photos.origen} ELSE excluded.origen END`,
              fechaVerificacion: sql`CASE WHEN LOWER(${photos.origen}) = 'manual' THEN ${photos.fechaVerificacion} ELSE excluded.fecha_verificacion END`,
            },
          });
      }
      photosUpdated = validPhotos.length;
    }
  }

  await db.insert(executions).values({
    source: payload.agente?.startsWith('security:') ? 'AGY' : payload.agente || 'AGY',
    detail: `${propValues.length} propiedades, ${photosUpdated} fotos`,
  });

  return { updated: propValues.length, photosUpdated, outsideCoverage: ignored.size };
}

export async function propertyExists(idHash: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select({ zone: properties.zonaExacta, canton: properties.canton })
    .from(properties)
    .where(eq(properties.idHash, idHash))
    .limit(1);
  return rows.length > 0 && inCoverage(rows[0].zone, rows[0].canton);
}
