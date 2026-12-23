import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecurityChip } from '@/components/SecurityPanel';
import { revisionNote, revisionRaw, revisionText } from '../listing-facts';
import { hiddenSummary, type Precautions } from '../precaution';
import { contactName, fitCount, formatDay, formatFit, phoneFallback, plainNote, servicesLine, splitProsCons } from '../presentation';
import { assessSecurity, homicideComparison } from '../security-model';
import { formatMoney } from '../parser';

/**
 * Texto que se lee como generado por máquina: códigos HTTP, claves de base de
 * datos, fechas ISO, montos con coma de miles y dobles negaciones. Ninguno
 * debe llegar a la pantalla (ver el plan «menos IA», fase 1).
 */
const MACHINE_TEXT = [
  /HTTP \d{3}/,
  /\b[A-Z]{2,}(?:_[A-Z]+)+\b/,
  /\b\d{4}-\d{2}-\d{2}\b/,
  /₡\d{1,3},\d{3}/,
  /no hay evidencia de que/i,
];
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&quot;/g, "'");
const expectHuman = (value: string) => {
  for (const re of MACHINE_TEXT) expect(value, String(re)).not.toMatch(re);
};

describe('Texto sin restos de máquina', () => {
  const zones: Array<[string, string]> = [
    ['San Rafael (El Fierro, Tres Ríos)', 'La Unión'],
    ['Gravilias', 'Desamparados'],
    ['San Vicente (Cerca Mega Súper)', 'Moravia'],
    ['La Uruca (Urbanización Carranza)', 'San José'],
    ['Curridabat Centro', 'Curridabat'],
    ['San Pedro (San Pedro Centro)', 'Montes de Oca'],
    ['Hatillo', 'San José'],
    ['Tirrases', 'Curridabat'],
  ];

  it('la ficha de seguridad dice el nivel y la cifra en frases simples', () => {
    for (const [zone, canton] of zones) {
      const a = assessSecurity(zone, canton);
      const chip = text(renderToStaticMarkup(<SecurityChip a={a} />));
      expectHuman(chip);
      expect(chip, zone).not.toContain(';');
      expect(chip, zone).not.toMatch(/Confianza media/);
    }
  });

  it('compara homicidios con el país sin dobles negaciones', () => {
    expect(homicideComparison(1.29)).toBe('Homicidios algo arriba del promedio del país (1,29×)');
    expect(homicideComparison(1.02)).toBe('Homicidios casi iguales al promedio del país (1,02×)');
    expect(homicideComparison(0.6)).toMatch(/^Homicidios bajo el promedio del país \(0,6×\), pero/);
  });

  it('explica la revisión del enlace sin códigos y los deja en datos técnicos', () => {
    const r = { revision_fecha: '2026-12-23T15:00:00Z', revision_estado: 'REVISAR', revision_motivo: 'HTTP 403' };
    expect(revisionText(r)).toMatch(/el portal no nos dejó revisar el anuncio$/);
    expect(revisionText({ ...r, revision_motivo: 'Redirección o página de categoría' }))
      .toMatch(/no pudimos abrir el anuncio\. Puede que ya no esté$/);
    expectHuman(revisionText(r));
    expectHuman(revisionText({ ...r, revision_estado: 'BAJA', revision_motivo: 'HTTP 404' }));
    expect(revisionRaw(r)).toBe('REVISAR · HTTP 403');
  });

  it('separa lo que compensa los contras y unifica montos', () => {
    const pc = splitProsCons(
      'PROS: Todo incluido por ₡170,000 CONTRAS: Sin cochera, no mascotas | EXCEPCION_SUPERIOR: Incluye agua, luz y cable por solo ₡170,000'
    );
    expect(pc.contras).toBe('Sin cochera, no mascotas');
    expect(pc.compensa).toBe(`Incluye agua, luz y cable por solo ${formatMoney(170000)}`);
    expect(pc.pros).toBe(`Todo incluido por ${formatMoney(170000)}`);
    for (const part of [pc.pros, pc.contras, pc.compensa]) expectHuman(part);
  });

  it('escribe fechas como el resto del sitio, sin mover el día', () => {
    const day = formatDay('2026-12-07');
    expect(day).toMatch(/^7 dic/);
    expectHuman(day);
    expect(formatDay('')).toBe('');
  });

  it('usa palabras de persona en etiquetas', () => {
    expect(formatFit(7.8)).toBe('Encaja 7,8 de 10');
    expect(contactName('Propietario / Anunciante')).toBe('Contacto');
    expect(contactName('Doña Ana')).toBe('Doña Ana');
    const hidden = new Map<keyof Precautions, number>([['showWeak', 61], ['showUnknown', 8], ['showExcluded', 4]]);
    expect(hiddenSummary(hidden)).toBe(
      '73 fichas ocultas: 61 con datos de zona poco seguros, 8 sin datos de la zona y 4 con muchos homicidios.'
    );
  });
});

describe('Voseo en toda la interfaz', () => {
  const dir = path.resolve(__dirname, '../../components');
  // Imperativos en tuteo que ya aparecieron en el sitio; la versión con voseo lleva tilde.
  const TUTEO = /['"«>\s](Marca|Toca|toca|Revisa|Intenta|Elige|Pulsa|Selecciona|Escribe|Prueba|Activa|Puedes|Tienes)\b(?!á)/;

  it('no muestra datos internos del catálogo', () => {
    // Palabras del motor que no le dicen nada a quien busca casa (plan «menos IA», ronda 2).
    const INTERNAL = /Orquestador|revisionRaw|Datos técnicos|Zona vecina|zona conexa|margen flexible|Estrictas|Flexibles ≥|Quién publica/;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
      const src = readFileSync(path.join(dir, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      expect(src, file).not.toMatch(INTERNAL);
    }
  });

  it('no mezcla tú y vos', () => {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
      const src = readFileSync(path.join(dir, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      expect(src, file).not.toMatch(TUTEO);
    }
  });
});

describe('phoneFallback', () => {
  it('turns portal-only contact into plain words', () => {
    expect(phoneFallback('Contacto en portal')).toBe('Sin teléfono en el anuncio');
    expect(phoneFallback('')).toBe('Sin teléfono en el anuncio');
    expect(phoneFallback('Llamar después de las 5')).toBe('Llamar después de las 5');
  });
});

describe('servicesLine', () => {
  it('reads as a sentence fragment', () => {
    expect(servicesLine('Agua, luz, cable')).toBe('Incluye agua, luz, cable');
    expect(servicesLine('No incluye')).toBe('No incluye servicios');
    expect(servicesLine('')).toBe('Servicios sin confirmar');
    expect(servicesLine('Incluye agua')).toBe('Incluye agua');
  });
});

describe('fitCount', () => {
  it('turns the fit percentage into requirements met', () => {
    expect(fitCount('80% (Cocina por confirmar)', 'FLEXIBLE')).toBe('Cumple 4 de 5');
    expect(fitCount('100%', 'ESTRICTA')).toBe('Cumple 5 de 5');
    expect(fitCount('', 'ESTRICTA')).toBe('Cumple todo');
    expect(fitCount('75%', 'FLEXIBLE')).toBe('Cumple el 75 %');
  });

  it('cambia las palabras internas del catálogo en las notas', () => {
    expect(plainNote('Precio en margen flexible (₡375 000) y zona conexa Moravia'))
      .toBe('precio un poco arriba del tope (₡375 000) y queda en Moravia, fuera de sus zonas');
    expect(plainNote('Zona conexa, sin parqueo')).toBe('fuera de sus zonas, sin parqueo');
    expect(plainNote('')).toBe('');
  });

  it('solo menciona el enlace cuando hubo un problema', () => {
    expect(revisionNote({ revision_fecha: '2026-12-23T12:00:00Z', revision_estado: 'FICHA' })).toBe('');
    const at = '2026-12-23T12:00:00Z';
    // Un portal que bloquea al revisor no dice nada del anuncio.
    expect(revisionNote({ revision_fecha: at, revision_estado: 'REVISAR', revision_motivo: 'HTTP 403', revision_fallos: '5' })).toBe('');
    expect(revisionNote({ revision_fecha: at, revision_estado: 'REVISAR', revision_motivo: 'Acceso bloqueado', revision_fallos: '3' })).toBe('');
    // Una falla real se avisa solo si se repite.
    expect(revisionNote({ revision_fecha: at, revision_estado: 'REVISAR', revision_motivo: 'Redirección o página de categoría', revision_fallos: '1' })).toBe('');
    expect(revisionNote({ revision_fecha: at, revision_estado: 'REVISAR', revision_motivo: 'Redirección o página de categoría', revision_fallos: '2' })).toMatch(/no pudimos abrir/);
    expect(revisionNote({ revision_fecha: at, revision_estado: 'BAJA', revision_motivo: 'HTTP 404' })).toMatch(/ya no está publicado/);
  });
});
