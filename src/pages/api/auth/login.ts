import type { APIRoute } from 'astro';
import { z } from 'zod';
import { jsonResponse, parseJsonBody, sanitizeSafeAdminRedirect } from '../../../lib/admin-helpers';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseServerClient, isSupabaseConfigured } from '../../../lib/supabase';

const loginSchema = z.object({
  email: z.email('Enter a valid email address.').trim().max(160),
  password: z.string().min(1, 'Enter your password.').max(128, 'Password is too long.'),
  next: z.string().max(240).optional(),
});

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!isSupabaseConfigured()) {
    return jsonResponse(
      { error: 'Authentication service is not currently available.' },
      503
    );
  }

  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`admin-login-ip:${ip}`, 10, 15 * 60_000);
  if (!ipRl.allowed) {
    return jsonResponse(
      { error: 'Too many login attempts. Please wait before trying again.' },
      429,
      { 'Retry-After': String(ipRl.retryAfterSeconds) }
    );
  }

  const rawBody = await parseJsonBody(request, 8 * 1024);
  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter a valid email and password.' },
      400
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const acctRl = checkRateLimit(`admin-login-acct:${ip}:${normalizedEmail}`, 5, 15 * 60_000);
  if (!acctRl.allowed) {
    return jsonResponse(
      { error: 'Too many login attempts for this account. Please wait before trying again.' },
      429,
      { 'Retry-After': String(acctRl.retryAfterSeconds) }
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) {
    return jsonResponse({ error: 'Authentication service unavailable.' }, 503);
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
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
