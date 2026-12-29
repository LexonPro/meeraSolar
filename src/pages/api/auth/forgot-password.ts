import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody } from '../../../lib/admin-helpers';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { getCanonicalBaseUrl } from '../../../lib/seo';
import { createSupabaseServerClient, isSupabaseConfigured } from '../../../lib/supabase';

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!isSupabaseConfigured()) {
    return jsonResponse(
      { error: 'Supabase authentication is not yet configured.' },
      503
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`forgot-password:${ip}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many password reset requests. Please try again later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request);
  const parsed = forgotSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: 'Enter a valid email address.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) {
    return jsonResponse({ error: 'Authentication service unavailable.' }, 503);
  }

  const redirectTo = `${getCanonicalBaseUrl()}/admin/reset-password`;
  await supabase.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
    redirectTo,
  });

  // Always return a generic response to prevent account enumeration
  return jsonResponse({
    ok: true,
    message:
      'If an administrator account exists for that email address, a password reset link has been sent.',
  });
};
