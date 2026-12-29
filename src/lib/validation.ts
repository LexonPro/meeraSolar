import { z } from 'zod';

/**
 * Normalizes an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Accepts 10-digit numbers starting with 6-9, or prefixed with 0, 91, or +91.
 * Rejects invalid formats.
 */
export function normalizeIndianPhone(input: string): string | null {
  const stripped = input.replace(/[\s\-().]/g, '');
  const match = stripped.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  if (!match) return null;
  return `+91${match[1]}`;
}

export const indianPhoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid 10-digit Indian mobile number.')
  .max(20, 'Phone number is too long.')
  .transform((val, ctx) => {
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
      });
      return z.NEVER;
    }
    return normalized;
  });

export const safeUrlSchema = z
  .string()
  .trim()
  .url('Enter a valid URL starting with https:// or http://.')
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Only http:// and https:// URLs are permitted.' }
  );

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain only lowercase letters, numbers, and hyphens.');

export function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export const enquirySubmissionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters).')
    .max(120, 'Name must be 120 characters or fewer.'),
  phone: indianPhoneSchema,
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Please enter a valid email address.',
    }),
  service_requested: z
    .string()
    .trim()
    .min(2, 'Please select a service.')
    .max(140, 'Service name is too long.'),
  message: z
    .string()
    .trim()
    .min(5, 'Please share a brief note about your requirement (at least 5 characters).')
    .max(2000, 'Message must be 2000 characters or fewer.'),
  source_page: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => {
      if (!v) return '/';
      return v.startsWith('/') ? v.slice(0, 120) : '/';
    }),
  // Honeypot — must stay empty for legitimate users
  botcheck: z.string().optional().default(''),
  // Optional client render timestamp for basic bot speed filtering
  form_started_at: z.number().int().positive().optional(),
});

export const enquiryStatusSchema = z.enum(['new', 'read', 'replied', 'archived']);

export const adminEnquiryUpdateSchema = z.object({
  status: enquiryStatusSchema.optional(),
  notes: z.string().max(2000).optional(),
});

export const serviceInputSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: slugSchema.optional(),
  category: z.enum(['installation', 'system', 'subsidy', 'maintenance']),
  summary: z.string().trim().min(10).max(300),
  description: z.string().trim().min(10).max(3000),
  suitable_for: z.string().trim().min(5).max(600),
  key_considerations: z.array(z.string().trim().min(2).max(300)).max(12).default([]),
  icon_name: z.string().trim().max(40).default('sun'),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_featured: z.boolean().default(false),
  is_published: z.boolean().default(true),
});

export const projectInputSchema = z.object({
  title: z.string().trim().min(3).max(140),
  slug: slugSchema.optional(),
  location: z.string().trim().min(2).max(140),
  system_type: z.enum(['on-grid', 'hybrid', 'off-grid', 'commercial', 'maintenance']),
  capacity_kw: z
    .union([z.coerce.number().positive().max(100000), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  completion_date: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  description: z.string().trim().max(3000).default(''),
  status: z.enum(['draft', 'published']).default('draft'),
  is_featured: z.boolean().default(false),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export const faqInputSchema = z.object({
  question: z.string().trim().min(5).max(260),
  answer: z.string().trim().min(10).max(2000),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_published: z.boolean().default(true),
});

export const settingsKeySchema = z.enum(['business', 'homepage', 'about', 'social', 'seo']);

export const businessSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  shortName: z.string().trim().min(2).max(80),
  established: z.string().trim().min(4).max(60),
  establishedIso: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  address: z.string().trim().min(10).max(300),
  streetAddress: z.string().trim().min(5).max(200),
  locality: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian PIN code.'),
  country: z.string().trim().min(2).max(60),
  phone: z.string().trim().min(10).max(24),
  phoneHref: z.string().trim().regex(/^\+?[0-9]{10,15}$/),
  whatsapp: z.string().trim().regex(/^[0-9]{10,15}$/, 'Use digits only with country code (e.g. 917800559676).'),
  email: z.string().trim().email().max(160),
  hours: z.string().trim().min(4).max(120),
  hoursNote: z.string().trim().max(240),
});

export const socialSettingsSchema = z.object({
  facebook: safeUrlSchema,
  instagram: safeUrlSchema,
  youtube: safeUrlSchema,
});

export const homepageSettingsSchema = z.object({
  heroEyebrow: z.string().trim().min(3).max(120),
  heroTitle: z.string().trim().min(5).max(160),
  heroDescription: z.string().trim().min(10).max(400),
  heroPrimaryCta: z.string().trim().min(2).max(60),
  heroSecondaryCta: z.string().trim().min(2).max(60),
  aboutSummary: z.string().trim().min(20).max(800),
});

export const aboutSettingsSchema = z.object({
  introTitle: z.string().trim().min(4).max(160),
  introBody: z.string().trim().min(20).max(1500),
  missionTitle: z.string().trim().min(2).max(80),
  missionBody: z.string().trim().min(20).max(1500),
  scopeBody: z.string().trim().min(20).max(1500),
});

export const seoSettingsSchema = z.object({
  defaultTitle: z.string().trim().min(5).max(120),
  defaultDescription: z.string().trim().min(20).max(300),
  homeTitle: z.string().trim().min(5).max(120),
  homeDescription: z.string().trim().min(20).max(300),
  aboutTitle: z.string().trim().min(5).max(120),
  aboutDescription: z.string().trim().min(20).max(300),
  servicesTitle: z.string().trim().min(5).max(120),
  servicesDescription: z.string().trim().min(20).max(300),
  projectsTitle: z.string().trim().min(5).max(120),
  projectsDescription: z.string().trim().min(20).max(300),
  contactTitle: z.string().trim().min(5).max(120),
  contactDescription: z.string().trim().min(20).max(300),
});

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Verifies real image format via magic bytes so renamed executables/HTML/SVGs are rejected.
 */
export function detectImageMime(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  // AVIF: ....ftypavif or ....ftypavis
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69 &&
    (bytes[11] === 0x66 || bytes[11] === 0x73)
  ) {
    return { mime: 'image/avif', ext: 'avif' };
  }

  return null;
}

/**
 * Neutralizes CSV formula injection (Excel/Sheets) and applies RFC 4180 quoting.
 */
export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
