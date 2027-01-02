import type { APIRoute } from 'astro';
import { jsonResponse, parseJsonBody } from '../../../lib/admin-helpers';
import { normalizeContact, requestCodeSchema } from '../../../lib/installation-tracking';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';
import { dispatchVerificationOtp } from '../../../lib/tracking-notifications';
import {
  generateOtpCode,
  generateOtpSalt,
  hashContact,
  hashOtp,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MINUTES,
} from '../../../lib/tracking-security';

const GENERIC_SUCCESS_MESSAGE =
  'If the tracking ID and contact match our records, a verification code has been issued.';

export const POST: APIRoute = async ({ request }) => {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`track-req-ip:${ip}`, 6, 15 * 60_000);
  if (!ipRl.allowed) {
    return jsonResponse(
      { error: 'Too many verification requests. Please wait before trying again.' },
      429,
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 8 * 1024);
  if (!rawBody) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400);
  }

  const parsed = requestCodeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter a valid tracking ID and contact.' },
      400
    );
  }

  const contact = normalizeContact(parsed.data.contact);
  if (!contact) {
    return jsonResponse(
      { error: 'Enter your registered 10-digit mobile number or email address.' },
      400
    );
  }

  const trackingHash = hashContact(parsed.data.tracking_id);
  const contactHash = hashContact(contact.value);
  const targetRl = checkRateLimit(`track-req-id:${trackingHash}`, 5, 15 * 60_000);
  const contactRl = checkRateLimit(`track-req-ct:${contactHash}`, 5, 15 * 60_000);
  if (!targetRl.allowed || !contactRl.allowed) {
    return jsonResponse(
      { error: 'Too many verification requests. Please wait before trying again.' },
      429,
      { 'Retry-After': String(Math.max(targetRl.retryAfterSeconds, contactRl.retryAfterSeconds)) }
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse(
      { error: 'Tracking service is temporarily unavailable. Please contact Meera Solar.' },
      503
    );
  }

  try {
    const { data: record } = await supabase
      .from('installation_tracking')
      .select('id, project_id, tracking_id, customer_phone, customer_email')
      .eq('tracking_id', parsed.data.tracking_id)
      .maybeSingle();

    const matches =
      record &&
      ((contact.type === 'phone' && record.customer_phone === contact.value) ||
        (contact.type === 'email' &&
          record.customer_email &&
          record.customer_email.toLowerCase() === contact.value));

    if (!matches || !record) {
      // Uniform response prevents tracking ID & customer contact enumeration
      return jsonResponse({ requested: true, message: GENERIC_SUCCESS_MESSAGE }, 200);
    }

    // Invalidate prior unconsumed challenges for this tracking record + contact
    await supabase
      .from('installation_verification_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('tracking_record_id', record.id)
      .eq('contact_hash', contactHash)
      .is('consumed_at', null);

    const otpCode = generateOtpCode();
    const otpSalt = generateOtpSalt();
    const otpHash = hashOtp(otpCode, otpSalt);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString();

    const { data: challenge, error: insErr } = await supabase
      .from('installation_verification_challenges')
      .insert({
        tracking_record_id: record.id,
        contact_type: contact.type,
        contact_hash: contactHash,
        otp_salt: otpSalt,
        otp_hash: otpHash,
        attempts: 0,
        max_attempts: OTP_MAX_ATTEMPTS,
        expires_at: expiresAt,
      })
      .select('id')
      .single();

    if (insErr || !challenge) {
      return jsonResponse({ requested: true, message: GENERIC_SUCCESS_MESSAGE }, 200);
    }

    await dispatchVerificationOtp(supabase, {
      trackingRecordId: record.id,
      projectId: record.project_id,
      trackingId: record.tracking_id,
      contactType: contact.type,
      contactValue: contact.value,
      otpCode,
      challengeId: challenge.id,
    });

    return jsonResponse({ requested: true, message: GENERIC_SUCCESS_MESSAGE }, 200);
  } catch {
    return jsonResponse({ requested: true, message: GENERIC_SUCCESS_MESSAGE }, 200);
  }
};
