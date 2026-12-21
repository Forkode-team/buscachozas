import crypto from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function extractBearerToken(request: Request): string {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export function verifySyncKeyValue(
  provided: string,
  expected = process.env.ALQUILERES_SYNC_KEY || ''
): boolean {
  const cleanExpected = expected.trim();
  const cleanProvided = provided.trim();
  if (cleanExpected.length < 32 || !cleanProvided) return false;
  return safeEqual(cleanProvided, cleanExpected);
}

export function verifySyncKey(request: Request, bodySyncKey?: string): boolean {
  const bearer = extractBearerToken(request);
  const candidate = bearer || (typeof bodySyncKey === 'string' ? bodySyncKey : '');
  return verifySyncKeyValue(candidate);
}

export function verifyCronSecret(
  request: Request,
  expected = process.env.CRON_SECRET || ''
): boolean {
  const cleanExpected = expected.trim();
  const bearer = extractBearerToken(request);
  if (!cleanExpected || !bearer) return false;
  return safeEqual(bearer, cleanExpected);
}
