import type { APIRoute } from 'astro';
import { jsonResponse, parseJsonBody } from '../../../lib/admin-helpers';
import { normalizeContact, verifyCodeSchema } from '../../../lib/installation-tracking';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';
import {
  generateTrackingSessionToken,
  hashContact,
  setTrackingSessionCookie,
  TRACKING_SESSION_TTL_MINUTES,
  verifyOtp,
} from '../../../lib/tracking-security';

const GENERIC_AUTH_FAILURE = 'Verification failed. Check your tracking ID, contact, and code.';

export const POST: APIRoute = async ({ request, cookies }) => {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`track-ver-ip:${ip}`, 10, 15 * 60_000);
  if (!ipRl.allowed) {
    return jsonResponse(
      { error: 'Too many verification attempts. Please wait and try again.' },
      429,
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 8 * 1024);
  if (!rawBody) {
    return jsonResponse({ error: 'Invalid request payload.' }, 400);
  }

  const parsed = verifyCodeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter valid verification details.' },
      400
    );
  }

  const contact = normalizeContact(parsed.data.contact);
  if (!contact) {
    return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
  }

  const trackingHash = hashContact(parsed.data.tracking_id);
  const contactHash = hashContact(contact.value);
  const pairRl = checkRateLimit(`track-ver-pair:${trackingHash}:${contactHash}`, 6, 15 * 60_000);
  if (!pairRl.allowed) {
    return jsonResponse(
      { error: 'Too many verification attempts. Please request a new code later.' },
      429,
      { 'Retry-After': String(pairRl.retryAfterSeconds) }
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse(
      { error: 'Tracking service is temporarily unavailable.' },
      503
    );
  }

  try {
    const { data: record } = await supabase
      .from('installation_tracking')
      .select('id, project_id, customer_phone, customer_email')
      .eq('tracking_id', parsed.data.tracking_id)
      .maybeSingle();

    const contactMatches =
      record &&
      ((contact.type === 'phone' && record.customer_phone === contact.value) ||
        (contact.type === 'email' &&
          record.customer_email &&
          record.customer_email.toLowerCase() === contact.value));

    if (!contactMatches || !record) {
      return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
    }

    const { data: challenge } = await supabase
      .from('installation_verification_challenges')
      .select('id, otp_salt, otp_hash, attempts, max_attempts, expires_at, consumed_at')
      .eq('tracking_record_id', record.id)
      .eq('contact_hash', contactHash)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!challenge) {
      return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
    }

    if (
      new Date(challenge.expires_at).getTime() <= Date.now() ||
      challenge.attempts >= challenge.max_attempts
    ) {
      await supabase
        .from('installation_verification_challenges')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', challenge.id);
      return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
    }

    // Increment attempt counter atomically BEFORE checking OTP to resist concurrent brute-forcing
    const nextAttempts = (challenge.attempts || 0) + 1;
    const { data: bumped } = await supabase
      .from('installation_verification_challenges')
      .update({ attempts: nextAttempts })
      .eq('id', challenge.id)
      .lt('attempts', challenge.max_attempts)
      .is('consumed_at', null)
      .select('id')
      .maybeSingle();

    if (!bumped) {
      return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
    }

    const valid = verifyOtp(parsed.data.code, challenge.otp_salt, challenge.otp_hash);
    if (!valid) {
      if (nextAttempts >= challenge.max_attempts) {
        await supabase
          .from('installation_verification_challenges')
          .update({ consumed_at: new Date().toISOString() })
          .eq('id', challenge.id);
      }
      return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
    }

    await supabase
      .from('installation_verification_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', challenge.id);

    const { token, hash } = generateTrackingSessionToken();
    const expiresAt = new Date(Date.now() + TRACKING_SESSION_TTL_MINUTES * 60_000).toISOString();

    const { error: sessErr } = await supabase
      .from('installation_tracking_sessions')
      .insert({
        tracking_record_id: record.id,
        project_id: record.project_id,
        token_hash: hash,
        expires_at: expiresAt,
      });

    if (sessErr) {
      return jsonResponse({ error: 'Unable to start verification session.' }, 500);
    }

    setTrackingSessionCookie(cookies, token);
    return jsonResponse({
      verified: true,
      expires_at: expiresAt,
    });
  } catch {
    return jsonResponse({ error: GENERIC_AUTH_FAILURE }, 401);
  }
};
