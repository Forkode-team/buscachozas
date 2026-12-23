import {
  pgTable,
  text,
  integer,
  boolean,
  serial,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const properties = pgTable('properties', {
  idHash: text('id_hash').primaryKey(),
  fechaHallazgo: text('fecha_hallazgo').notNull().default(''),
  orquestador: text('orquestador').notNull().default(''),
  fechaPublicacion: text('fecha_publicacion').notNull().default(''),
  evidenciaDeposito: text('evidencia_deposito').notNull().default(''),
  condicionesOcupacion: text('condiciones_ocupacion').notNull().default(''),
  mapsUrl: text('maps_url').notNull().default(''),
  revisionEstado: text('revision_estado').notNull().default(''),
  revisionMotivo: text('revision_motivo').notNull().default(''),
  revisionFecha: text('revision_fecha').notNull().default(''),
  revisionFallos: integer('revision_fallos').notNull().default(0),
  zonaExacta: text('zona_exacta').notNull().default(''),
  canton: text('canton').notNull().default(''),
  precioCrc: text('precio_crc').notNull().default(''),
  precioOriginal: text('precio_original').notNull().default(''),
  serviciosIncluidos: text('servicios_incluidos').notNull().default(''),
  deposito: text('deposito').notNull().default(''),
  cuartos: text('cuartos').notNull().default(''),
  banos: text('banos').notNull().default(''),
  privacidadConfirmada: text('privacidad_confirmada').notNull().default(''),
  telefonoContacto: text('telefono_contacto').notNull().default(''),
  nombreContacto: text('nombre_contacto').notNull().default(''),
  portalOrigen: text('portal_origen').notNull().default(''),
  url: text('url').notNull().default(''),
  notasProsContras: text('notas_pros_contras').notNull().default(''),
  score1A10: text('score_1_a_10').notNull().default(''),
  nivelVerificacion: text('nivel_verificacion').notNull().default(''),
  estadoLlamada: text('estado_llamada').notNull().default(''),
  tipoCoincidencia: text('tipo_coincidencia').notNull().default('ESTRICTA'),
  porcentajeAjuste: text('porcentaje_ajuste').notNull().default('100%'),
  estadoAnuncio: text('estado_anuncio').notNull().default('ACTIVO'),
  indiceSeguridad: text('indice_seguridad').notNull().default(''),
  detalleCriminalidad: text('detalle_criminalidad').notNull().default(''),
  fuenteSeguridad: text('fuente_seguridad').notNull().default(''),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

// NO ON DELETE CASCADE so couple favorites/notes survive any catalog sync.
export const tracking = pgTable('tracking', {
  idHash: text('id_hash').primaryKey(),
  favoritoLuis: boolean('favorito_luis').notNull().default(false),
  favoritoBrenda: boolean('favorito_brenda').notNull().default(false),
  estadoLlamada: text('estado_llamada').notNull().default(''),
  notaLuis: text('nota_luis').notNull().default(''),
  notaBrenda: text('nota_brenda').notNull().default(''),
  updatedBy: text('updated_by').notNull().default('Luis'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const photos = pgTable(
  'photos',
  {
    id: serial('id').primaryKey(),
    idHash: text('id_hash').notNull(),
    orden: integer('orden').notNull().default(999),
    urlFoto: text('url_foto').notNull(),
    origen: text('origen').notNull().default(''),
    fechaVerificacion: text('fecha_verificacion').notNull().default(''),
  },
  (table) => [
    uniqueIndex('photos_id_hash_url_foto_idx').on(table.idHash, table.urlFoto),
  ]
);

export const executions = pgTable('executions', {
  id: serial('id').primaryKey(),
  executedAt: timestamp('executed_at').notNull().defaultNow(),
  source: text('source').notNull(),
  detail: text('detail').notNull(),
});
