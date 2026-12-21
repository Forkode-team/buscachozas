import { describe, expect, it } from 'vitest';
import { CALL_STATES } from '../types';
import { formatMoney } from '../parser';
import {
  CONTACT_LABELS, fitReason, formatEntryCost, formatScore, formatSecurity,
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
