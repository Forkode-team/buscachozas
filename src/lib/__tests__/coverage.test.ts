import { describe, expect, it } from 'vitest';
import model from '../security-model.json';
import { inCoverage } from '../coverage';
import { defaults, hiddenBy } from '../precaution';
import { assessSecurity, securityPayload } from '../security-model';
import { pendingNotices, reviews } from '../location-review';

const now = new Date('2026-12-23T06:00:00Z');

describe('Cobertura y confianza', () => {
  it.each(['Los Guido', 'LOS GUÍDOS (Desamparados)', 'Desamparados', 'Damas', 'San Miguel',
    'Cerca de Gravilias', 'Gravilias (Los Guido)', 'Gravilias / Damas', 'Gravilias (sin confirmar)'])(
    'descarta %s sin importar la preferencia de precaución', zone => {
      expect(inCoverage(zone, 'Desamparados')).toBe(false);
      expect(securityPayload(zone, 'Desamparados', now).oculta_por_defecto).toBe(true);
    });
  it('distingue cantones, no autoriza por fragmentos y conserva Gravilias', () => {
    expect(inCoverage('Gravilias (El Porvenir)', 'Desamparados')).toBe(true);
    expect(inCoverage('Las Gravilias', 'Desamparados')).toBe(true);
    expect(inCoverage('Los Guido', 'San José')).toBe(false);
    expect(inCoverage('San Vicente', 'Moravia')).toBe(true);
    expect(inCoverage('San Vicente', 'Otro')).toBe(false);
    expect(inCoverage('San Pedro', 'Montes de Oca')).toBe(true);
  });
  it('verifica la coherencia de la alerta para los 55 distritos', () => {
    for (const d of Object.values(model.distritos)) {
      expect(d.poblacion_incierta).toBe(d.alertas.some((x:string) => x.startsWith('Población incierta')));
      const a = assessSecurity(d.distrito, d.canton, now);
      if (a.candidates.some(c=>c.poblacion_incierta)) {
        expect(a.confidence).toBe('Baja');
        expect(a.slug).not.toBe('fav');
        expect(hiddenBy(a, false, defaults)).not.toBeNull();
      }
    }
  });
  it('diferencia alcance, incertidumbre y violencia letal', () => {
    expect(securityPayload('Los Guido','Desamparados',now)).toMatchObject({
      en_cobertura:false, confianza:'Baja', oculta_por_defecto:true, excluida:false,
    });
    for (const [zone, canton] of [['Sabanilla','Montes de Oca'],['León XIII','Tibás']]) {
      expect(securityPayload(zone,canton,now)).toMatchObject({en_cobertura:true,confianza:'Baja',oculta_por_defecto:true});
    }
  });
  it('una categoría contradictoria no confirma otra dirección', () => {
    const a = assessSecurity('Gravilias (El Porvenir)', 'Desamparados', now, '0392c7d81305');
    expect(a.confidence).toBe('Baja');
    expect(a.locationWarning).toContain('Tres Ríos');
    expect(a.candidates.map(d => d.key)).toEqual(['desamparados|gravilias']);
    expect(hiddenBy(a, false, defaults)).not.toBeNull();
  });
  it('retira los avisos cuando el corte llega al mes del hecho', () => {
    const keys = ['curridabat|granadilla'];
    expect(pendingNotices(keys, '2026-09','2026-12-04')).toHaveLength(0);
    expect(pendingNotices(keys, '2026-09','2026-12-23')[0].sources).toHaveLength(2);
    expect(pendingNotices(keys, '2026-12','2027-01-01')).toHaveLength(0);
    expect(pendingNotices(['curridabat|sanchez'],'2026-09','2026-12-23')).toHaveLength(0);
  });
  it('conserva el peor caso de las ubicaciones en conflicto y no lo traslada a otras fichas', () => {
    for (const [id, review] of Object.entries(reviews)) {
      const a = assessSecurity(review.label,'',now,id);
      expect(a.candidates.length).toBe(review.keys.length);
      expect(a.precision).toBe('ambigua');
      expect(a.confidence).toBe('Baja');
    }
    expect(assessSecurity('San Vicente','Moravia',now).candidates).toHaveLength(1);
    expect(assessSecurity('Sabanilla','Montes de Oca',now,'6fb1ef225fff').slug).toBe('alta');
  });
});
