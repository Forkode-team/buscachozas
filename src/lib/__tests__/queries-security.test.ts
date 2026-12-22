import { describe, expect, it, vi } from 'vitest';
import { properties } from '@/db/schema';

const stored = {
  idHash: 'abc', fechaHallazgo: '', orquestador: '', zonaExacta: 'Tirrases', canton: 'Curridabat',
  precioCrc: '', precioOriginal: '', serviciosIncluidos: '', deposito: '', cuartos: '', banos: '',
  privacidadConfirmada: '', telefonoContacto: '', nombreContacto: '', portalOrigen: '', url: '',
  notasProsContras: '', score1A10: '', nivelVerificacion: '', estadoLlamada: '',
  tipoCoincidencia: 'ESTRICTA', porcentajeAjuste: '100%', estadoAnuncio: 'ACTIVO',
  // What the old index stored for this district.
  indiceSeguridad: '8.3/10 · Incidencia menor · Índice interno',
  detalleCriminalidad: 'Homicidios: 11', fuenteSeguridad: 'OIJ 2025',
};

vi.mock('@/db', () => ({
  getDb: () => ({
    select: () => ({ from: (t: unknown) => Promise.resolve(t === properties ? [stored] : []) }),
  }),
}));

describe('Lectura de propiedades', () => {
  it('reemplaza el índice guardado por el veredicto auditado (JSON, CSV y app)', async () => {
    const { getListingsWithTracking } = await import('../queries');
    const [row] = await getListingsWithTracking();
    expect(row.indice_seguridad).not.toContain('/10');
    expect(row.indice_seguridad).toMatch(/^(Precaución alta|Intermedia|Sin evidencia suficiente)/);
    expect(row.fuente_seguridad).toContain('Modelo auditado C2');
  });
});
