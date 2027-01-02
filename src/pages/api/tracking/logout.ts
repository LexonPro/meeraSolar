import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import { createSupabaseAdminClient } from '../../../lib/supabase';
import {
  clearTrackingSessionCookie,
  hashTrackingSessionToken,
  readTrackingSessionCookie,
} from '../../../lib/tracking-security';

export const POST: APIRoute = async ({ cookies }) => {
  const token = readTrackingSessionCookie(cookies);
  if (token) {
    const supabase = createSupabaseAdminClient();
    if (supabase) {
      await supabase
        .from('installation_tracking_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('token_hash', hashTrackingSessionToken(token))
        .is('revoked_at', null);
    }
  }
  clearTrackingSessionCookie(cookies);
  return jsonResponse({ logged_out: true });
};
