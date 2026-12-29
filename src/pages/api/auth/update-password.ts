import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody, requireActiveAdmin } from '../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../lib/supabase';

const passwordSchema = z.object({
  password: z
    .string()
    .min(12, 'New password must be at least 12 characters long.')
    .max(128, 'Password is too long.'),
});

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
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
    return jsonResponse({ error: error.message || 'Unable to update password.' }, 400);
  }

  return jsonResponse({ ok: true, message: 'Password updated successfully.' });
};
