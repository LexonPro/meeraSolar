import crypto from 'node:crypto';
import { z } from 'zod';
import { indianPhoneSchema, isValidIsoDate, normalizeIndianPhone, stripControlChars } from './validation';

/**
 * Exact 7 ordered installation stages mandated by Meera Solar Feature 3.
 */
export const TRACKING_STAGES = [
  'enquiry_received',
  'site_inspection',
  'quotation_approval',
  'material_procurement',
  'installation',
  'testing_and_commissioning',
  'project_completed',
] as const;

export type TrackingStage = (typeof TRACKING_STAGES)[number];

export const STAGE_LABELS: Record<TrackingStage, string> = {
  enquiry_received: 'Enquiry received',
  site_inspection: 'Site inspection',
  quotation_approval: 'Quotation approval',
  material_procurement: 'Material procurement',
  installation: 'Installation',
  testing_and_commissioning: 'Testing and commissioning',
  project_completed: 'Project completed',
};

export const STAGE_ORDER: Record<TrackingStage, number> = {
  enquiry_received: 1,
  site_inspection: 2,
  quotation_approval: 3,
  material_procurement: 4,
  installation: 5,
  testing_and_commissioning: 6,
  project_completed: 7,
};

export const TRACKING_STATUSES = ['pending', 'in_progress', 'completed', 'on_hold'] as const;
export type TrackingStatus = (typeof TRACKING_STATUSES)[number];

export const STATUS_LABELS: Record<TrackingStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
  on_hold: 'On hold',
};

export const NOTIFICATION_TYPES = [
  'project_created',
  'site_inspection_completed',
  'quotation_approved',
  'material_procurement_started',
  'material_procurement_completed',
  'installation_started',
  'installation_completed',
  'testing_commissioning_completed',
  'project_completed',
  'completion_date_changed',
  'installation_delayed',
  'verification_code',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * 32-character ambiguity-free alphabet (excludes 0, 1, I, O) -> 32^12 = 2^60 entropy (~1.15e18 combinations).
 * Tracking IDs are identifiers only, NEVER authentication credentials.
 */
const TRACKING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TRACKING_ID_REGEX = /^MS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
export const INSTALLATION_MEDIA_BUCKET = 'installation-media';

export function generateTrackingId(): string {
  const bytes = crypto.randomBytes(12);
  let raw = '';
  for (let i = 0; i < 12; i += 1) {
    raw += TRACKING_ALPHABET[bytes[i] % TRACKING_ALPHABET.length];
  }
  return `MS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeTrackingId(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

export const trackingIdSchema = z
  .string()
  .trim()
  .transform((v) => normalizeTrackingId(v))
  .refine((v) => TRACKING_ID_REGEX.test(v), {
    message: 'Enter a valid tracking ID in the format MS-XXXX-XXXX-XXXX.',
  });

export const trackingStageSchema = z.enum(TRACKING_STAGES);
export const trackingStatusSchema = z.enum(TRACKING_STATUSES);

/**
 * Normalizes either a registered Indian mobile number (+91...) or email (lowercase).
 */
export function normalizeContact(
  raw: string
): { type: 'email' | 'phone'; value: string } | null {
  const cleaned = stripControlChars(raw, false).trim();
  if (!cleaned) return null;

  if (cleaned.includes('@')) {
    const email = cleaned.toLowerCase();
    if (email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { type: 'email', value: email };
    }
    return null;
  }

  const phone = normalizeIndianPhone(cleaned);
  if (phone) return { type: 'phone', value: phone };
  return null;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `******${digits.slice(-4)}`;
}

export function isInstallationDelayed(
  expectedCompletionDate: string | null | undefined,
  overallStatus: TrackingStatus,
  now = new Date()
): boolean {
  if (!expectedCompletionDate || overallStatus === 'completed') return false;
  const todayIso = now.toISOString().slice(0, 10);
  return expectedCompletionDate < todayIso;
}

export interface TransitionCheckResult {
  allowed: boolean;
  isCorrection: boolean;
  error?: string;
}

/**
 * Enforces sequential stage progression.
 * - Moving forward by 1 stage (or staying on the same stage) is a standard transition.
 * - Jumping forward by >1 stage is rejected to prevent accidentally skipping mandatory checks.
 * - Moving backward to an earlier stage requires explicit `allowCorrection = true` AND a non-empty reason (logged in audit trail).
 */
export function validateStageTransition(
  fromStage: TrackingStage,
  toStage: TrackingStage,
  options: { allowCorrection?: boolean; reason?: string } = {}
): TransitionCheckResult {
  const fromOrder = STAGE_ORDER[fromStage];
  const toOrder = STAGE_ORDER[toStage];

  if (toOrder === fromOrder) {
    return { allowed: true, isCorrection: false };
  }

  if (toOrder === fromOrder + 1) {
    return { allowed: true, isCorrection: false };
  }

  if (toOrder > fromOrder + 1) {
    return {
      allowed: false,
      isCorrection: false,
      error: `Cannot skip directly from "${STAGE_LABELS[fromStage]}" to "${STAGE_LABELS[toStage]}". Complete stages in order.`,
    };
  }

  // Backward move (admin correction)
  if (!options.allowCorrection) {
    return {
      allowed: false,
      isCorrection: true,
      error: 'Moving back to an earlier stage requires confirming an administrative correction with a reason.',
    };
  }

  const trimmedReason = (options.reason || '').trim();
  if (trimmedReason.length < 5) {
    return {
      allowed: false,
      isCorrection: true,
      error: 'Provide a correction reason (at least 5 characters) for the audit trail.',
    };
  }

  return { allowed: true, isCorrection: true };
}

export function deriveNotificationTypeForStageUpdate(
  stage: TrackingStage,
  completionStatus: TrackingStatus
): NotificationType | null {
  if (stage === 'site_inspection' && completionStatus === 'completed') {
    return 'site_inspection_completed';
  }
  if (stage === 'quotation_approval' && completionStatus === 'completed') {
    return 'quotation_approved';
  }
  if (stage === 'material_procurement' && completionStatus === 'in_progress') {
    return 'material_procurement_started';
  }
  if (stage === 'material_procurement' && completionStatus === 'completed') {
    return 'material_procurement_completed';
  }
  if (stage === 'installation' && completionStatus === 'in_progress') {
    return 'installation_started';
  }
  if (stage === 'installation' && completionStatus === 'completed') {
    return 'installation_completed';
  }
  if (stage === 'testing_and_commissioning' && completionStatus === 'completed') {
    return 'testing_commissioning_completed';
  }
  if (stage === 'project_completed' && completionStatus === 'completed') {
    return 'project_completed';
  }
  if (completionStatus === 'on_hold') {
    return 'installation_delayed';
  }
  return null;
}

export const convertEnquirySchema = z.object({
  enquiry_id: z.uuid('Select a valid enquiry to convert.'),
  project_title: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(3, 'Project title must be at least 3 characters.').max(140)),
  location: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2, 'Enter the installation locality.').max(140)),
  project_category: z.enum(['residential', 'commercial', 'industrial']).default('residential'),
  system_type: z
    .enum(['on-grid', 'hybrid', 'off-grid', 'commercial', 'maintenance'])
    .default('on-grid'),
  capacity_kw: z
    .union([z.coerce.number('Enter a valid capacity in kW.').positive().max(100000), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  expected_completion_date: z
    .union([
      z.string().refine(isValidIsoDate, 'Enter a valid calendar date (YYYY-MM-DD).'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  quotation_id: z.union([z.uuid(), z.literal(''), z.null()]).optional().transform((v) => v || null),
});

export const updateTrackingProgressSchema = z.object({
  stage: trackingStageSchema,
  completion_status: trackingStatusSchema,
  overall_status: trackingStatusSchema.optional(),
  customer_description: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(1000))
    .optional(),
  customer_summary: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(1500))
    .optional(),
  internal_notes: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(2000))
    .optional(),
  tracking_internal_notes: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(4000))
    .optional(),
  allow_correction: z.boolean().optional().default(false),
  reason: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(500))
    .optional()
    .default(''),
  notify_customer: z.boolean().optional().default(true),
});

export const updateCompletionEstimateSchema = z.object({
  expected_completion_date: z
    .union([
      z.string().refine(isValidIsoDate, 'Enter a valid calendar date (YYYY-MM-DD).'),
      z.literal(''),
      z.null(),
    ])
    .transform((v) => (v === '' ? null : v)),
  mark_delayed: z.boolean().optional().default(false),
  reason: z
    .string()
    .transform((v) => stripControlChars(v, true).trim())
    .pipe(z.string().max(500))
    .optional()
    .default(''),
  notify_customer: z.boolean().optional().default(true),
});

export const requestCodeSchema = z.object({
  tracking_id: trackingIdSchema,
  contact: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .refine((v) => normalizeContact(v) !== null, {
      message: 'Enter your registered 10-digit mobile number or email address.',
    }),
});

export const verifyCodeSchema = z.object({
  tracking_id: trackingIdSchema,
  contact: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .refine((v) => normalizeContact(v) !== null, {
      message: 'Enter your registered 10-digit mobile number or email address.',
    }),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

export const customerSafeProjectSchema = z.object({
  phone: indianPhoneSchema,
});

export function isSafeInstallationStoragePath(storagePath: string): boolean {
  if (!storagePath || storagePath.length > 260) return false;
  if (storagePath.startsWith('/') || storagePath.includes('\\') || storagePath.includes('..')) {
    return false;
  }
  return /^installations\/[0-9a-f-]{36}\/[a-z_]+\/[0-9a-f-]{36}\.webp$/i.test(storagePath);
}

export function buildInstallationMediaPath(projectId: string, stage: TrackingStage): string {
  const safeUuid = z.uuid().parse(projectId);
  const safeStage = trackingStageSchema.parse(stage);
  return `installations/${safeUuid}/${safeStage}/${crypto.randomUUID()}.webp`;
}

export function sanitizeInstallationFilename(original: string): string {
  const base = original.split(/[\\/]/).pop() || 'progress-photo';
  return base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .slice(0, 120);
}

export interface TrackingDashboardMetrics {
  total: number;
  enquiry_received: number;
  site_inspection_pending: number;
  quotation_approval_pending: number;
  material_procurement: number;
  installation_in_progress: number;
  testing_and_commissioning: number;
  completed: number;
  delayed: number;
}
