import { describe, expect, it } from 'vitest';
import baseline from '../security-baseline.json';
import model from '../security-model.json';
import { profiles } from '../security';
import {
  MODEL_META,
  assessSecurity,
  dimText,
  getDistrict,
  historyText,
  resolveLocation,
  robustnessText,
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

  it('mantiene la incertidumbre en Tres Ríos sin trasladar alertas de Río Azul', () => {
    const a = assess('Tres Ríos', 'La Unión');
    expect(a.precision).toBe('sin_distrito');
    expect(a.candidates).toHaveLength(7);
    expect(a.candidates.map((d) => d.distrito)).not.toContain('Río Azul');
    expect(a.excluded).toBe(false);
    expect(a.confidence).toBe('Baja');
    for (const z of ['Río Azul', 'Tres Ríos (Río Azul)', 'Río Azul de Tres Ríos', 'La Unión']) {
      expect(assess(z, 'La Unión').excluded).toBe(true);
    }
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

describe('Robustez e historial', () => {
  const districts = Object.keys(model.distritos).map((k) => getDistrict(k)!);

  it('«Pocos casos registrados» solo con todas las pruebas de robustez superadas', () => {
    for (const d of districts.filter((x) => x.veredicto === 'Favorable relativo')) {
      expect(d.robustez.ok, d.distrito).toBe(d.robustez.total);
      expect(d.robustez.estabilidad!, d.distrito).toBeGreaterThanOrEqual(0.8);
      for (const v of Object.values(d.robustez.variantes)) expect(v, d.distrito).toBe('Favorable relativo');
    }
  });

  it('las pruebas nunca quitan una alerta ni una Precaución alta', () => {
    for (const d of districts) {
      if (d.robustez.base === 'Precaución alta') expect(d.veredicto, d.distrito).toBe('Precaución alta');
      if (d.alerta_letal) expect(d.veredicto, d.distrito).toBe('Precaución alta');
    }
  });

  it('regla estricta: Precaución alta si la da la población 2022 o la mayoría de los supuestos', () => {
    for (const d of districts) {
      const vs = Object.values(d.robustez.variantes);
      const alta = vs.filter((v) => v === 'Precaución alta').length;
      const pop2022 = vs[0];
      if (pop2022 === 'Precaución alta' || alta * 2 > vs.length) {
        expect(d.veredicto, d.distrito).toBe('Precaución alta');
      }
      if (d.estricta) {
        expect(d.robustez.base, d.distrito).not.toBe('Precaución alta');
        expect(assess(d.distrito, d.canton).reason, d.distrito).toMatch(/criterios más estrictos/);
      }
    }
    expect(getDistrict('san jose|pavas')!.veredicto).toBe('Precaución alta');
  });

  it('historial trimestral completo y su último punto coincide con lo publicado', () => {
    const [y0, m0] = MODEL_META.history.desde.split('-').map(Number);
    const [y1, m1] = MODEL_META.history.hasta.split('-').map(Number);
    expect(MODEL_META.history.hasta).toBe(MODEL_META.window.hasta);
    const n = ((y1 - y0) * 12 + (m1 - m0)) / MODEL_META.history.paso_meses + 1;
    const code: Record<Verdict, string> = {
      'Precaución alta': 'A',
      'Sin evidencia suficiente': 'S',
      Intermedia: 'I',
      'Favorable relativo': 'F',
    };
    for (const d of districts) {
      expect(d.historial.v, d.distrito).toMatch(/^[LASIF]+$/);
      expect(d.historial.v.length, d.distrito).toBe(n);
      expect(d.historial.hom.length, d.distrito).toBe(n);
      expect(d.historial.v.at(-1), d.distrito).toBe(d.alerta_letal ? 'L' : code[d.veredicto]);
    }
  });

  it('explica historial y firmeza en lenguaje simple', () => {
    const d = getDistrict('san jose|carmen')!;
    expect(historyText(d)).toMatch(/En los últimos \d+ años (estuvo en precaución alta|nunca estuvo)/);
    expect(historyText(d)).not.toMatch(/trimestres|\d+ de \d+/);
    expect(historyText(d)).not.toMatch(/;|[a-z]{3}-\d{4}/);
    expect(robustnessText(d)).toMatch(/^Es un resultado (firme|poco firme)/);
    expect(robustnessText(d)).not.toMatch(/supuestos|pruebas|\d de \d/);
    // Pavas: Precaución alta por la regla estricta: se explica.
    expect(robustnessText(getDistrict('san jose|pavas')!)).toMatch(
      /^El cálculo base da «Intermedia», pero con criterios un poco más estrictos sale «Precaución alta»/
    );
    // Rebajado por precaución: no se llama «firme».
    for (const x of districts.filter((y) => y.robustez.base !== y.veredicto)) {
      expect(robustnessText(x), x.distrito).toMatch(/para ir a la segura/);
    }
  });

  it('«Sin evidencia» no se confunde con «Pocos casos registrados»', () => {
    for (const d of districts) {
      const a = assess(d.distrito, d.canton);
      if (a.verdict === 'Sin evidencia suficiente') expect(a.reason).not.toMatch(/pocos casos/i);
      for (const t of d.alertas) expect(t).not.toMatch(/^Pocos casos/);
    }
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
    const granadilla = assessSecurity('Granadilla (Granadilla Norte)', 'Curridabat');
    if (granadilla.notices.length) {
      expect(html).toContain('Homicidio reportado en Granadilla');
      expect(html).toContain('Confianza baja');
    }
    if (granadilla.verdict === 'Favorable relativo')
      expect(html).toContain('<strong style="color:#1172a1">Pocos casos registrados</strong>');
    expect(html).toContain('Ajuste 80%');
    expect(html).toContain(MODEL_META.window.texto);
  });
});
