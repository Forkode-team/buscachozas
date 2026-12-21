import { describe, expect, it } from 'vitest';
import { CALL_STATES } from '../types';
import { formatMoney } from '../parser';
import {
  CONTACT_LABELS, LOW_INCIDENCE_LABEL, fitReason, formatEntryCost, formatScore, formatSecurity,
  formatSecurityDetail, worstSecurityIds,
} from '../presentation';

describe('Presentación de alquileres', () => {
  it('mantiene el estado de contacto usado por el backend', () => {
    expect(CONTACT_LABELS[1]).toBe('Contactado');
    expect(CALL_STATES[1]).toBe('Llamado');
  });

  it('muestra motivos sin cortar aclaraciones ni inventar datos', () => {
    expect(fitReason('60% (Zona conexa (Tibás), Cocina por confirmar)'))
      .toBe('Zona conexa (Tibás), Cocina por confirmar');
    expect(fitReason('80%')).toBe('');
  });

  it('unifica decimales y conserva el nivel de riesgo', () => {
    expect(formatScore(9)).toBe('9,0/10');
    expect(formatSecurity('8.2/10 · Segura (Riesgo Bajo)')).toBe('8,2/10 · Riesgo Bajo');
    expect(formatSecurity('5.6/10 · Riesgo Medio-Alto')).toBe('5,6/10 · Riesgo Medio-Alto');
  });

  it('nunca muestra «segura» ni «Incidencia menor» sin calificador', () => {
    const shown = formatSecurity('8.3/10 · Incidencia menor · Índice interno');
    expect(shown).toBe(`8,3/10 · ${LOW_INCIDENCE_LABEL} · Índice interno`);
    expect(shown).toContain('no mide violencia letal');
    expect(shown).not.toMatch(/Incidencia menor/);
    expect(formatSecurity('8.2/10 · Segura')).toBe('8,2/10 · Riesgo Bajo');
    expect(formatSecurity('4.3/10 · Incidencia media · Índice interno'))
      .toBe('4,3/10 · Incidencia media · Índice interno');
  });

  it('muestra el período de los datos en lugar de «Corte verificado»', () => {
    const stored = [
      'Tirrases · Curridabat · San José',
      'OIJ 2025 · 210 registros · 130,0 por 10.000 habitantes',
      'Corte verificado el 2026-12-21',
    ].join('\n');
    const shown = formatSecurityDetail(stored);
    expect(shown).toContain('Datos OIJ hasta 31-dic-2025 · revisado 21-dic-2026');
    expect(shown).not.toContain('Corte verificado');
    expect(formatSecurityDetail('Sin distrito')).toBe('Sin distrito');
  });

  describe('comparador de incidencia', () => {
    const item = (id: string, secScore: number, secStr: string) => ({ id, secScore, secStr });

    it('marca la peor celda, nunca la mejor', () => {
      const worst = worstSecurityIds([
        item('a', 8.3, '8.3/10 · Incidencia menor · Índice interno'),
        item('b', 2.1, '2.1/10 · Incidencia mayor · Índice interno'),
        item('c', 5.0, '5.0/10 · Incidencia media · Índice interno'),
      ]);
      expect([...worst]).toEqual(['b']);
    });

    it('ignora propiedades sin puntaje y no marca nada si no hay contraste', () => {
      expect(worstSecurityIds([
        item('a', 8.3, '8.3/10 · Incidencia menor'),
        item('b', 0, 'Datos insuficientes'),
      ]).size).toBe(0);
      expect(worstSecurityIds([
        item('a', 4.0, '4.0/10 · Incidencia media'),
        item('b', 4.0, '4.0/10 · Incidencia media'),
      ]).size).toBe(0);
      expect([...worstSecurityIds([
        item('a', 3.0, '3.0/10 · Incidencia mayor'),
        item('b', 3.0, '3.0/10 · Incidencia mayor'),
        item('c', 9.0, '9.0/10 · Incidencia menor'),
      ])].sort()).toEqual(['a', 'b']);
    });
  });

  it.each(['250000', '₡250,000 (depósito completo)', '250.000 CRC'])(
    'suma el depósito confirmado %s al alquiler', (value) => {
      expect(formatEntryCost(300000, value)).toBe(formatMoney(550000));
    }
  );

  it.each(['700 USD', '$700', 'Sin confirmar', '', '200000 o 250000', '₡250000 aprox.'])(
    'omite el total para un depósito ambiguo o en otra moneda (%s)', (value) => {
      expect(formatEntryCost(300000, value)).toBe('Por confirmar');
    }
  );

  it('requiere un alquiler confirmado y admite un depósito de cero', () => {
    expect(formatEntryCost(Infinity, '300000')).toBe('Por confirmar');
    expect(formatEntryCost(300000, '0')).toBe(formatMoney(300000));
  });
});
