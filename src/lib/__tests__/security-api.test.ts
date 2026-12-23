import { describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/security/route';
import { MODEL_META, assessSecurity, securityColumns, securityColumnsFor } from '../security-model';

const NOW = new Date('2026-12-22T18:00:00Z');

describe('Columnas heredadas con el veredicto auditado', () => {
  it('no queda ningún puntaje 0-10 ni la etiqueta de incidencia del índice viejo', () => {
    for (const [z, c] of [['Hatillo', 'San José'], ['Tirrases', 'Curridabat'], ['Río Azul', 'La Unión'], ['', '']]) {
      const cols = securityColumnsFor(z, c, NOW);
      const all = Object.values(cols).join('\n');
      expect(all).not.toMatch(/\d+(?:[.,]\d+)?\s*\/\s*10/);
      expect(all).not.toMatch(/Incidencia (menor|media|mayor)/);
      expect(cols.fuente_seguridad).toContain(`Modelo auditado C2 ${MODEL_META.version}`);
      expect(cols.fuente_seguridad).toContain(MODEL_META.window.texto);
    }
  });

  it('el texto corto lleva veredicto, motivo y la alerta de homicidios', () => {
    const cols = securityColumnsFor('Hatillo', 'San José', NOW);
    expect(cols.indice_seguridad).toMatch(/^Precaución alta · .+ · Alerta fuerte de homicidios en Hatillo/);
    expect(cols.detalle_criminalidad).toContain('la app oculta esta propiedad por defecto');
    expect(cols.detalle_criminalidad).toContain('Homicidios Alta');
  });

  it('Tirrases ya no aparece como favorable (antes 8,3/10 «incidencia menor»)', () => {
    expect(securityColumnsFor('Tirrases', 'Curridabat', NOW).indice_seguridad).not.toMatch(/^Favorable/);
  });

  it('un favorable siempre aclara que no significa seguro', () => {
    const fav = ['Sabanilla', 'San Rafael', 'Mata Redonda', 'Granadilla', 'Anselmo Llorente']
      .map((z) => assessSecurity(z, '', NOW))
      .find((a) => a.verdict === 'Favorable relativo');
    const text = securityColumns(fav ?? assessSecurity('', '', NOW)).detalle_criminalidad;
    expect(text).toContain('no significa que la zona sea segura');
  });
});

describe('/api/security (modelo C2)', () => {
  it('GET publica el modelo, los distritos y la versión', async () => {
    const body = await (await GET(new Request('https://x.org/api/security'))).json();
    expect(body).toMatchObject({ version: 'c2', modelo: MODEL_META.version, vence: MODEL_META.expires });
    expect(Object.keys(body.distritos)).toHaveLength(55);
    expect(body).not.toHaveProperty('values');
  });

  it('GET con zona y cantón devuelve el veredicto de esa ubicación', async () => {
    const url = 'https://x.org/api/security?zona=' + encodeURIComponent('Hatillo') + '&canton=' + encodeURIComponent('San José');
    const body = await (await GET(new Request(url))).json();
    expect(body.resultado).toMatchObject({ veredicto: 'Precaución alta', excluida: true, distritos: ['san jose|hatillo'] });
  });

  it('POST evalúa en lote y valida la entrada', async () => {
    const post = (b: unknown) => POST(new Request('https://x.org/api/security', { method: 'POST', body: JSON.stringify(b) }));
    const ok = await (await post([{ zona_exacta: 'Hatillo', canton: 'San José' }, { zona_exacta: 'Tres Ríos', canton: 'La Unión' }])).json();
    expect(ok.resultados).toHaveLength(2);
    expect(ok.resultados.map((r: { excluida: boolean }) => r.excluida)).toEqual([true, false]);
    expect((await post({ nada: 1 })).status).toBe(400);
    expect((await post(Array.from({ length: 2001 }, () => ({})))).status).toBe(400);
    const bad = await POST(new Request('https://x.org/api/security', { method: 'POST', body: '{' }));
    expect(bad.status).toBe(400);
  });
});
