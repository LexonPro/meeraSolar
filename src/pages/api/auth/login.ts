import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody, sanitizeSafeAdminRedirect } from '../../../lib/admin-helpers';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseServerClient, isSupabaseConfigured } from '../../../lib/supabase';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
  next: z.string().optional(),
});

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!isSupabaseConfigured()) {
    return jsonResponse(
      {
        error:
          'Supabase authentication is not yet configured. Add PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_ANON_KEY to your environment.',
      },
      503
    );
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-login:${ip}`, 8, 15 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many login attempts. Please wait before trying again.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request);
  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter a valid email and password.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) {
    return jsonResponse({ error: 'Authentication service unavailable.' }, 503);
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return jsonResponse({ error: 'Invalid email or password.' }, 401);
  }

  // Strictly enforce allowlisted active admin membership
  const { data: adminRow, error: adminErr } = await supabase
    .from('admin_users')
    .select('user_id, role, is_active')
    .eq('user_id', data.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (adminErr || !adminRow) {
    await supabase.auth.signOut();
    return jsonResponse(
      { error: 'This account is not authorized to access the admin dashboard.' },
      403
    );
  }

  return jsonResponse({
    ok: true,
    redirectTo: sanitizeSafeAdminRedirect(parsed.data.next),
  });
};
