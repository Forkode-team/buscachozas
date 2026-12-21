import { describe, expect, it } from 'vitest';
import baseline from '../security-baseline.json';
import alerts from '../security-alerts-2026-12.json';
import { lookup, profiles } from '../security';
import {
  districtKeyFromDetail,
  getHomicideAlert,
  homicideAlertSummary,
  homicideAlertValidity,
} from '../security-alerts';
import { buildWeeklyReportHtml } from '../mailer';
import { LOW_INCIDENCE_LABEL } from '../presentation';

const index = profiles(baseline);
const DURING = new Date('2026-12-22T18:00:00Z');
const alertAt = (zone: string, canton: string, now = DURING) =>
  getHomicideAlert({ secDetail: lookup(index, zone, canton).detalle_criminalidad, zone, canton }, now);

describe('Alerta estática de homicidios (auditoría dic-2026)', () => {
  it('usa claves de distritos reales con 6 alertas fuertes y 11 por encima del país', () => {
    const entries = Object.entries(alerts.distritos);
    for (const [key] of entries) expect(index.values[key], key).toBeDefined();
    expect(entries.filter(([, e]) => e.nivel === 'fuerte')).toHaveLength(6);
    expect(entries.filter(([, e]) => e.nivel === 'sobre_pais')).toHaveLength(11);
    expect(alerts.vence > alerts.auditada).toBe(true);
  });

  it('lee el distrito del detalle que produjo el índice', () => {
    expect(districtKeyFromDetail(lookup(index, 'Tirrases', 'Curridabat').detalle_criminalidad))
      .toBe('curridabat|tirrases');
    expect(districtKeyFromDetail(index.missing.detalle_criminalidad)).toBe('');
  });

  it('marca distritos que el índice pinta como de menor incidencia', () => {
    for (const [zone, canton] of [
      ['Tirrases', 'Curridabat'],
      ['San Juan de Dios', 'Desamparados'],
      ['San Rafael Arriba', 'Desamparados'],
    ]) {
      expect(lookup(index, zone, canton).indice_seguridad).toContain('Incidencia menor');
      expect(alertAt(zone, canton)?.level).toBe('sobre_pais');
    }
  });

  it('distingue niveles y distritos homónimos', () => {
    expect(alertAt('Hatillo', 'San José')?.level).toBe('fuerte');
    expect(alertAt('Río Azul', 'La Unión')?.level).toBe('fuerte');
    expect(alertAt('La Uruca', 'San José')?.district).toBe('Uruca');
    expect(alertAt('San Rafael', 'La Unión')?.level).toBe('sobre_pais');
    expect(alertAt('San Rafael', 'Montes de Oca')).toBeNull();
    expect(alertAt('Sabanilla', 'Montes de Oca')).toBeNull();
  });

  it('usa la zona del anuncio cuando no se identificó el distrito', () => {
    const alert = getHomicideAlert(
      { secDetail: index.missing.detalle_criminalidad, zone: 'Pavas (Rohrmoser)', canton: 'San José' },
      DURING
    );
    expect(alert?.district).toBe('Pavas');
    expect(getHomicideAlert({ secDetail: '', zone: 'Curridabat', canton: 'Curridabat' }, DURING)).toBeNull();
  });

  it('explica la evidencia y el vencimiento, y no se oculta al vencer', () => {
    const alert = alertAt('Tirrases', 'Curridabat')!;
    expect(homicideAlertSummary(alert)).toMatch(/Tirrases: 12 homicidios .* 1,25 veces la nacional/);
    expect(alert.expired).toBe(false);
    expect(homicideAlertValidity(alert)).toContain('vigente hasta el 21-mar-2027');
    expect(alertAt('Tirrases', 'Curridabat', new Date('2027-03-21T12:00:00Z'))?.expired).toBe(false);
    const expired = alertAt('Tirrases', 'Curridabat', new Date('2027-03-22T12:00:00Z'));
    expect(expired?.expired).toBe(true);
    expect(homicideAlertValidity(expired!)).toContain('Revisión vencida');
  });
});

describe('Correo semanal', () => {
  it('no usa verde, califica la menor incidencia y muestra la alerta', () => {
    const tirrases = lookup(index, 'Tirrases', 'Curridabat');
    const { html } = buildWeeklyReportHtml(
      {
        nuevas_estrictas: [
          {
            zona_exacta: 'Tirrases',
            canton: 'Curridabat',
            indice_seguridad: tirrases.indice_seguridad,
            detalle_criminalidad: tirrases.detalle_criminalidad,
            telefono_contacto: 'Sin teléfono',
            url: 'https://example.com/a',
          },
        ],
        nuevas_flexibles: [
          {
            zona_exacta: 'Sabanilla',
            canton: 'Montes de Oca',
            porcentaje_ajuste: '80%',
            indice_seguridad: 'Datos insuficientes',
            url: 'https://example.com/b',
          },
        ],
      },
      'https://example.com'
    );
    expect(html).not.toContain('#166534');
    expect(html).not.toMatch(/Incidencia menor/);
    expect(html).toContain(LOW_INCIDENCE_LABEL);
    expect(html).toContain('Homicidios por encima del país · Tirrases');
    // "80%" shares the cell, but the score is read only from "N/10".
    expect(html).not.toMatch(/<span style="color:#(?:991b1b|854d0e);font-weight:700">80%/);
  });
});
