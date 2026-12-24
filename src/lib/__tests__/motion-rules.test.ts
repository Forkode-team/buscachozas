import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Plan de animaciones, fase 1: nada se mueve solo y el movimiento no trae color.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
const motion = readFileSync(join(process.cwd(), 'src/lib/animations.ts'), 'utf8');

describe('reglas del movimiento', () => {
  it('solo el giro de recarga corre en bucle', () => {
    const loops = [...css.matchAll(/animation:\s*([a-zA-Z-]+)[^;]*infinite/g)].map((m) => m[1]);
    expect(loops.filter((name) => name !== 'spin')).toEqual([]);
  });

  it('las animaciones no escriben colores a mano', () => {
    expect(motion.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it('sin chispas, brillos ni tarjetas que aparecen al bajar', () => {
    expect(motion).not.toMatch(/spark|shimmer|animateCardReveal/i);
    expect(css).not.toMatch(/match-spark|match-burst|matchShimmer|card-matched-flash/);
  });
});
