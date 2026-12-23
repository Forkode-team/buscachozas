import { describe, expect, it } from 'vitest';
import { CALL_STATES } from '../types';
import { formatMoney } from '../parser';
import {
  CONTACT_LABELS, fitReason, formatEntryCost, formatScore, worstSecurityIds, splitProsCons,
} from '../presentation';
import { assessSecurity } from '../security-model';

describe('Presentación de alquileres', () => {
  it('mantiene el estado de contacto usado por el backend', () => {
    expect(CONTACT_LABELS[1]).toBe('Contactado');
    expect(CALL_STATES[1]).toBe('Llamado');
  });

  it('muestra motivos sin cortar aclaraciones ni inventar datos', () => {
    expect(fitReason('60% (Zona conexa (Tibás), Cocina por confirmar)'))
      .toBe('Zona vecina: Tibás · Cocina por confirmar');
    expect(fitReason('60% (Contacto en portal, Fecha >45d o sin fecha visible)'))
      .toBe('Sin teléfono en el anuncio · Publicado hace más de 45 días o sin fecha');
    expect(fitReason('60% (Precio +10% (₡375,000), Zona conexa (Moravia))'))
      .toBe(`${formatMoney(375000)}, un 10 % arriba del tope · Zona vecina: Moravia`);
    expect(fitReason('80%')).toBe('');
  });

  it('unifica decimales del puntaje', () => {
    expect(formatScore(9)).toBe('9,0/10');
  });

  describe('comparador de seguridad', () => {
    const item = (id: string, zone: string, canton: string) => ({ id, security: assessSecurity(zone, canton) });

    it('marca la peor celda, nunca la mejor', () => {
      const worst = worstSecurityIds([
        item('a', 'San Rafael (Calle Mansiones)', 'Montes de Oca'),
        item('b', 'Hatillo', 'San José'),
        item('c', 'Tirrases', 'Curridabat'),
      ]);
      expect([...worst]).toEqual(['b']);
    });

    it('no marca nada si todos empatan o si hay una sola propiedad', () => {
      expect(worstSecurityIds([item('a', 'Hatillo', 'San José'), item('b', 'Merced', 'San José')]).size).toBe(0);
      expect(worstSecurityIds([item('a', 'Hatillo', 'San José')]).size).toBe(0);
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

describe('splitProsCons', () => {
  it('separa pros, contras y evidencia', () => {
    const r = splitProsCons(
      'PROS: Precio bajo y luz incluida CONTRAS: Contacto por formulario | EVIDENCIA: "2 hab, 1 baño"'
    );
    expect(r).toEqual({
      pros: 'Precio bajo y luz incluida',
      contras: 'Contacto por formulario',
      compensa: '',
      evidencia: '2 hab, 1 baño',
      otro: '',
    });
  });
  it('deja el texto libre como está', () => {
    expect(splitProsCons('Nota suelta').otro).toBe('Nota suelta');
  });
});
