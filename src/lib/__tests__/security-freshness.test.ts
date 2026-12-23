import { afterEach, describe, expect, it, vi } from 'vitest';
import huella from '../security-model-huella.json';
import { MODEL_META, type DimKey } from '../security-model';
import {
  changesFor,
  freshnessNotice,
  type FreshnessReport,
} from '../security-freshness';
import {
  checkSecurityFreshness,
  compare,
  lastCompleteMonth,
  recount,
  type Recount,
} from '../security-freshness-check';
import { failedReport, freshnessSignature, shouldNotify } from '../security-freshness-store';
import { buildSecurityFreshnessHtml } from '../mailer';

const NOW = new Date('2026-12-22T13:00:00Z');
const DIMS: DimKey[] = ['hom', 'asalto_p', 'peaton', 'vivienda', 'vehiculo', 'moto'];

/** A recount identical to what the audited model used. */
function sameAsModel(maxDate = '2026-10-08'): Recount {
  return {
    districts: structuredClone(huella.n) as Recount['districts'],
    national: { ...(huella.nacional as Record<DimKey, number>) },
    maxDate,
  };
}

const HATILLO = 'san jose|hatillo';

describe('Recuento del OIJ con las reglas de la auditoría', () => {
  it('clasifica cada fila por delito y víctima, y respeta la ventana', () => {
    const lines = [
      // in window, study district
      'HOMICIDIO,HOMICIDIO,2025-03-01,PERSONA,PERSONA,Mayor de edad,HOMBRE,COSTA RICA,SAN JOSE,SAN JOSE,HATILLO',
      // 12 fields (extra comma in the middle) still maps the geography from the end
      'ASALTO,ARMA BLANCA,2025-03-02,PERSONA,PEATON [PERSONA],Mayor de edad,HOMBRE,X,COSTA RICA,SAN JOSE,SAN JOSE,HATILLO',
      'TACHA DE VEHICULO,X,2025-03-03,VEHICULO,MOTOCICLETA [VEHICULO],Desconocido,,,SAN JOSE,SAN JOSE,HATILLO',
      'ROBO,FORZADURA,2025-03-04,VIVIENDA,VIVIENDA [VIVIENDA],Desconocido,,,SAN JOSE,SAN JOSE,HATILLO',
      // outside the window: only counts for the latest date
      'HOMICIDIO,HOMICIDIO,2023-09-30,PERSONA,PERSONA,Mayor de edad,HOMBRE,,SAN JOSE,SAN JOSE,HATILLO',
      // unknown district: national only
      'HOMICIDIO,HOMICIDIO,2025-03-05,PERSONA,PERSONA,Mayor de edad,HOMBRE,,SAN JOSE,DESCONOCIDO,DESCONOCIDO',
      'linea rota',
    ].join('\r\n');
    const rc = recount([lines]);
    expect(rc.districts[HATILLO]).toEqual({
      hom: 1, asalto_p: 1, peaton: 1, vivienda: 1, vehiculo: 1, moto: 1,
    });
    expect(rc.national.hom).toBe(2);
    expect(rc.maxDate).toBe('2025-03-05');
  });

  it('el último mes completo exige que el mes haya terminado', () => {
    expect(lastCompleteMonth('2026-10-08')).toBe('2026-09');
    expect(lastCompleteMonth('2026-10-31')).toBe('2026-10');
    expect(lastCompleteMonth('2024-02-29')).toBe('2024-02');
    expect(lastCompleteMonth('2027-01-05')).toBe('2026-12');
    expect(lastCompleteMonth(null)).toBeNull();
  });
});

describe('Comparación con el modelo publicado', () => {
  it('los mismos datos dan «al día»', () => {
    const r = compare(sameAsModel(), [], NOW);
    expect(r).toMatchObject({ status: 'al_dia', mesesNuevos: 0, cambios: [], nacional: [] });
    expect(r.modelVersion).toBe(MODEL_META.version);
    expect(freshnessNotice(r, MODEL_META.version, NOW)).toBeNull();
  });

  it('meses completos después de la ventana dan «datos nuevos»', () => {
    const r = compare(sameAsModel('2026-12-02'), [], NOW);
    expect(r).toMatchObject({ status: 'datos_nuevos', ultimoMesCompleto: '2026-11', mesesNuevos: 2 });
    expect(freshnessNotice(r, MODEL_META.version, NOW)).toContain('hasta nov-2026');
  });

  it('una revisión dentro de la ventana se detecta y gana a los meses nuevos', () => {
    const rc = sameAsModel('2026-12-02');
    rc.districts[HATILLO].hom += 2;
    rc.national.hom += 2;
    const r = compare(rc, [], NOW);
    expect(r.status).toBe('revisado');
    expect(r.cambios).toEqual([
      { key: HATILLO, distrito: 'Hatillo', dim: 'hom', antes: huella.n[HATILLO].hom, ahora: huella.n[HATILLO].hom + 2 },
    ]);
    expect(r.nacional).toHaveLength(1);
    expect(changesFor(r, [HATILLO], MODEL_META.version)).toHaveLength(1);
    expect(changesFor(r, ['san jose|carmen'], MODEL_META.version)).toHaveLength(0);
    const notice = freshnessNotice(r, MODEL_META.version, NOW)!;
    expect(notice).toContain('pendientes de recalcular');
    expect(notice).toContain('hasta nov-2026');
  });

  it('una revisión fuera de los distritos del catálogo también se avisa', () => {
    const rc = sameAsModel();
    rc.national.vivienda -= 1;
    const r = compare(rc, [], NOW);
    expect(r.status).toBe('revisado');
    expect(freshnessNotice(r, MODEL_META.version, NOW)).toContain('totales nacionales');
  });

  it('nunca tranquiliza sin verificación reciente', () => {
    expect(freshnessNotice(null, MODEL_META.version, NOW)).toContain('Todavía no');
    const old = compare(sameAsModel(), [], new Date('2026-12-10T13:00:00Z'));
    expect(freshnessNotice(old, MODEL_META.version, NOW)).toContain('hace 12 días');
    const failed = failedReport(compare(sameAsModel(), [], new Date('2026-12-21T13:00:00Z')), new Error('HTTP 503'), NOW);
    expect(failed.status).toBe('error');
    expect(failed.ultimoOk).toBe('2026-12-21T13:00:00.000Z');
    expect(freshnessNotice(failed, MODEL_META.version, NOW)).toContain('No se pudo verificar');
  });

  it('una falla conserva las revisiones ya detectadas', () => {
    const rc = sameAsModel();
    rc.districts[HATILLO].asalto_p += 1;
    const failed = failedReport(compare(rc, [], NOW), new Error('timeout'), NOW);
    expect(changesFor(failed, [HATILLO], MODEL_META.version)).toHaveLength(1);
  });

  it('los hallazgos de un modelo anterior no se aplican al nuevo', () => {
    const rc = sameAsModel();
    rc.districts[HATILLO].hom += 1;
    const r = { ...compare(rc, [], NOW), modelVersion: '2020-01-01' };
    expect(changesFor(r, [HATILLO], MODEL_META.version)).toHaveLength(0);
    expect(freshnessNotice(r, MODEL_META.version, NOW)).toContain('pendiente de verificación');
  });
});

describe('Aviso por correo', () => {
  it('avisa una sola vez por cada hallazgo nuevo', () => {
    const nuevo = compare(sameAsModel('2026-11-03'), [], NOW);
    expect(shouldNotify(null, nuevo)).toBe(true);
    const sent: FreshnessReport = { ...nuevo, notificado: freshnessSignature(nuevo) };
    expect(shouldNotify(sent, { ...compare(sameAsModel('2026-11-20'), [], NOW), notificado: sent.notificado })).toBe(false);
    // An error in between does not re-send the same notice.
    const failed = failedReport(sent, new Error('x'), NOW);
    expect(failed.notificado).toBe(sent.notificado);
    expect(shouldNotify(failed, compare(sameAsModel('2026-11-20'), [], NOW))).toBe(false);
    // One more complete month is new.
    expect(shouldNotify(sent, compare(sameAsModel('2026-12-02'), [], NOW))).toBe(true);
    // Nothing to report and failures are not emailed.
    expect(shouldNotify(null, compare(sameAsModel(), [], NOW))).toBe(false);
    expect(shouldNotify(null, failed)).toBe(false);
  });

  it('el correo lista los conteos cambiados y cómo actualizar', () => {
    const rc = sameAsModel('2026-12-02');
    rc.districts[HATILLO].hom += 2;
    const { subject, html } = buildSecurityFreshnessHtml(compare(rc, [], NOW), 'https://example.org');
    expect(subject).toContain('revisó');
    expect(html).toContain('Hatillo');
    expect(html).toContain('Homicidios');
    expect(html).toContain('model/update.py');
    expect(html).toContain('nov-2026');
  });
});

describe('Descarga', () => {
  afterEach(() => vi.restoreAllMocks());

  const csv = (text: string) => new Response(new TextEncoder().encode(text), {
    status: 200,
    headers: { 'last-modified': 'Sat, 10 Oct 2026 10:00:00 GMT' },
  });
  const row = 'HOMICIDIO,HOMICIDIO,2025-03-01,PERSONA,PERSONA,Mayor de edad,HOMBRE,,SAN JOSE,SAN JOSE,HATILLO';

  it('descarga los años de la ventana, tolera que el año nuevo aún no exista y reintenta una vez', async () => {
    const calls: string[] = [];
    let failedOnce = false;
    const fake = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      calls.push(u);
      if (u.endsWith('-2027.csv')) return new Response('', { status: 404 });
      if (u.endsWith('-2024.csv') && !failedOnce) {
        failedOnce = true;
        return new Response('', { status: 503 });
      }
      return csv(row);
    }) as unknown as typeof fetch;
    const r = await checkSecurityFreshness(new Date('2027-01-04T13:00:00Z'), fake, 0);
    expect(calls.filter((u) => u.endsWith('-2024.csv'))).toHaveLength(2);
    expect(r.archivos.map((a) => a.year)).toEqual([2023, 2024, 2025, 2026]);
    expect(r.archivos.every((a) => a.cambiado)).toBe(true);
    expect(r.status).toBe('revisado'); // one row is not what the model used
  });

  it('falla si un año de la ventana no se puede descargar', async () => {
    const fake = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith('-2025.csv') ? new Response('', { status: 500 }) : csv(row)
    ) as unknown as typeof fetch;
    await expect(checkSecurityFreshness(NOW, fake, 0)).rejects.toThrow('HTTP 500');
  });

  it('falla si los archivos no traen registros válidos', async () => {
    const fake = vi.fn(async () => csv('sin datos')) as unknown as typeof fetch;
    await expect(checkSecurityFreshness(NOW, fake, 0)).rejects.toThrow('registros válidos');
  });
});

describe('Huella exportada', () => {
  it('cubre los mismos distritos y dimensiones que el modelo', () => {
    for (const [key, dims] of Object.entries(huella.n)) {
      expect(Object.keys(dims).sort()).toEqual([...DIMS].sort());
      expect(huella.nombres_oij[key as keyof typeof huella.nombres_oij].length).toBeGreaterThan(0);
    }
    expect(huella.version).toBe(MODEL_META.version);
    expect(huella.ventana).toEqual(MODEL_META.window);
  });
});
