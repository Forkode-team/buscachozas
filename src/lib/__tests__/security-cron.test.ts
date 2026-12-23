import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/cron/revalidate/route';
import { syncSecurityColumns } from '../security-store';
import { revalidateActiveListings } from '../revalidator';
import { sendWeeklyReportEmail } from '../mailer';

vi.mock('../security-store', () => ({ syncSecurityColumns: vi.fn() }));
vi.mock('../revalidator', () => ({ revalidateActiveListings: vi.fn() }));
vi.mock('../mailer', () => ({ sendWeeklyReportEmail: vi.fn() }));

function request(auth = true) {
  vi.stubEnv('CRON_SECRET', 'x'.repeat(40));
  return new Request('https://example.org/api/cron/revalidate', {
    headers: auth ? { Authorization: 'Bearer ' + 'x'.repeat(40) } : {},
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('Revisión diaria de fuentes y anuncios', () => {
  it('protege las dos operaciones mediante el secreto del cron', async () => {
    expect((await GET(request(false))).status).toBe(401);
    expect(syncSecurityColumns).not.toHaveBeenCalled();
    expect(revalidateActiveListings).not.toHaveBeenCalled();
  });

  it('alinea las columnas de seguridad con el modelo auditado aunque no haya bajas', async () => {
    vi.mocked(syncSecurityColumns).mockResolvedValueOnce({
      model: '2026-12-21', total: 5, pending: 4, updated: 4,
    });
    vi.mocked(revalidateActiveListings).mockResolvedValueOnce({ checked: 4, pendingCount: 0, remaining: 0, bajas: [] });
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect((await result.json()).security.updated).toBe(4);
    expect(syncSecurityColumns).toHaveBeenCalledWith(true);
    expect(sendWeeklyReportEmail).not.toHaveBeenCalled();
  });

  it('señala que falló la fuente sin perder el reporte de bajas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(syncSecurityColumns).mockRejectedValueOnce(new Error('CSV incompleto'));
    vi.mocked(revalidateActiveListings).mockResolvedValueOnce({
      checked: 4, pendingCount: 0, remaining: 0, bajas: [{ id_hash: 'test', motivo: 'HTTP 410' }],
    });
    const result = await GET(request());
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ security: null, bajasCount: 1, notified: true });
    expect(sendWeeklyReportEmail).toHaveBeenCalledOnce();
  });
});
