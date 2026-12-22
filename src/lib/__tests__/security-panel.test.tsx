import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import huella from '../security-model-huella.json';
import { SecurityDetail } from '@/components/SecurityPanel';
import { MODEL_META, assessSecurity, type DimKey } from '../security-model';
import { compare, type Recount } from '../security-freshness-check';
import { failedReport } from '../security-freshness-store';

const NOW = new Date('2026-12-22T13:00:00Z');
const rc = (): Recount => ({
  districts: structuredClone(huella.n) as Recount['districts'],
  national: { ...(huella.nacional as Record<DimKey, number>) },
  maxDate: '2026-10-08',
});

describe('Detalle de seguridad con la verificación del OIJ', () => {
  const hatillo = assessSecurity('Hatillo', 'San José', NOW);

  it('muestra los conteos revisados del distrito de la propiedad', () => {
    const r = rc();
    r.districts['san jose|hatillo'].hom += 3;
    const html = renderToStaticMarkup(<SecurityDetail a={hatillo} freshness={compare(r, [], NOW)} />);
    expect(html).toContain('El OIJ revisó datos de este distrito');
    expect(html).toContain(`Hatillo, homicidios: ${huella.n['san jose|hatillo'].hom} → ${huella.n['san jose|hatillo'].hom + 3} casos`);
  });

  it('no muestra revisiones de otros distritos y dice cuándo se verificó', () => {
    const r = rc();
    r.districts['san jose|carmen'].hom += 1;
    const html = renderToStaticMarkup(<SecurityDetail a={hatillo} freshness={compare(r, [], NOW)} />);
    expect(html).not.toContain('El OIJ revisó');
    expect(html).toContain('verificado contra el OIJ el 22-dic-2026');
  });

  it('al día, con meses nuevos, con falla y sin verificación', () => {
    const ok = compare(rc(), [], NOW);
    expect(renderToStaticMarkup(<SecurityDetail a={hatillo} freshness={ok} />)).toContain('22-dic-2026: sin cambios');
    const nuevo = compare({ ...rc(), maxDate: '2026-12-02' }, [], NOW);
    expect(renderToStaticMarkup(<SecurityDetail a={hatillo} freshness={nuevo} />)).toContain('el OIJ ya tiene datos hasta nov-2026');
    const failed = failedReport(ok, new Error('x'), NOW);
    expect(renderToStaticMarkup(<SecurityDetail a={hatillo} freshness={failed} />)).toContain('la última verificación contra el OIJ falló');
    expect(renderToStaticMarkup(<SecurityDetail a={hatillo} />)).toContain('sin verificación automática todavía');
    expect(MODEL_META.version).toBe(ok.modelVersion);
  });
});
