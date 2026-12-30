import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../lib/supabase';

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request);
  if (supabase) {
    await supabase.auth.signOut({ scope: 'global' }).catch(() => {});
  }
  return jsonResponse({ ok: true, redirectTo: '/admin/login' });
};
