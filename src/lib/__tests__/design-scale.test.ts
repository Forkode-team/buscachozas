import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fase 3: la escala corta solo se sostiene si nadie vuelve a agregar
// tamaños o radios sueltos. Esta prueba hace de regla de estilos.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

const values = (prop: string) =>
  [...css.matchAll(new RegExp(`${prop}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());

describe('escala de diseño', () => {
  it('usa solo los cinco tamaños de letra', () => {
    const stray = values('font-size').filter(
      (v) => !/^var\(--fs-(xs|sm|md|lg|xl)\)$/.test(v) && !/^[0-9.]+em$/.test(v) && v !== 'inherit'
    );
    expect(stray).toEqual([]);
  });

  it('usa solo los dos radios, más círculos y píldoras', () => {
    const ok = /^(0|50%|999px|var\(--r-(control|card)\)( var\(--r-card\) 0 0)?|calc\(var\(--r-card\) - 1px\) calc\(var\(--r-card\) - 1px\) 0 0|0 0 0 7px)$/;
    const stray = values('border-radius').filter((v) => !ok.test(v));
    expect(stray).toEqual([]);
  });
});

describe('sombras con motivo', () => {
  it('solo hay sombra en lo que flota; el resto son anillos de foco o selección', () => {
    const ok =
      /^(none|var\(--shadow(-float|-photo)?\)|(inset )?0 0 0 [0-9.]+(px)? (var\(--[a-z-]+\)|rgba\([^)]*\)))( !important)?$/;
    const stray = values('box-shadow')
      .map((v) => v.replace(/\s+/g, ' '))
      .filter((v) => !ok.test(v));
    expect(stray).toEqual([]);
  });
});
