import { describe, expect, it } from 'vitest';
import { classifyDeadListing } from '../revalidator';

describe('revalidator', () => {
  it('flags HTTP 404/410/5xx as dead and ignores 401/403/429', () => {
    expect(classifyDeadListing('https://casa506.com/casa/1', 410, '')).toBe('HTTP 410');
    expect(classifyDeadListing('https://casa506.com/casa/1', 404, '')).toBe('HTTP 404');
    expect(classifyDeadListing('https://casa506.com/casa/1', 503, '')).toBe('HTTP 503');
    expect(classifyDeadListing('https://mercadotop.cr/listings/x', 403, '')).toBe('');
    expect(classifyDeadListing('https://mercadotop.cr/listings/x', 429, '')).toBe('');
  });

  it('detects Encuentra24 generic category redirect and title', () => {
    const url =
      'https://www.encuentra24.com/costa-rica-es/bienes-raices-alquiler-apartamentos/mi-apto/12345';
    expect(
      classifyDeadListing(
        url,
        200,
        '<html><title>Detalle</title><body></body></html>',
        'https://www.encuentra24.com/costa-rica-es/bienes-raices-alquiler-apartamentos'
      )
    ).toContain('Redirección genérica');

    expect(
      classifyDeadListing(
        url,
        200,
        '<html><title>Apartamentos Costa Rica | Alquiler de apartamentos en Costa Rica</title></html>'
      )
    ).toBe('Título genérico Encuentra24');
  });

  it('detects Spanish deactivated/unavailable banners', () => {
    expect(
      classifyDeadListing(
        'https://www.alquilacr.com/listings/abc',
        200,
        '<html><body><div>Este anuncio está desactivado</div></body></html>'
      )
    ).toBe('Anuncio desactivado/no disponible');

    expect(
      classifyDeadListing(
        'https://www.alquilacr.com/listings/abc',
        200,
        '<html><body><div>Anuncio no disponible</div></body></html>'
      )
    ).toBe('Anuncio desactivado/no disponible');

    expect(
      classifyDeadListing(
        'https://www.alquilacr.com/listings/abc',
        200,
        '<html><title>Apartamento 2 hab</title><body><div>Disponible inmediatamente</div></body></html>'
      )
    ).toBe('');
  });
});
