import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../../../../lib/supabase';
import { retryNotificationRecord } from '../../../../../lib/tracking-notifications';

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 4 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.notification_id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid notification ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  const adminClient = createSupabaseAdminClient();
  if (!supabase || !adminClient) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('installation_notifications')
    .select('id, tracking_record_id, project_id, notification_type')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Notification record not found.' }, 404);

  const result = await retryNotificationRecord(adminClient, existing.id);
  if (!result.ok) {
    return jsonResponse({ error: result.error || 'Retry failed.' }, 400);
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: existing.tracking_record_id,
    project_id: existing.project_id,
    action: 'notification_dispatched',
    new_value: {
      notification_id: existing.id,
      delivery_status: result.status,
    },
    reason: 'Administrator triggered safe notification retry.',
    actor_user_id: admin.userId,
  });

  return jsonResponse({ ok: true, status: result.status });
};
