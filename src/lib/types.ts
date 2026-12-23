import type { SecurityAssessment } from './security-model';

export const CSV_COLUMNS = [
  'id_hash',
  'fecha_hallazgo',
  'orquestador',
  'zona_exacta',
  'canton',
  'precio_crc',
  'precio_original',
  'servicios_incluidos',
  'deposito',
  'cuartos',
  'banos',
  'privacidad_confirmada',
  'telefono_contacto',
  'nombre_contacto',
  'portal_origen',
  'url',
  'notas_pros_contras',
  'score_1_a_10',
  'nivel_verificacion',
  'estado_llamada',
  'tipo_coincidencia',
  'porcentaje_ajuste',
  'estado_anuncio',
  'indice_seguridad',
  'detalle_criminalidad',
  'fuente_seguridad',
] as const;

export const LEGACY_CSV_COLUMNS = CSV_COLUMNS.slice(0, 20);

export const PAIR_COLUMNS = [
  'favorito',
  'favorito_luis',
  'favorito_brenda',
  'nota_luis',
  'nota_brenda',
] as const;

export const REVIEW_COLUMNS = ['fecha_publicacion', 'evidencia_deposito', 'condiciones_ocupacion',
  'revision_estado', 'revision_motivo', 'revision_fecha', 'revision_fallos', 'maps_url'] as const;

export const FULL_EXPORT_COLUMNS = [...CSV_COLUMNS, ...PAIR_COLUMNS] as const;

export const CALL_STATES = [
  'Pendiente',
  'Llamado',
  'Sin respuesta',
  'Visita agendada',
  'Descartado',
] as const;

export type CallState = (typeof CALL_STATES)[number];

export const PEOPLE = ['Luis', 'Brenda'] as const;
export type Person = (typeof PEOPLE)[number];

export type CsvColumn = (typeof CSV_COLUMNS)[number];

export type RawListing = Record<string, string> & {
  id_hash: string;
  favorito?: string;
  favorito_luis?: string;
  favorito_brenda?: string;
  nota_luis?: string;
  nota_brenda?: string;
};

export interface ParsedListing {
  raw: RawListing;
  index: number;
  id: string;
  zone: string;
  zones: string[];
  included: boolean;
  privacy: string;
  tel: string[];
  url: string;
  price: number;
  score: number;
  time: number;
  tier: 'ESTRICTA' | 'FLEXIBLE';
  pctFit: string;
  adStatus: string;
  inactive: boolean;
  secStr: string;
  secScore: number;
  secDetail: string;
  secSource: string;
  /** Audited model verdict. The stored 0–10 index (secStr) is no longer shown. */
  security: SecurityAssessment;
  search: string;
  initialState: number;
  favLuis: boolean;
  favBrenda: boolean;
  notaLuis: string;
  notaBrenda: string;
}

export interface TrackingData {
  id_hash: string;
  favorito_luis: boolean;
  favorito_brenda: boolean;
  estado_llamada: string;
  nota_luis: string;
  nota_brenda: string;
  updated_by: string;
  updated_at: string;
}

export interface WeeklyReportItem {
  id_hash?: string;
  zona_exacta?: string;
  precio_crc?: string | number;
  portal_origen?: string;
  telefono_contacto?: string;
  indice_seguridad?: string;
  canton?: string;
  porcentaje_ajuste?: string;
  favorita?: boolean;
  motivo?: string;
  url?: string;
}

export interface WeeklySummary {
  nuevas_estrictas?: WeeklyReportItem[];
  nuevas_flexibles?: WeeklyReportItem[];
  bajas_detectadas?: WeeklyReportItem[];
  checked_count?: number;
  origen?: string;
}

export interface SyncPayload {
  action?: string;
  syncKey?: string;
  agente?: string;
  notify?: boolean;
  rows?: string[][];
  // Optional metadata keyed by id_hash. Omitted values preserve verified facts for the same URL.
  evidencia?: Record<string, { fecha_publicacion?: string; evidencia_deposito?: string; condiciones_ocupacion?: string }>;
  fotos?: string[][] | null;
  summary?: WeeklySummary;
}
