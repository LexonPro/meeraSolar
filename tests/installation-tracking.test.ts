import { describe, expect, it } from 'vitest';
import {
  buildInstallationMediaPath,
  convertEnquirySchema,
  deriveNotificationTypeForStageUpdate,
  generateTrackingId,
  isInstallationDelayed,
  isSafeInstallationStoragePath,
  maskEmail,
  maskPhone,
  normalizeContact,
  requestCodeSchema,
  TRACKING_ID_REGEX,
  TRACKING_STAGES,
  updateCompletionEstimateSchema,
  updateTrackingProgressSchema,
  validateStageTransition,
  verifyCodeSchema,
} from '../src/lib/installation-tracking';
import {
  buildNotificationContent,
  buildNotificationDedupeKey,
} from '../src/lib/tracking-notifications';
import {
  generateOtpCode,
  generateOtpSalt,
  generateTrackingSessionToken,
  hashContact,
  hashOtp,
  hashTrackingSessionToken,
  verifyOtp,
} from '../src/lib/tracking-security';

describe('Feature 3 — Installation tracking domain & ID generation', () => {
  it('generates unique CSPRNG non-sequential tracking IDs matching MS-XXXX-XXXX-XXXX', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const id = generateTrackingId();
      expect(TRACKING_ID_REGEX.test(id)).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBe(200);
  });

  it('defines the exact 7 installation stages in mandatory order', () => {
    expect(TRACKING_STAGES).toEqual([
      'enquiry_received',
      'site_inspection',
      'quotation_approval',
      'material_procurement',
      'installation',
      'testing_and_commissioning',
      'project_completed',
    ]);
  });

  it('enforces sequential stage transitions and requires reason for corrections', () => {
    expect(validateStageTransition('enquiry_received', 'site_inspection').allowed).toBe(true);
    expect(validateStageTransition('site_inspection', 'site_inspection').allowed).toBe(true);

    // Skipping stages blocked
    const skip = validateStageTransition('enquiry_received', 'installation');
    expect(skip.allowed).toBe(false);

    // Moving backward without confirmation blocked
    const backNoConfirm = validateStageTransition('installation', 'site_inspection');
    expect(backNoConfirm.allowed).toBe(false);
    expect(backNoConfirm.isCorrection).toBe(true);

    // Moving backward without reason blocked
    const backNoReason = validateStageTransition('installation', 'site_inspection', {
      allowCorrection: true,
      reason: 'no',
    });
    expect(backNoReason.allowed).toBe(false);

    // Moving backward with confirmation + valid reason allowed
    const backValid = validateStageTransition('installation', 'site_inspection', {
      allowCorrection: true,
      reason: 'Re-verifying roof shadow layout after customer edit.',
    });
    expect(backValid.allowed).toBe(true);
    expect(backValid.isCorrection).toBe(true);
  });

  it('normalizes and masks mobile/email contacts safely', () => {
    expect(normalizeContact('9876543210')).toEqual({ type: 'phone', value: '+919876543210' });
    expect(normalizeContact('098765-43210')).toEqual({ type: 'phone', value: '+919876543210' });
    expect(normalizeContact('Customer@Example.COM')).toEqual({
      type: 'email',
      value: 'customer@example.com',
    });
    expect(normalizeContact('12345')).toBeNull();
    expect(maskPhone('+919876543210')).toBe('******3210');
    expect(maskEmail('customer@example.com')).toBe('cu***@example.com');
  });

  it('detects delayed installations accurately', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    expect(isInstallationDelayed('2027-01-05', 'in_progress', now)).toBe(true);
    expect(isInstallationDelayed('2027-01-05', 'completed', now)).toBe(false);
    expect(isInstallationDelayed('2027-01-15', 'in_progress', now)).toBe(false);
    expect(isInstallationDelayed(null, 'in_progress', now)).toBe(false);
  });

  it('builds safe private installation-media storage paths and rejects path traversal', () => {
    const projectId = '00000000-0000-4000-8000-000000000001';
    const path = buildInstallationMediaPath(projectId, 'site_inspection');
    expect(isSafeInstallationStoragePath(path)).toBe(true);
    expect(isSafeInstallationStoragePath('../etc/passwd')).toBe(false);
    expect(isSafeInstallationStoragePath('/installations/a/b.webp')).toBe(false);
    expect(isSafeInstallationStoragePath('installations/000/site_inspection/bad.exe')).toBe(false);
    expect(
      isSafeInstallationStoragePath(
        'installations/00000000-0000-4000-8000-000000000001/site_inspection/../../x.webp'
      )
    ).toBe(false);
  });

  it('validates Zod schemas cleanly', () => {
    expect(
      convertEnquirySchema.safeParse({
        enquiry_id: '00000000-0000-4000-8000-000000000010',
        project_title: '5kW Residential Rooftop',
        location: 'Jaunpur',
        capacity_kw: 5,
      }).success
    ).toBe(true);

    expect(
      updateTrackingProgressSchema.safeParse({
        stage: 'site_inspection',
        completion_status: 'completed',
        notify_customer: true,
      }).success
    ).toBe(true);

    expect(
      updateCompletionEstimateSchema.safeParse({
        expected_completion_date: '2027-02-30',
      }).success
    ).toBe(false);

    expect(
      requestCodeSchema.safeParse({
        tracking_id: 'MS-ABCD-EFGH-2345',
        contact: '9876543210',
      }).success
    ).toBe(true);

    expect(
      verifyCodeSchema.safeParse({
        tracking_id: 'MS-ABCD-EFGH-2345',
        contact: '9876543210',
        code: '12345',
      }).success
    ).toBe(false);
  });
});

describe('Feature 3 — OTP hashing, sessions, and notification safety', () => {
  it('verifies salted HMAC OTP codes in constant time and rejects invalid inputs', () => {
    const otp = generateOtpCode();
    expect(otp).toMatch(/^\d{6}$/);
    const salt = generateOtpSalt();
    const digest = hashOtp(otp, salt);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain(otp);

    expect(verifyOtp(otp, salt, digest)).toBe(true);
    expect(verifyOtp('000000' === otp ? '111111' : '000000', salt, digest)).toBe(false);
    expect(verifyOtp(otp, generateOtpSalt(), digest)).toBe(false);
    expect(verifyOtp('123', salt, digest)).toBe(false);
    expect(verifyOtp(otp, salt, 'not-a-hex-digest')).toBe(false);
  });

  it('generates opaque 256-bit session tokens and deterministic contact hashes', () => {
    const { token, hash } = generateTrackingSessionToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hashTrackingSessionToken(token)).toBe(hash);
    expect(hashContact('User@Example.com')).toBe(hashContact('user@example.com'));
  });

  it('maps stage transitions to notification events without leaking tokens in URLs', () => {
    expect(deriveNotificationTypeForStageUpdate('site_inspection', 'completed')).toBe(
      'site_inspection_completed'
    );
    expect(deriveNotificationTypeForStageUpdate('installation', 'in_progress')).toBe(
      'installation_started'
    );
    expect(deriveNotificationTypeForStageUpdate('installation', 'on_hold')).toBe(
      'installation_delayed'
    );
    expect(deriveNotificationTypeForStageUpdate('project_completed', 'completed')).toBe(
      'project_completed'
    );

    const msg = buildNotificationContent('site_inspection_completed', {
      trackingId: 'MS-ABCD-EFGH-2345',
    });
    expect(msg.body).toContain('/track-installation');
    expect(msg.body).not.toMatch(/token=|code=|otp=/i);

    const k1 = buildNotificationDedupeKey('trk-1', 'email', 'project_created', 'initial');
    const k2 = buildNotificationDedupeKey('trk-1', 'email', 'project_created', 'initial');
    expect(k1).toBe(k2);
  });
});
