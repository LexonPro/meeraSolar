import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody } from '../../lib/admin-helpers';
import { checkRateLimit, getClientIp } from '../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../lib/supabase';
import { enquirySubmissionSchema } from '../../lib/validation';

export const POST: APIRoute = async ({ request }) => {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`enquiry:${ip}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      {
        saved: false,
        code: 'RATE_LIMITED',
        message: 'Too many enquiry requests. Please wait a few minutes or call +91 7800559676.',
      },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) {
    return jsonResponse(
      { saved: false, code: 'INVALID_JSON', message: 'Invalid request payload.' },
      400
    );
  }

  const parsed = enquirySubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      {
        saved: false,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Please check your form details.',
        issues: z.flattenError(parsed.error).fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;

  // Honeypot trap — reject without storing or tipping off bots with a specific honeypot code
  if (data.botcheck && data.botcheck.length > 0) {
    return jsonResponse(
      { saved: false, message: 'Unable to submit your enquiry. Please call or WhatsApp us.' },
      400
    );
  }

  // Basic automated fast-submit filter (< 1.5s from page render)
  if (data.form_started_at && Date.now() - data.form_started_at < 1500) {
    return jsonResponse(
      {
        saved: false,
        code: 'TOO_FAST',
        message: 'Submission arrived too quickly. Please review your details and try again.',
      },
      400
    );
  }

  const phoneRl = checkRateLimit(`enquiry-phone:${data.phone}`, 4, 15 * 60_000);
  if (!phoneRl.allowed) {
    return jsonResponse(
      {
        saved: false,
        code: 'RATE_LIMITED',
        message: 'Too many enquiries submitted for this number. Please try again shortly.',
      },
      429,
      { 'Retry-After': String(phoneRl.retryAfterSeconds) }
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse(
      {
        saved: false,
        code: 'DB_NOT_CONFIGURED',
        message: 'Database storage is not yet configured. Please supply Supabase credentials.',
      },
      503
    );
  }

  try {
    // Duplicate submission protection (same phone + service + message within 60 seconds)
    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    const { data: recentDuplicate } = await supabase
      .from('enquiries')
      .select('id')
      .eq('phone', data.phone)
      .eq('service_requested', data.service_requested)
      .eq('message', data.message)
      .gte('created_at', oneMinuteAgo)
      .limit(1);

    if (recentDuplicate && recentDuplicate.length > 0) {
      return jsonResponse(
        {
          saved: false,
          code: 'DUPLICATE_SUBMISSION',
          message: 'This enquiry was already submitted moments ago. We have recorded it.',
        },
        409
      );
    }

    const { data: inserted, error } = await supabase
      .from('enquiries')
      .insert({
        name: data.name,
        phone: data.phone,
        email: data.email,
        service_requested: data.service_requested,
        message: data.message,
        source_page: data.source_page,
        status: 'new',
        notes: '',
      })
      .select('id')
      .single();

    if (error || !inserted) {
      return jsonResponse(
        {
          saved: false,
          code: 'DB_ERROR',
          message: 'Unable to save your enquiry right now. Please contact us on WhatsApp or phone.',
        },
        500
      );
    }

    return jsonResponse({ saved: true, id: inserted.id }, 201);
  } catch {
    return jsonResponse(
      {
        saved: false,
        code: 'DB_ERROR',
        message: 'Unable to save your enquiry right now. Please contact us on WhatsApp or phone.',
      },
      500
    );
  }
};
