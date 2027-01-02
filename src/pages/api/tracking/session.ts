import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import {
  isInstallationDelayed,
  type TrackingStatus,
} from '../../../lib/installation-tracking';
import { checkRateLimit, getClientIp } from '../../../lib/rate-limit';
import { createSupabaseAdminClient } from '../../../lib/supabase';
import { signInstallationMediaPaths } from '../../../lib/tracking-media';
import {
  clearTrackingSessionCookie,
  hashTrackingSessionToken,
  readTrackingSessionCookie,
} from '../../../lib/tracking-security';

export const GET: APIRoute = async ({ cookies, request }) => {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`track-sess-ip:${ip}`, 60, 5 * 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many requests. Please slow down.' },
      429,
      { 'Retry-After': String(rl.retryAfterSeconds) }
    );
  }

  // Strictly ignore any client-supplied project_id, customer_id, or tracking_id params.
  const token = readTrackingSessionCookie(cookies);
  if (!token) {
    return jsonResponse({ error: 'Verification required.' }, 401);
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonResponse({ error: 'Tracking service is temporarily unavailable.' }, 503);
  }

  const tokenHash = hashTrackingSessionToken(token);
  const { data: session } = await supabase
    .from('installation_tracking_sessions')
    .select('id, tracking_record_id, project_id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (
    !session ||
    session.revoked_at !== null ||
    new Date(session.expires_at).getTime() <= Date.now()
  ) {
    clearTrackingSessionCookie(cookies);
    return jsonResponse({ error: 'Verification session expired. Please verify again.' }, 401);
  }

  const [trackingRes, projectRes, milestonesRes, photosRes] = await Promise.all([
    supabase
      .from('installation_tracking')
      .select(
        'tracking_id, current_stage, overall_status, expected_completion_date, customer_summary, updated_at'
      )
      .eq('id', session.tracking_record_id)
      .maybeSingle(),
    supabase
      .from('projects')
      .select('title, location, system_type, project_category, capacity_kw')
      .eq('id', session.project_id)
      .maybeSingle(),
    supabase
      .from('installation_milestones')
      .select('id, stage, stage_order, title, customer_description, completion_status, completed_at')
      .eq('tracking_record_id', session.tracking_record_id)
      .order('stage_order', { ascending: true }),
    supabase
      .from('media')
      .select('id, milestone_id, storage_path, alt_text, caption, image_category, created_at')
      .eq('project_id', session.project_id)
      .eq('is_private', true)
      .eq('is_customer_visible', true)
      .order('created_at', { ascending: false }),
  ]);

  if (!trackingRes.data) {
    clearTrackingSessionCookie(cookies);
    return jsonResponse({ error: 'Tracking record unavailable.' }, 404);
  }

  const rawPhotos = photosRes.data ?? [];
  const signedMap = await signInstallationMediaPaths(
    supabase,
    rawPhotos.map((p) => p.storage_path)
  );

  // Never expose raw storage paths, internal IDs, internal notes, or private customer contact info
  const photos = rawPhotos
    .map((p) => {
      const signedUrl = signedMap.get(p.storage_path);
      if (!signedUrl) return null;
      return {
        milestone_id: p.milestone_id,
        url: signedUrl,
        alt_text: p.alt_text,
        caption: p.caption,
        image_category: p.image_category,
        uploaded_at: p.created_at,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  return jsonResponse({
    tracking_id: trackingRes.data.tracking_id,
    project: {
      title: projectRes.data?.title || 'Solar Installation Project',
      location: projectRes.data?.location || '',
      system_type: projectRes.data?.system_type || '',
      project_category: projectRes.data?.project_category || '',
      capacity_kw: projectRes.data?.capacity_kw ?? null,
    },
    current_stage: trackingRes.data.current_stage,
    overall_status: trackingRes.data.overall_status,
    is_delayed: isInstallationDelayed(
      trackingRes.data.expected_completion_date,
      trackingRes.data.overall_status as TrackingStatus
    ),
    expected_completion_date: trackingRes.data.expected_completion_date,
    customer_summary: trackingRes.data.customer_summary,
    updated_at: trackingRes.data.updated_at,
    session_expires_at: session.expires_at,
    milestones: (milestonesRes.data ?? []).map((m) => ({
      id: m.id,
      stage: m.stage,
      stage_order: m.stage_order,
      title: m.title,
      customer_description: m.customer_description,
      completion_status: m.completion_status,
      completed_at: m.completed_at,
    })),
    photos,
  });
};
