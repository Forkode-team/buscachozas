import { describe, expect, it } from 'vitest';
import { verifyCronSecret, verifySyncKeyValue } from '../auth';

const VALID_KEY = 'a'.repeat(64);

describe('auth', () => {
  it('accepts matching sync keys >= 32 chars and rejects short or mismatched keys', () => {
    expect(verifySyncKeyValue(VALID_KEY, VALID_KEY)).toBe(true);
    expect(verifySyncKeyValue('b'.repeat(64), VALID_KEY)).toBe(false);
    expect(verifySyncKeyValue('short', 'short')).toBe(false);
    expect(verifySyncKeyValue('', VALID_KEY)).toBe(false);
  });

  it('validates CRON_SECRET Bearer header', () => {
    const okReq = new Request('https://example.com/api/cron/revalidate', {
      headers: { Authorization: `Bearer ${VALID_KEY}` },
    });
    const badReq = new Request('https://example.com/api/cron/revalidate', {
      headers: { Authorization: 'Bearer wrong' },
    });
    const emptyReq = new Request('https://example.com/api/cron/revalidate');

    expect(verifyCronSecret(okReq, VALID_KEY)).toBe(true);
    expect(verifyCronSecret(badReq, VALID_KEY)).toBe(false);
    expect(verifyCronSecret(emptyReq, VALID_KEY)).toBe(false);
  });
});
