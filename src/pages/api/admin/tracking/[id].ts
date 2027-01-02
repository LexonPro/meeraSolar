import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import {
  deriveNotificationTypeForStageUpdate,
  isInstallationDelayed,
  maskEmail,
  maskPhone,
  STAGE_ORDER,
  updateTrackingProgressSchema,
  validateStageTransition,
  type TrackingStage,
  type TrackingStatus,
} from '../../../../lib/installation-tracking';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../../../lib/supabase';
import { signInstallationMediaPaths } from '../../../../lib/tracking-media';
import { emitInstallationNotification } from '../../../../lib/tracking-notifications';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: tracking, error } = await supabase
    .from('installation_tracking')
    .select(
      '*, projects(id, title, slug, location, city, state, system_type, project_category, capacity_kw, completion_date, status, project_status)'
    )
    .eq('id', idCheck.data)
    .maybeSingle();

  if (error || !tracking) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  const [milestonesRes, mediaRes, auditRes, notifRes] = await Promise.all([
    supabase
      .from('installation_milestones')
      .select('*')
      .eq('tracking_record_id', tracking.id)
      .order('stage_order', { ascending: true }),
    supabase
      .from('media')
      .select(
        'id, milestone_id, storage_path, alt_text, original_filename, caption, image_category, is_customer_visible, is_private, created_by, created_at'
      )
      .eq('project_id', tracking.project_id)
      .eq('is_private', true)
      .order('created_at', { ascending: false }),
    supabase
      .from('installation_audit_logs')
      .select('*')
      .eq('tracking_record_id', tracking.id)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('installation_notifications')
      .select(
        'id, notification_type, channel, recipient, subject, message, delivery_status, provider, attempt_count, last_error, sent_at, created_at'
      )
      .eq('tracking_record_id', tracking.id)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const adminClient = createSupabaseAdminClient() ?? supabase;
  const rawMedia = mediaRes.data ?? [];
  const signedMap = await signInstallationMediaPaths(
    adminClient,
    rawMedia.map((m) => m.storage_path)
  );

  const photos = rawMedia.map((m) => ({
    id: m.id,
    milestone_id: m.milestone_id,
    alt_text: m.alt_text,
    original_filename: m.original_filename,
    caption: m.caption,
    image_category: m.image_category,
    is_customer_visible: m.is_customer_visible,
    created_at: m.created_at,
    signed_url: signedMap.get(m.storage_path) || null,
  }));

  const notifications = (notifRes.data ?? []).map((n) => ({
    ...n,
    recipient:
      n.channel === 'email' ? maskEmail(n.recipient) : maskPhone(n.recipient),
  }));

  return jsonResponse({
    tracking: {
      ...tracking,
      is_delayed: isInstallationDelayed(
        tracking.expected_completion_date,
        tracking.overall_status as TrackingStatus
      ),
    },
    milestones: milestonesRes.data ?? [],
    photos,
    audit_logs: auditRes.data ?? [],
    notifications,
  });
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = updateTrackingProgressSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid tracking update payload.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('installation_tracking')
    .select('*')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  const d = parsed.data;
  const fromStage = existing.current_stage as TrackingStage;
  const transition = validateStageTransition(fromStage, d.stage, {
    allowCorrection: d.allow_correction,
    reason: d.reason,
  });

  if (!transition.allowed) {
    return jsonResponse({ error: transition.error || 'Invalid stage transition.' }, 400);
  }

  const { data: milestoneRow } = await supabase
    .from('installation_milestones')
    .select('*')
    .eq('tracking_record_id', existing.id)
    .eq('stage', d.stage)
    .maybeSingle();

  if (!milestoneRow) {
    return jsonResponse({ error: 'Milestone row missing for this installation stage.' }, 404);
  }

  const completedAt =
    d.completion_status === 'completed'
      ? milestoneRow.completed_at || new Date().toISOString()
      : null;

  const milestoneUpdates: Record<string, unknown> = {
    completion_status: d.completion_status,
    completed_at: completedAt,
    updated_by: admin.userId,
  };
  if (d.customer_description !== undefined) {
    milestoneUpdates.customer_description = d.customer_description;
  }
  if (d.internal_notes !== undefined) {
    milestoneUpdates.internal_notes = d.internal_notes;
  }

  const { error: msErr } = await supabase
    .from('installation_milestones')
    .update(milestoneUpdates)
    .eq('id', milestoneRow.id);

  if (msErr) {
    return jsonResponse({ error: 'Failed to update installation milestone.' }, 500);
  }

  const nextOverallStatus: TrackingStatus =
    d.overall_status ??
    (d.stage === 'project_completed' && d.completion_status === 'completed'
      ? 'completed'
      : d.completion_status === 'on_hold'
        ? 'on_hold'
        : 'in_progress');

  const headerUpdates: Record<string, unknown> = {
    current_stage: d.stage,
    overall_status: nextOverallStatus,
    last_updated_by: admin.userId,
  };
  if (d.customer_summary !== undefined) headerUpdates.customer_summary = d.customer_summary;
  if (d.tracking_internal_notes !== undefined) {
    headerUpdates.internal_notes = d.tracking_internal_notes;
  }

  const { data: updatedTracking, error: trErr } = await supabase
    .from('installation_tracking')
    .update(headerUpdates)
    .eq('id', existing.id)
    .select('*')
    .single();

  if (trErr) {
    return jsonResponse({ error: 'Failed to update installation tracking status.' }, 500);
  }

  // Keep linked Project Showcase lifecycle synchronized without auto-publishing publicly
  if (d.stage === 'project_completed' && d.completion_status === 'completed') {
    await supabase
      .from('projects')
      .update({
        project_status: 'completed',
        completion_date: new Date().toISOString().slice(0, 10),
        updated_by: admin.userId,
      })
      .eq('id', existing.project_id);
  } else if (transition.isCorrection && STAGE_ORDER[d.stage] < 7) {
    await supabase
      .from('projects')
      .update({
        project_status: 'draft',
        status: 'draft',
        updated_by: admin.userId,
      })
      .eq('id', existing.project_id)
      .eq('project_status', 'completed');
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: existing.id,
    project_id: existing.project_id,
    action: transition.isCorrection ? 'stage_correction' : 'stage_transition',
    stage: d.stage,
    previous_value: {
      current_stage: existing.current_stage,
      overall_status: existing.overall_status,
      milestone_status: milestoneRow.completion_status,
    },
    new_value: {
      current_stage: d.stage,
      overall_status: nextOverallStatus,
      milestone_status: d.completion_status,
    },
    reason: d.reason || (transition.isCorrection ? 'Administrative correction' : ''),
    actor_user_id: admin.userId,
  });

  let notifications: Array<{ channel: string; status: string }> = [];
  if (d.notify_customer) {
    const notifType = deriveNotificationTypeForStageUpdate(d.stage, d.completion_status);
    if (notifType) {
      const adminClient = createSupabaseAdminClient() ?? supabase;
      const dispatched = await emitInstallationNotification(adminClient, {
        trackingRecordId: existing.id,
        projectId: existing.project_id,
        trackingId: existing.tracking_id,
        customerEmail: existing.customer_email,
        customerPhone: existing.customer_phone,
        type: notifType,
        qualifier: `${d.stage}:${d.completion_status}:${updatedTracking.updated_at.slice(0, 16)}`,
        expectedCompletionDate: existing.expected_completion_date,
        note: d.customer_description || undefined,
      });
      notifications = dispatched.map((o) => ({ channel: o.channel, status: o.result.status }));
    }
  }

  return jsonResponse({ tracking: updatedTracking, notifications });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deleted, error } = await supabase
    .from('installation_tracking')
    .delete()
    .eq('id', idCheck.data)
    .select('id');

  if (error) return jsonResponse({ error: 'Failed to delete tracking record.' }, 500);
  if (!deleted || deleted.length === 0) {
    return jsonResponse({ error: 'Tracking record not found.' }, 404);
  }
  return jsonResponse({ deleted: true, id: idCheck.data });
};
