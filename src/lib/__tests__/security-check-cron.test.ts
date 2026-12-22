import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/cron/security-check/route';
import { checkSecurityFreshness } from '../security-freshness-check';
import { latestFreshness, saveFreshness } from '../security-freshness-store';
import { sendSecurityFreshnessEmail } from '../mailer';
import type { FreshnessReport } from '../security-freshness';

vi.mock('../security-freshness-check', () => ({ checkSecurityFreshness: vi.fn() }));
vi.mock('../mailer', () => ({ sendSecurityFreshnessEmail: vi.fn() }));
vi.mock('../security-freshness-store', async (orig) => ({
  ...(await orig<typeof import('../security-freshness-store')>()),
  latestFreshness: vi.fn(),
  saveFreshness: vi.fn(),
}));

const base: FreshnessReport = {
  version: 1,
  checkedAt: '2026-12-22T13:00:00.000Z',
  modelVersion: '2026-12-21',
  windowTo: '2026-09',
  status: 'datos_nuevos',
  fechaMax: '2026-11-03',
  ultimoMesCompleto: '2026-10',
  mesesNuevos: 1,
  cambios: [],
  nacional: [],
  archivos: [],
};

function request(auth = true) {
  vi.stubEnv('CRON_SECRET', 'x'.repeat(40));
  return new Request('https://example.org/api/cron/security-check', {
    headers: auth ? { Authorization: 'Bearer ' + 'x'.repeat(40) } : {},
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('Verificación diaria contra el OIJ', () => {
  it('exige el secreto del cron', async () => {
    expect((await GET(request(false))).status).toBe(401);
    expect(checkSecurityFreshness).not.toHaveBeenCalled();
    expect(saveFreshness).not.toHaveBeenCalled();
  });

  it('guarda el resultado y avisa una vez cuando hay datos nuevos', async () => {
    vi.mocked(latestFreshness).mockResolvedValueOnce(null);
    vi.mocked(checkSecurityFreshness).mockResolvedValueOnce({ ...base });
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'datos_nuevos', notified: true });
    expect(sendSecurityFreshnessEmail).toHaveBeenCalledOnce();
    const saved = vi.mocked(saveFreshness).mock.calls[0][0];
    expect(saved.notificado).toBeTruthy();

    // Same finding the next day: saved again, not emailed again.
    vi.mocked(latestFreshness).mockResolvedValueOnce(saved);
    vi.mocked(checkSecurityFreshness).mockResolvedValueOnce({ ...base, checkedAt: '2026-12-23T13:00:00.000Z' });
    expect(await (await GET(request())).json()).toMatchObject({ notified: false });
    expect(sendSecurityFreshnessEmail).toHaveBeenCalledOnce();
    expect(vi.mocked(saveFreshness).mock.calls[1][0].notificado).toBe(saved.notificado);
  });

  it('si el correo falla, no lo marca como enviado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(latestFreshness).mockResolvedValueOnce(null);
    vi.mocked(checkSecurityFreshness).mockResolvedValueOnce({ ...base });
    vi.mocked(sendSecurityFreshnessEmail).mockRejectedValueOnce(new Error('SMTP'));
    expect(await (await GET(request())).json()).toMatchObject({ notified: false });
    expect(vi.mocked(saveFreshness).mock.calls[0][0].notificado).toBeNull();
  });

  it('una falla del OIJ se registra con 503 y sin correo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(latestFreshness).mockResolvedValueOnce({ ...base, status: 'al_dia', mesesNuevos: 0 });
    vi.mocked(checkSecurityFreshness).mockRejectedValueOnce(new Error('HTTP 503'));
    const res = await GET(request());
    expect(res.status).toBe(503);
    expect(sendSecurityFreshnessEmail).not.toHaveBeenCalled();
    expect(vi.mocked(saveFreshness).mock.calls[0][0]).toMatchObject({
      status: 'error',
      error: 'HTTP 503',
      ultimoOk: base.checkedAt,
    });
  });
});
