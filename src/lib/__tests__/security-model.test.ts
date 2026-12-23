import { describe, expect, it } from 'vitest';
import baseline from '../security-baseline.json';
import model from '../security-model.json';
import { profiles } from '../security';
import {
  MODEL_META,
  assessSecurity,
  dimText,
  getDistrict,
  resolveLocation,
  securityText,
  type Verdict,
} from '../security-model';
import { buildWeeklyReportHtml } from '../mailer';
import { parseListing } from '../parser';

const NOW = new Date('2026-12-22T18:00:00Z');
const assess = (zone: string, canton: string) => assessSecurity(zone, canton, NOW);

describe('Modelo de seguridad auditado (C2)', () => {
  it('cubre los mismos 55 distritos que producción y solo candidatos conocidos', () => {
    const prod = Object.keys(profiles(baseline).values).sort();
    expect(Object.keys(model.distritos).sort()).toEqual(prod);
    for (const loc of model.ubicaciones) {
      for (const key of loc.candidatos) expect(getDistrict(key), key).toBeDefined();
    }
    expect(MODEL_META.window.meses).toBe(36);
    expect(MODEL_META.expires > MODEL_META.generated).toBe(true);
  });

  it('no compensa: muchos hurtos no ocultan la violencia letal', () => {
    const a = assess('Hatillo (Hatillo 3)', 'San José');
    expect(a.verdict).toBe('Precaución alta');
    expect(a.excluded).toBe(true);
    expect(a.reason).toMatch(/^Homicidios \d+,\d+× el país/);
    const tirrases = assess('Tirrases', 'Curridabat');
    expect(tirrases.verdict).not.toBe('Favorable relativo');
  });

  it('nunca da «Favorable relativo» con ubicación ambigua, sin distrito o cerca de un límite', () => {
    for (const loc of model.ubicaciones) {
      if (!['ambigua', 'sin_distrito', 'cerca_limite'].includes(loc.precision)) continue;
      const a = assess(loc.fragmento, loc.canton);
      expect(a.precision).toBe(loc.precision);
      expect(a.verdict, loc.fragmento).not.toBe('Favorable relativo');
      expect(a.confidence).toBe('Baja');
    }
  });

  it('toma el peor distrito candidato', () => {
    const order: Verdict[] = ['Favorable relativo', 'Intermedia', 'Sin evidencia suficiente', 'Precaución alta'];
    for (const loc of model.ubicaciones) {
      const a = assess(loc.fragmento, loc.canton);
      const worst = Math.max(...a.candidates.map((d) => order.indexOf(d.veredicto)));
      expect(order.indexOf(a.verdict)).toBeGreaterThanOrEqual(worst);
    }
  });

  it('«Favorable relativo» exige homicidios y asaltos bajos frente al país', () => {
    for (const key of Object.keys(model.distritos)) {
      const d = getDistrict(key)!;
      if (d.veredicto !== 'Favorable relativo') continue;
      expect(d.dims.hom.nivel).toBe('Baja');
      expect(d.dims.asalto_p.nivel).toBe('Baja');
      expect(d.alerta_letal).toBe(false);
    }
  });

  it('excluye «Tres Ríos» sin barrio porque uno de sus distritos posibles tiene alerta letal', () => {
    const a = assess('Tres Ríos', 'La Unión');
    expect(a.precision).toBe('sin_distrito');
    expect(a.candidates.map((d) => d.distrito)).toContain('Río Azul');
    expect(a.excluded).toBe(true);
    expect(a.verdict).toBe('Precaución alta');
  });

  it('distingue homónimos y no inventa distritos', () => {
    expect(resolveLocation('San Rafael', 'La Unión').candidates).toEqual(['la union|san rafael']);
    expect(resolveLocation('San Rafael', 'Montes de Oca').candidates).toEqual(['montes de oca|san rafael']);
    const unknown = assess('Barrio Inventado', 'Moravia');
    expect(unknown.precision).toBe('sin_distrito');
    expect(unknown.candidates.map((d) => d.distrito).sort()).toEqual(['La Trinidad', 'San Jerónimo', 'San Vicente']);
    expect(unknown.verdict).not.toBe('Favorable relativo');
    const nowhere = assess('Barrio Inventado', 'Cantón Inventado');
    expect(nowhere.verdict).toBe('Sin evidencia suficiente');
    expect(nowhere.candidates).toHaveLength(0);
  });

  it('con solo el cantón considera todos sus distritos y nunca da «Favorable»', () => {
    for (const [z, c, n] of [['Curridabat', 'Curridabat', 4], ['Desamparados', 'Desamparados', 13]] as const) {
      const a = assess(z, c);
      expect(a.precision).toBe('sin_distrito');
      expect(a.candidates).toHaveLength(n);
      expect(a.verdict).not.toBe('Favorable relativo');
      expect(a.confidence).toBe('Baja');
      expect(a.excluded).toBe(a.candidates.some((d) => d.alerta_letal));
    }
  });

  it('una zona junto a un límite distrital no puede quedar «Favorable»', () => {
    for (const z of [
      'San Rafael (Contiguo al Parque del Este), San Pedro / Montes de Oca',
      'San Rafael (Condominio Nuevo Milenio, cerca Parque del Este), San Pedro / Montes de Oca',
    ]) {
      const a = assess(z, 'Montes de Oca');
      expect(a.precision).toBe('cerca_limite');
      expect(a.candidates.length).toBeGreaterThan(1);
      expect(a.verdict).not.toBe('Favorable relativo');
    }
  });

  it('muestra la evidencia con intervalo y marca el vencimiento sin ocultar el dato', () => {
    const d = getDistrict('san jose|hatillo')!;
    expect(dimText(d, 'hom')).toMatch(/^Alta · \d+ casos · \d+,\d+× \[\d+,\d+–\d+,\d+\]$/);
    const later = assessSecurity('Hatillo', 'San José', new Date(`${MODEL_META.expires}T12:00:00Z`));
    expect(later.expired).toBe(false);
    const expired = assessSecurity('Hatillo', 'San José', new Date('2099-01-01T12:00:00Z'));
    expect(expired.expired).toBe(true);
    expect(expired.verdict).toBe('Precaución alta');
  });

  it('se calcula al leer cada propiedad', () => {
    const p = parseListing({ id_hash: 'x', zona_exacta: 'Hatillo', canton: 'San José' }, 0);
    expect(p.security.verdict).toBe('Precaución alta');
    expect(securityText(p.security)).toContain('Alerta fuerte de homicidios');
  });
});

describe('Correo semanal', () => {
  it('muestra el veredicto auditado, sin verde y con la exclusión', () => {
    const { html } = buildWeeklyReportHtml(
      {
        nuevas_estrictas: [
          { zona_exacta: 'Hatillo', canton: 'San José', telefono_contacto: 'Sin teléfono', url: 'https://example.com/a' },
          { zona_exacta: 'Granadilla (Granadilla Norte)', canton: 'Curridabat', url: 'https://example.com/b' },
        ],
        nuevas_flexibles: [
          { zona_exacta: 'Sabanilla', canton: 'Montes de Oca', porcentaje_ajuste: '80%', url: 'https://example.com/c' },
        ],
      },
      'https://example.com'
    );
    expect(html).not.toContain('#166534');
    expect(html).toContain('Precaución alta');
    expect(html).toContain('Alerta fuerte de homicidios: oculta en la app por defecto');
    expect(html).toContain('<strong style="color:#1172a1">Pocos casos registrados</strong>');
    expect(html).toContain('Ajuste 80%');
    expect(html).toContain(MODEL_META.window.texto);
  });
});
