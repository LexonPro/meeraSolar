import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody, requireActiveAdmin } from '../../../lib/admin-helpers';
import { checkRateLimit } from '../../../lib/rate-limit';
import { createSupabaseServerClient } from '../../../lib/supabase';

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  '123456789012',
  'qwertyuiop12',
  'adminadmin12',
  'meerasolar12',
  'meerasolar123',
]);

const passwordSchema = z.object({
  password: z
    .string()
    .min(12, 'New password must be at least 12 characters long.')
    .max(128, 'Password is too long.')
    .refine((v) => v.trim().length >= 12, 'Password cannot be mostly whitespace.')
    .refine(
      (v) => !COMMON_WEAK_PASSWORDS.has(v.toLowerCase()) && !/^(.)\1+$/.test(v),
      'Choose a stronger, unique password.'
    ),
});

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rl = checkRateLimit(`update-password:${admin.userId}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many password update attempts. Please try again later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 4 * 1024);
  const parsed = passwordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter a valid new password.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) {
    return jsonResponse({ error: 'Authentication service unavailable.' }, 503);
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return jsonResponse(
      { error: 'Unable to update password. Please ensure it meets requirements and try again.' },
      400
    );
  }

  return jsonResponse({ ok: true, message: 'Password updated successfully.' });
};
