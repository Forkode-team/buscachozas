import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { mapsLink, portalMap } from '../maps';
import { MapLinks } from '../../components/MapLinks';
import { parseListing } from '../parser';

const short = 'https://maps.app.goo.gl/abc123';
const expected = 'https://www.google.com/maps/search/?api=1&query=9.91%2C-84.05';
const geo = { '@type': 'GeoCoordinates', latitude: 9.91, longitude: -84.05 };
const listing = { '@type': 'Accommodation', geo };
const ld = (...nodes: object[]) => '<script type="application/ld+json">' +
  JSON.stringify({ '@graph': nodes }) + '</script>';

describe('Google Maps opcional', () => {
  it('solo admite destinos de Google Maps', () => {
    expect(mapsLink('Ubicación (' + short + ').')).toBe(short);
    expect(mapsLink(expected)).toBe(expected);
    expect(mapsLink('https://maps.google.com/?q=Tres+Rios')).toBeTruthy();
    for (const x of ['https://google.com.fake.org/maps?q=1','https://maps.app.goo.gl@fake.org/test',
      'http://maps.app.goo.gl/abc','https://google.com/url?q=test','https://www.google.com/maps/embed?key=123',
      'https://maps.app.goo.gl/', 'javascript:alert(1)']) expect(mapsLink(x)).toBe('');
  });
  it('extrae el punto de la vivienda y descarta ubicaciones contradictorias o de la agencia', () => {
    expect(portalMap(ld(listing))).toBe(expected);
    expect(portalMap(ld({ ...listing, description: short }))).toBe(short);
    expect(portalMap(ld({ '@type':'Organization', geo }))).toBe('');
    expect(portalMap(ld(listing, { ...listing, geo: { ...geo, longitude:-84.1 } }))).toBe('');
    expect(portalMap(ld({ ...listing, geo: { ...geo, latitude: 0 } }))).toBe('');
  });
  it('convierte el mapa incrustado sin copiar claves ni aceptar coordenadas vacías', () => {
    const frame = (q: string) => '<iframe src="https://www.google.com/maps/embed/v1/place?key=test&amp;q='+q+'"></iframe>';
    expect(portalMap(frame('9.91,-84.05'))).toBe(expected);
    expect(portalMap(frame('undefined,undefined'))).toBe('');
  });
  it('distingue enlaces compartidos de puntos aproximados y omite el control vacío', () => {
    const render = (raw: Record<string,string>) => renderToStaticMarkup(<MapLinks listing={parseListing({id_hash:'a',...raw},0)} />);
    expect(render({})).toBe('');
    const html = render({nota_brenda:short,maps_url:expected});
    expect(html).toContain(short);
    expect(html).toContain('Ubicación aproximada');
    expect(html).toContain('noopener noreferrer');
  });
});
