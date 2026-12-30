import { describe, expect, it } from 'vitest';
import {
  detectImageMime,
  enquirySubmissionSchema,
  escapeCsvCell,
  isValidIsoDate,
  normalizeIndianPhone,
  safeUrlSchema,
  serviceInputSchema,
  stripControlChars,
  toSlug,
} from '../src/lib/validation';
import {
  isSameOriginRequest,
  sanitizePostgrestSearch,
  sanitizeSafeAdminRedirect,
} from '../src/lib/admin-helpers';
import { getIconSvg } from '../src/lib/icons';
import { checkRateLimit } from '../src/lib/rate-limit';

describe('Indian phone normalization', () => {
  it('normalizes valid 10-digit and prefixed Indian numbers', () => {
    expect(normalizeIndianPhone('7800559676')).toBe('+917800559676');
    expect(normalizeIndianPhone('+91 78005 59676')).toBe('+917800559676');
    expect(normalizeIndianPhone('07800559676')).toBe('+917800559676');
    expect(normalizeIndianPhone('91-9876543210')).toBe('+919876543210');
  });

  it('rejects invalid numbers', () => {
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('5800559676')).toBeNull(); // cannot start with 5
    expect(normalizeIndianPhone('+1 415 555 0100')).toBeNull();
    expect(normalizeIndianPhone('abcdefghij')).toBeNull();
  });
});

describe('enquirySubmissionSchema', () => {
  it('accepts a valid enquiry and normalizes phone & optional email', () => {
    const result = enquirySubmissionSchema.safeParse({
      name: '  Test User  ',
      phone: '98765 43210',
      email: '',
      service_requested: 'Residential Solar Installation',
      message: 'Need a roof survey in Lakhanpur.',
      source_page: '/contact',
      botcheck: '',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.phone).toBe('+919876543210');
      expect(result.data.email).toBeNull();
      expect(result.data.name).toBe('Test User');
    }
  });

  it('sanitizes external source_page values', () => {
    const result = enquirySubmissionSchema.safeParse({
      name: 'Asha',
      phone: '9876543210',
      service_requested: 'On-Grid Solar System',
      message: 'Checking feasibility',
      source_page: 'https://evil.example/phish',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.source_page).toBe('/');
    }
  });

  it('rejects invalid email and short message', () => {
    const res = enquirySubmissionSchema.safeParse({
      name: 'Asha',
      phone: '9876543210',
      email: 'not-an-email',
      service_requested: 'On-Grid Solar System',
      message: 'hi',
    });
    expect(res.success).toBe(false);
  });
});

describe('safeUrlSchema & slug helpers', () => {
  it('allows https/http and blocks javascript:/data: URLs', () => {
    expect(safeUrlSchema.safeParse('https://meera-solar.vercel.app').success).toBe(true);
    expect(safeUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(safeUrlSchema.safeParse('data:text/html,<script>').success).toBe(false);
  });

  it('generates clean lowercase slugs', () => {
    expect(toSlug('PM Surya Ghar Muft Bijli Yojana!')).toBe('pm-surya-ghar-muft-bijli-yojana');
  });
});

describe('detectImageMime (magic bytes)', () => {
  it('accepts valid JPEG, PNG, WebP, and AVIF headers', () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]);
    const avif = new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]);

    expect(detectImageMime(jpg)?.mime).toBe('image/jpeg');
    expect(detectImageMime(png)?.mime).toBe('image/png');
    expect(detectImageMime(webp)?.mime).toBe('image/webp');
    expect(detectImageMime(avif)?.mime).toBe('image/avif');
  });

  it('rejects SVG/HTML/executable payloads disguised as images', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const html = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    expect(detectImageMime(svg)).toBeNull();
    expect(detectImageMime(html)).toBeNull();
  });
});

describe('escapeCsvCell (formula injection protection)', () => {
  it('prefixes spreadsheet formula characters with apostrophe', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(escapeCsvCell('+917800559676')).toBe("'+917800559676");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('Normal text')).toBe('Normal text');
    expect(escapeCsvCell('Jaunpur, UP')).toBe('"Jaunpur, UP"');
  });
});

describe('admin helpers & rate limiting', () => {
  it('blocks open redirects in admin login next parameter', () => {
    expect(sanitizeSafeAdminRedirect('/admin/enquiries')).toBe('/admin/enquiries');
    expect(sanitizeSafeAdminRedirect('//evil.example')).toBe('/admin');
    expect(sanitizeSafeAdminRedirect('https://evil.example/admin')).toBe('/admin');
    expect(sanitizeSafeAdminRedirect('/\\evil')).toBe('/admin');
  });

  it('strips PostgREST operator characters from search queries', () => {
    expect(sanitizePostgrestSearch('ram,id.eq.1()%')).toBe('ram id.eq.1');
  });

  it('enforces sliding-window rate limits', () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('rejects cross-origin state-changing requests via isSameOriginRequest', () => {
    const same = new Request('https://meera-solar.vercel.app/api/admin/settings', {
      method: 'PATCH',
      headers: { Origin: 'https://meera-solar.vercel.app', 'Sec-Fetch-Site': 'same-origin' },
    });
    const crossOrigin = new Request('https://meera-solar.vercel.app/api/admin/settings', {
      method: 'PATCH',
      headers: { Origin: 'https://attacker.example', 'Sec-Fetch-Site': 'cross-site' },
    });
    const cookieNoHeaders = new Request('https://meera-solar.vercel.app/api/admin/enquiries?id=1', {
      method: 'DELETE',
      headers: { Cookie: 'sb-token=abc' },
    });
    expect(isSameOriginRequest(same, 'https://meera-solar.vercel.app', 'https://meera-solar.vercel.app')).toBe(true);
    expect(isSameOriginRequest(crossOrigin, 'https://meera-solar.vercel.app', 'https://meera-solar.vercel.app')).toBe(false);
    expect(isSameOriginRequest(cookieNoHeaders, 'https://meera-solar.vercel.app', 'https://meera-solar.vercel.app')).toBe(false);
  });

  it('validates real ISO calendar dates and strips unsafe control characters', () => {
    expect(isValidIsoDate('2025-06-24')).toBe(true);
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(stripControlChars('Hello\u0000\u0007World\nLine2', true)).toBe('HelloWorld\nLine2');
  });

  it('blocks prototype lookup in getIconSvg and non-allowlisted icon_name values', () => {
    const svg = getIconSvg('toString', 'icon" onclick="alert(1)', 20);
    expect(svg).not.toContain('native code');
    expect(svg).not.toContain('onclick="');
    expect(
      serviceInputSchema.safeParse({
        title: 'Valid Service',
        category: 'installation',
        summary: 'Valid summary text here.',
        description: 'Valid description text here.',
        suitable_for: 'Homeowners',
        icon_name: 'constructor',
      }).success
    ).toBe(false);
  });
});
