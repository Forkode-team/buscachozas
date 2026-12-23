import { describe, expect, it } from 'vitest';
import { assessSecurity, securityPayload, securityText, districtReasons } from '../security-model';
import { defaults, readPreferences, hiddenBy } from '../precaution';
import { supportedDeposit } from '../listing-facts';
import { parseListing } from '../parser';
import { recount } from '../security-freshness-check';

describe('Precauciones y atribución', () => {
  const a = assessSecurity('La Unión', 'La Unión');
  it('mantiene ocultas las alertas incluso con preferencias amplias', () => {
    const prefs = readPreferences(JSON.stringify({showHigh:true,showWeak:true,showExcluded:true,showAvoided:true}));
    expect(hiddenBy(a,false,prefs)).toBe('showExcluded');
    expect(hiddenBy(a,true,prefs)).toBe('showAvoided');
    expect(hiddenBy(a,false,{...prefs,showExcluded:true})).toBeNull();
    expect(readPreferences('invalid')).toEqual(defaults);
  });
  it('aplica independientemente los tres filtros', () => {
    const inter = {...a, excluded:false, slug:'inter' as const};
    expect(hiddenBy(inter,false,defaults)).toBe('showWeak');
    expect(hiddenBy({...inter,confidence:'Media'},false,defaults)).toBeNull();
    expect(hiddenBy({...inter,slug:'sin'},false,defaults)).toBe('showUnknown');
    expect(hiddenBy({...inter,slug:'alta'},false,{...defaults,showHigh:false})).toBe('showHigh');
    expect(hiddenBy({...inter,slug:'alta',confidence:'Media'},false,defaults)).toBeNull();
    expect(readPreferences('{"showHigh":false,"showWeak":true}')).toMatchObject({showHigh:true,showWeak:true});
    expect(readPreferences('{"version":2,"showHigh":false}').showHigh).toBe(false);
    expect(hiddenBy({...inter,slug:'alta'},false,{...defaults,showHigh:true})).toBe('showWeak');
  });
  it('separa asaltos en Tres Ríos y alerta letal de Río Azul, sin depender del orden', () => {
    const p = securityPayload('Tres Ríos (La Pitahaya)', 'La Unión');
    expect(p.distritos_alerta_letal).toEqual([]);
    expect(p.detalle_criminalidad).not.toContain('Río Azul');
    expect(p.indice_seguridad).toMatch(/7 distritos.*Asaltos a personas.*Tres Ríos/);
    const reversed = {...a, candidates:[...a.candidates].reverse()};
    expect(districtReasons(reversed)).toEqual(districtReasons(a));
    expect(securityText(reversed)).toBe(securityText(a));
    const multi = {...a, candidates:a.candidates.map(d => ({...d,alerta_letal:true}))};
    for (const d of a.candidates) expect(securityText(multi)).toContain(d.distrito);
  });
  it('no oculta las limitaciones de los datos detrás de pocos casos registrados', () => {
    const a = assessSecurity('Los Guido', 'Desamparados');
    expect(securityText(a)).toMatch(/población incierta/i);
    expect(securityText(a)).not.toMatch(/Favorable relativo/);
  });
  it('nunca confirma la cocina solo por el tipo de vivienda', () => {
    expect(parseListing({id_hash:'x', privacidad_confirmada:'apartamento_independiente',
      porcentaje_ajuste:'80% (Cocina por confirmar)'},0).privacy).toMatch(/Cocina privada por confirmar/);
  });
  it('exige importe o equivalencia para el depósito', () => {
    expect(supportedDeposit('250000','250000','250.000 + depósito')).toMatch(/por confirmar/);
    expect(supportedDeposit('250000','250000','')).toBe('Sin confirmar');
    expect(supportedDeposit('250000','250000','Depósito 1 mes de alquiler')).toBe('250000');
    expect(supportedDeposit('150000','250000','150.000 de depósito')).toBe('150000');
    expect(supportedDeposit('250000','250000','Depósito ₡150.000')).toMatch(/por confirmar/);
  });
  it('incluye tres categorías de motos una vez por dimensión', () => {
    const lines = ['', '/REPARTIDOR','/MENSAJERO/COBRADOR','/OTRA'].map(s =>
      'ROBO DE VEHICULO,X,2025-03-03,VEHICULO,MOTOCICLETA'+s+' [VEHICULO],X,,,SAN JOSE,SAN JOSE,HATILLO');
    const r = recount([lines.join('\n')], '2025-01','2025-12');
    expect(r.national).toMatchObject({vehiculo:4,moto:3});
    expect(r.districts['san jose|hatillo']).toMatchObject({vehiculo:4,moto:3});
  });
});
