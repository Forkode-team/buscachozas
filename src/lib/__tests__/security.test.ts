import { describe, expect, it } from 'vitest';
import baseline from '../security-baseline.json';
import { aggregate, lookup, profiles } from '../security';
import { getSecurityLevel, parseListing } from '../parser';

const index = profiles(baseline);
describe('Índice distrital', () => {
  it('publica los 55 distritos con datos y fuentes verificables', () => {
    expect(Object.keys(index.values)).toHaveLength(55);
    for (const r of Object.values(index.values)) {
      expect(r.fuente_seguridad.split(' · ')).toHaveLength(4);
      expect(r.fuente_seguridad).not.toContain('pjenlinea3');
      expect(r.detalle_criminalidad).toContain('INEC 2022');
      expect(r.detalle_criminalidad).toContain('Datos OIJ hasta 31-dic-' + baseline.year);
      expect(r.detalle_criminalidad).not.toContain('Corte verificado');
      expect(r.indice_seguridad).toContain('Índice interno');
    }
  });

  it('reproduce la tasa, categorías y posición de Sabanilla', () => {
    const row = lookup(index, 'Sabanilla (El Cristo)', 'Montes de Oca');
    expect(row.detalle_criminalidad).toContain('81 registros · 69,2 por 10.000');
    expect(row.detalle_criminalidad).toContain('Asalto: 19');
    expect(row.detalle_criminalidad).toContain('Homicidio: 0');
    expect(row.indice_seguridad).toContain('4.3/10 · Incidencia media');
    const p = parseListing({ id_hash: 'example', ...row }, 0);
    expect(getSecurityLevel(p.secScore, p.secStr)).toBe('warn');
  });

  it('resuelve alias y distingue distritos homónimos', () => {
    expect(lookup(index, 'La Uruca', 'SAN JOSE')).toBe(lookup(index, 'Uruca', 'San José'));
    expect(lookup(index, 'San Rafael', 'La Unión').detalle_criminalidad).toContain('Cartago');
    expect(lookup(index, 'San Rafael', 'Montes de Oca').detalle_criminalidad).toContain('San José');
    expect(lookup(index, 'Curridabat Centro', 'Curridabat')).not.toBe(index.missing);
  });

  it.each([['Curridabat', 'Curridabat'], ['San Rafael', ''], ['Cerca de San Pedro', 'Montes de Oca']])(
    'evita puntuar ubicaciones ambiguas: %s, %s', (zone, canton) => {
      const row = lookup(index, zone, canton);
      expect(row.indice_seguridad).toBe('Datos insuficientes');
      expect(parseListing({ id_hash: 'example', ...row }, 0).secScore).toBe(0);
      expect(getSecurityLevel(0, row.indice_seguridad)).toBe('none');
    }
  );

  it('rechaza respuestas parciales, errores HTTP en HTML y otros períodos', () => {
    const row = 'ROBO,OTRO,2025-08-21,1,2,3,4,5,SAN JOSE,MONTES DE OCA,SABANILLA';
    expect(() => aggregate(row, 2025)).toThrow(/Cobertura/);
    expect(() => aggregate(row, 2024)).toThrow(/período/);
    expect(() => aggregate('<html>Not found</html>', 2025)).toThrow(/Esquema/);
  });

  it('preserva el orden de incidencia incluso al cambiar la escala', () => {
    expect(getSecurityLevel(6.7, '6.7/10 · Incidencia menor')).toBe('low');
    expect(getSecurityLevel(2.1, '2.1/10 · Incidencia mayor')).toBe('high');
  });
});
