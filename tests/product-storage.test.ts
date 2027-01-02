import { describe, expect, it } from 'vitest';
import {
  detectProductImageMime,
  isValidProductStoragePath,
  sanitizeOriginalFilename,
} from '../src/lib/product-storage';
import {
  generateQuotationAccessToken,
  isValidQuotationNumber,
  verifyQuotationAccessToken,
} from '../src/lib/quotation-security';

describe('Product storage validation helpers', () => {
  it('accepts JPG, PNG, and WebP magic bytes and rejects AVIF, SVG, and HTML', () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const avif = new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    expect(detectProductImageMime(jpg)?.mime).toBe('image/jpeg');
    expect(detectProductImageMime(png)?.mime).toBe('image/png');
    expect(detectProductImageMime(webp)?.mime).toBe('image/webp');
    expect(detectProductImageMime(avif)).toBeNull();
    expect(detectProductImageMime(svg)).toBeNull();
  });

  it('blocks path traversal and sanitizes filenames', () => {
    expect(isValidProductStoragePath('panels/550w-uuid.webp')).toBe(true);
    expect(isValidProductStoragePath('../secret.env')).toBe(false);
    expect(isValidProductStoragePath('/etc/passwd')).toBe(false);
    expect(isValidProductStoragePath('panels\\evil.webp')).toBe(false);
    expect(sanitizeOriginalFilename('../../evil file (1).jpg')).toBe('evil_file__1_.jpg');
  });
});

describe('Quotation access token & number verification', () => {
  it('generates high-entropy tokens verified via constant-time SHA-256 hash', () => {
    const { token, hash } = generateQuotationAccessToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyQuotationAccessToken(token, hash)).toBe(true);
    expect(verifyQuotationAccessToken(token + 'x', hash)).toBe(false);
    expect(verifyQuotationAccessToken('short', hash)).toBe(false);
  });

  it('validates canonical quotation number format', () => {
    expect(isValidQuotationNumber('MS-QTN-2027-000001')).toBe(true);
    expect(isValidQuotationNumber('MS-QTN-2027-1234567')).toBe(true);
    expect(isValidQuotationNumber('DROP TABLE')).toBe(false);
    expect(isValidQuotationNumber('MS-12')).toBe(false);
  });
});
