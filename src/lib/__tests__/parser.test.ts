import { describe, expect, it } from 'vitest';
import {
  escapeCsvFormula,
  extractPhones,
  formatMoney,
  getCostaRicaDayUtc,
  getSecurityLevel,
  isNewListing,
  parseSecurityScore,
  parseListing,
  parsePrice,
} from '../parser';
import type { RawListing } from '../types';

describe('parser', () => {
  it('parses colones prices with symbols and separators', () => {
    expect(parsePrice('300000')).toBe(300000);
    expect(parsePrice('₡330,000')).toBe(330000);
    expect(parsePrice('350.000 CRC')).toBe(350000);
    expect(parsePrice('Consultar')).toBe(Infinity);
    expect(formatMoney(250000)).toBe('₡250\u00a0000');
  });

  it('extracts unique Costa Rica +506 phone numbers', () => {
    expect(extractPhones('Tel: 8822-3344 o +506 8822 3344 / 71234567')).toEqual([
      '50688223344',
      '50671234567',
    ]);
    expect(extractPhones('Contacto en portal')).toEqual([]);
  });

  it('detects services, privacy, and tier accurately', () => {
    const raw: RawListing = {
      id_hash: 'abc123',
      fecha_hallazgo: '2026-12-20',
      zona_exacta: 'San Pedro (Barrio Pinto)',
      canton: 'Montes de Oca',
      precio_crc: '300000',
      servicios_incluidos: 'Agua, luz, internet',
      privacidad_confirmada: 'apartamento_independiente',
      telefono_contacto: '+506 8710-0173',
      tipo_coincidencia: 'FLEXIBLE',
      porcentaje_ajuste: '80% (Cocina por confirmar)',
      estado_anuncio: 'ACTIVO',
      score_1_a_10: '9.1',
      indice_seguridad: '8.2/10 · Segura',
      url: 'https://mercadotop.cr/listings/ejemplo',
    };
    const parsed = parseListing(raw, 0);
    expect(parsed.included).toBe(true);
    expect(parsed.privacy).toBe('Cocina privada por confirmar');
    expect(parseListing({ ...raw, porcentaje_ajuste: '100%' }, 0).privacy).toBe('Privacidad confirmada');
    expect(parsed.tier).toBe('FLEXIBLE');
    expect(parsed.secScore).toBe(8.2);
    expect(parsed.zones).toContain('San Pedro');
    expect(parsed.zones).toContain('Montes de Oca');
  });

  it('evaluates isNewListing in Costa Rica timezone', () => {
    const todayUtc = getCostaRicaDayUtc(new Date('2026-12-21T18:00:00Z'));
    expect(isNewListing({ time: Date.parse('2026-12-21'), inactive: false }, todayUtc)).toBe(true);
    expect(isNewListing({ time: Date.parse('2026-12-19'), inactive: false }, todayUtc)).toBe(true);
    expect(isNewListing({ time: Date.parse('2026-12-18'), inactive: false }, todayUtc)).toBe(false);
    expect(isNewListing({ time: Date.parse('2026-12-21'), inactive: true }, todayUtc)).toBe(false);
  });

  it('escapes CSV formulas while keeping +506 phone numbers intact', () => {
    expect(escapeCsvFormula('+506 8710-0173')).toBe('+506 8710-0173');
    expect(escapeCsvFormula('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvFormula('@cmd')).toBe("'@cmd");
  });

  it('classifies security risk levels cleanly', () => {
    expect(getSecurityLevel(4.3, '4.3/10 · Riesgo Alto')).toBe('high');
    expect(getSecurityLevel(4.7, '4.7/10 · Riesgo Alto')).toBe('high');
    expect(getSecurityLevel(5.6, '5.6/10 · Riesgo Medio-Alto')).toBe('high');
    expect(getSecurityLevel(6.0, '6.0/10 · Riesgo Medio')).toBe('warn');
    expect(getSecurityLevel(6.8, '6.8/10 · Riesgo Medio')).toBe('warn');
    expect(getSecurityLevel(7.1, '7.1/10 · Riesgo Medio (Patrimonial)')).toBe('warn');
    // Lower incidence is a neutral level, never a "good" (green) one.
    expect(getSecurityLevel(7.2, '7.2/10 · Riesgo Medio-Bajo')).toBe('low');
    expect(getSecurityLevel(7.4, '7.4/10 · Riesgo Bajo-Medio')).toBe('low');
    expect(getSecurityLevel(7.5, '7.5/10 · Riesgo Bajo-Medio')).toBe('low');
    expect(getSecurityLevel(8.2, '8.2/10 · Segura (Riesgo Bajo)')).toBe('low');
    expect(getSecurityLevel(6.7, '6.7/10 · Incidencia menor · Índice interno')).toBe('low');
    expect(getSecurityLevel(0, '')).toBe('none');
  });

  it('reads the security score only from an explicit N/10', () => {
    expect(parseSecurityScore('6.7/10 · Incidencia menor · Índice interno')).toBe(6.7);
    expect(parseSecurityScore('8,2 / 10 · Segura')).toBe(8.2);
    expect(parseSecurityScore('80% · 6.7/10 · Incidencia menor')).toBe(6.7);
    expect(parseSecurityScore('Datos insuficientes')).toBe(0);
    expect(parseSecurityScore('3 homicidios en 2025')).toBe(0);
    expect(parseSecurityScore('12/10')).toBe(0);
  });
});
