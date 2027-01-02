import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import { updateCompletionEstimateSchema } from '../../../../../lib/installation-tracking';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../../../../lib/supabase';
import { emitInstallationNotification } from '../../../../../lib/tracking-notifications';

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const rawBody = await parseJsonBody(request, 8 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = updateCompletionEstimateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid completion estimate.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('installation_tracking')
    .select(
      'id, project_id, tracking_id, customer_email, customer_phone, expected_completion_date, overall_status'
    )
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  const d = parsed.data;
  const nextStatus = d.mark_delayed ? 'on_hold' : existing.overall_status;

  const { data: updated, error } = await supabase
    .from('installation_tracking')
    .update({
      expected_completion_date: d.expected_completion_date,
      overall_status: nextStatus,
      last_updated_by: admin.userId,
    })
    .eq('id', existing.id)
    .select('*')
    .single();

  if (error || !updated) {
    return jsonResponse({ error: 'Failed to update completion estimate.' }, 500);
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: existing.id,
    project_id: existing.project_id,
    action: 'estimate_updated',
    previous_value: {
      expected_completion_date: existing.expected_completion_date,
      overall_status: existing.overall_status,
    },
    new_value: {
      expected_completion_date: d.expected_completion_date,
      overall_status: nextStatus,
    },
    reason: d.reason || (d.mark_delayed ? 'Marked delayed/on hold' : 'Updated completion estimate'),
    actor_user_id: admin.userId,
  });

  let notifications: Array<{ channel: string; status: string }> = [];
  if (d.notify_customer) {
    const adminClient = createSupabaseAdminClient() ?? supabase;
    const notifType = d.mark_delayed ? 'installation_delayed' : 'completion_date_changed';
    const dispatched = await emitInstallationNotification(adminClient, {
      trackingRecordId: existing.id,
      projectId: existing.project_id,
      trackingId: existing.tracking_id,
      customerEmail: existing.customer_email,
      customerPhone: existing.customer_phone,
      type: notifType,
      qualifier: `${d.expected_completion_date || 'cleared'}:${d.mark_delayed ? 'delay' : 'est'}`,
      expectedCompletionDate: d.expected_completion_date,
      note: d.reason || undefined,
    });
    notifications = dispatched.map((o) => ({ channel: o.channel, status: o.result.status }));
  }

  return jsonResponse({ tracking: updated, notifications });
};
