import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';

function getEnv(name: string): string | undefined {
  const fromImportMeta = (import.meta.env as Record<string, string | undefined>)[name];
  const fromProcess = typeof process !== 'undefined' ? process.env[name] : undefined;
  const value = (fromImportMeta ?? fromProcess)?.trim();
  return value && value.length > 0 ? value : undefined;
}

export function getSupabaseUrl(): string | undefined {
  return getEnv('PUBLIC_SUPABASE_URL');
}

export function getSupabaseAnonKey(): string | undefined {
  return getEnv('PUBLIC_SUPABASE_ANON_KEY');
}

export function getSupabaseServiceRoleKey(): string | undefined {
  return getEnv('SUPABASE_SERVICE_ROLE_KEY');
}

export function getStorageBucketName(): string {
  return getEnv('SUPABASE_STORAGE_BUCKET') || 'project-media';
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const anon = getSupabaseAnonKey();
  return Boolean(
    url &&
      anon &&
      !url.includes('your-project-ref') &&
      !anon.includes('your_supabase_anon_key')
  );
}

export function isServiceRoleConfigured(): boolean {
  const key = getSupabaseServiceRoleKey();
  return Boolean(isSupabaseConfigured() && key && !key.includes('your_supabase_service_role_key'));
}

export function isProductionCookie(): boolean {
  return import.meta.env.PROD || process.env.NODE_ENV === 'production';
}

/**
 * Request-scoped Supabase client wired to Astro cookies (HttpOnly + SameSite=Lax + Secure in prod).
 */
export function createSupabaseServerClient(
  cookies: AstroCookies,
  request: Request
): SupabaseClient | null {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey || !isSupabaseConfigured()) return null;

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get('Cookie') ?? '').map((cookie) => ({
          name: cookie.name,
          value: cookie.value ?? '',
        }));
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        const secure = isProductionCookie();
        for (const { name, value, options } of cookiesToSet) {
          cookies.set(name, value, {
            ...(options ?? {}),
            httpOnly: true,
            sameSite: 'lax',
            secure,
            path: '/',
          });
        }
      },
    },
  });
}

/**
 * Public read-only anon client (no cookies) for edge-cacheable public SSR pages.
 */
export function createSupabasePublicClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey || !isSupabaseConfigured()) return null;

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * SERVER-ONLY service-role client. Never import this in browser scripts.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey || !isServiceRoleConfigured()) return null;

  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Verifies the user via Supabase Auth's `getUser()` (server-verified JWT, not just cookies)
 * AND checks active membership in `public.admin_users`.
 */
export async function getVerifiedAdmin(
  cookies: AstroCookies,
  request: Request
): Promise<App.AdminSession | null> {
  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return null;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data: adminRow, error: adminError } = await supabase
    .from('admin_users')
    .select('user_id, email, full_name, role, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (adminError || !adminRow) return null;

  return {
    userId: adminRow.user_id,
    email: adminRow.email,
    fullName: adminRow.full_name,
    role: adminRow.role === 'owner' ? 'owner' : 'admin',
  };
}
