import { describe, expect, it } from 'vitest';
import { checkListing, classifyListing } from '../revalidator';

const url = 'https://casa506.com/casa/5340';
const ad = '<title>Apartamento</title><p>Alquiler ₡300.000</p>';
describe('Vigencia de enlaces', () => {
  it.each([404, 410])('da de baja HTTP %i', code => {
    expect(classifyListing(url, code, '').status).toBe('BAJA');
  });
  it.each([401, 403, 429, 500, 503])('conserva HTTP %i pendiente', code => {
    expect(classifyListing(url, code, ad).status).toBe('REVISAR');
  });
  it('reconoce la baja explícita, incluso cuando la página contiene sugerencias', () => {
    expect(classifyListing(url, 200, 'Este anuncio está desactivado ' + ad).status).toBe('BAJA');
    expect(classifyListing(url, 200, '<script>Anuncio no disponible</script>' + ad).status).toBe('FICHA');
  });
  it('separa páginas genéricas, vacías y bloqueadas', () => {
    for (const path of ['alquileres/san-pedro/2-habitaciones', 'bienes-raices-alquiler-casas/', '']) {
      expect(classifyListing(url, 200, ad, 'https://casa506.com/' + path).status).toBe('REVISAR');
    }
    expect(classifyListing(url, 200, '').status).toBe('REVISAR');
    expect(classifyListing(url, 200, '<title>Access denied</title>' + ad).status).toBe('REVISAR');
  });
  it('recupera una ficha después de un 503 o timeout', async () => {
    expect((await checkListing(url, async () => new Response('', {status:503}))).status).toBe('REVISAR');
    expect((await checkListing(url, async () => { throw Error('timeout'); })).status).toBe('REVISAR');
    expect((await checkListing(url, async () => new Response(ad))).status).toBe('FICHA');
  });
});
