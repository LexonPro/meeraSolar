import crypto from 'node:crypto';

export function generateQuotationAccessToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = hashQuotationAccessToken(token);
  return { token, hash };
}

export function hashQuotationAccessToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function verifyQuotationAccessToken(token: string, expectedHashHex: string): boolean {
  if (!token || token.length < 32 || !/^[a-f0-9]{64}$/i.test(expectedHashHex)) {
    return false;
  }
  const actualBuf = Buffer.from(hashQuotationAccessToken(token), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function isValidQuotationNumber(value: string): boolean {
  return /^[A-Z0-9-]+-[0-9]{4}-[0-9]{6,}$/.test(value.trim());
}
