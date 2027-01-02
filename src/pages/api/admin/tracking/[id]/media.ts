import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import {
  INSTALLATION_MEDIA_BUCKET,
  isSafeInstallationStoragePath,
  sanitizeInstallationFilename,
  trackingStageSchema,
  type TrackingStage,
} from '../../../../../lib/installation-tracking';
import { createSupabaseAdminClient, createSupabaseServerClient } from '../../../../../lib/supabase';
import { processInstallationImage, signInstallationMediaPaths } from '../../../../../lib/tracking-media';
import { stripControlChars } from '../../../../../lib/validation';

const patchMediaSchema = z.object({
  media_id: uuidSchema,
  is_customer_visible: z.boolean().optional(),
  alt_text: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().min(2).max(240))
    .optional(),
  caption: z
    .string()
    .transform((v) => stripControlChars(v, false).trim())
    .pipe(z.string().max(300))
    .optional(),
  milestone_id: z.union([uuidSchema, z.null()]).optional(),
});

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  const adminClient = createSupabaseAdminClient();
  if (!supabase || !adminClient) return jsonResponse({ error: 'Storage or database unavailable.' }, 503);

  const { data: tracking } = await supabase
    .from('installation_tracking')
    .select('id, project_id, current_stage')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!tracking) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: 'Expected multipart/form-data upload.' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return jsonResponse({ error: 'Image file is required.' }, 400);
  }

  const rawAlt = stripControlChars(String(formData.get('alt_text') || ''), false).trim();
  const rawCaption = stripControlChars(String(formData.get('caption') || ''), false).trim().slice(0, 300);
  if (rawAlt.length < 2 || rawAlt.length > 240) {
    return jsonResponse({ error: 'Provide descriptive alt text (2–240 characters).' }, 400);
  }

  const rawMilestoneId = String(formData.get('milestone_id') || '').trim();
  let milestoneId: string | null = null;
  let stage: TrackingStage = tracking.current_stage as TrackingStage;

  if (rawMilestoneId) {
    const msCheck = uuidSchema.safeParse(rawMilestoneId);
    if (!msCheck.success) return jsonResponse({ error: 'Invalid milestone ID.' }, 400);
    const { data: ms } = await supabase
      .from('installation_milestones')
      .select('id, stage')
      .eq('id', msCheck.data)
      .eq('tracking_record_id', tracking.id)
      .maybeSingle();
    if (!ms) {
      return jsonResponse({ error: 'Milestone does not belong to this installation.' }, 403);
    }
    milestoneId = ms.id;
    stage = ms.stage as TrackingStage;
  } else {
    const rawStage = String(formData.get('stage') || '').trim();
    if (rawStage) {
      const sCheck = trackingStageSchema.safeParse(rawStage);
      if (!sCheck.success) return jsonResponse({ error: 'Invalid installation stage.' }, 400);
      stage = sCheck.data;
    }
  }

  const customerVisible = String(formData.get('is_customer_visible') || 'false') === 'true';

  const processed = await processInstallationImage(file, tracking.project_id, stage);
  if (!processed.ok) {
    return jsonResponse({ error: processed.error }, 400);
  }

  const { error: uploadErr } = await adminClient.storage
    .from(INSTALLATION_MEDIA_BUCKET)
    .upload(processed.data.storagePath, processed.data.buffer, {
      contentType: processed.data.mimeType,
      upsert: false,
      cacheControl: 'private, max-age=300',
    });

  if (uploadErr) {
    return jsonResponse({ error: 'Failed to store photograph in private installation bucket.' }, 500);
  }

  // Reuses existing `public.media` table with `is_private = true` and `private://` marker
  const { data: mediaRow, error: dbErr } = await supabase
    .from('media')
    .insert({
      project_id: tracking.project_id,
      milestone_id: milestoneId,
      storage_path: processed.data.storagePath,
      public_url: `private://${INSTALLATION_MEDIA_BUCKET}/${processed.data.storagePath}`,
      alt_text: rawAlt,
      original_filename: sanitizeInstallationFilename(file.name),
      caption: rawCaption,
      image_category: 'installation',
      mime_type: processed.data.mimeType,
      file_size_bytes: processed.data.sizeBytes,
      width: processed.data.width,
      height: processed.data.height,
      is_private: true,
      is_customer_visible: customerVisible,
      created_by: admin.userId,
    })
    .select(
      'id, milestone_id, storage_path, alt_text, original_filename, caption, image_category, is_customer_visible, created_at'
    )
    .single();

  if (dbErr || !mediaRow) {
    // Prevent orphaned objects when DB insert fails
    await adminClient.storage.from(INSTALLATION_MEDIA_BUCKET).remove([processed.data.storagePath]);
    return jsonResponse({ error: 'Failed to record photograph metadata.' }, 500);
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: tracking.id,
    project_id: tracking.project_id,
    action: 'photo_uploaded',
    stage,
    new_value: {
      media_id: mediaRow.id,
      milestone_id: milestoneId,
      is_customer_visible: customerVisible,
    },
    reason: 'Uploaded progress photograph to private installation-media bucket.',
    actor_user_id: admin.userId,
  });

  const signedMap = await signInstallationMediaPaths(adminClient, [mediaRow.storage_path]);
  return jsonResponse(
    {
      photo: {
        id: mediaRow.id,
        milestone_id: mediaRow.milestone_id,
        alt_text: mediaRow.alt_text,
        original_filename: mediaRow.original_filename,
        caption: mediaRow.caption,
        image_category: mediaRow.image_category,
        is_customer_visible: mediaRow.is_customer_visible,
        created_at: mediaRow.created_at,
        signed_url: signedMap.get(mediaRow.storage_path) || null,
      },
    },
    201
  );
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Invalid tracking record ID.' }, 400);

  const rawBody = await parseJsonBody(request, 8 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = patchMediaSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid media update payload.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: tracking } = await supabase
    .from('installation_tracking')
    .select('id, project_id')
    .eq('id', idCheck.data)
    .maybeSingle();
  if (!tracking) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.is_customer_visible !== undefined) updates.is_customer_visible = d.is_customer_visible;
  if (d.alt_text !== undefined) updates.alt_text = d.alt_text;
  if (d.caption !== undefined) updates.caption = d.caption;
  if (d.milestone_id !== undefined) {
    if (d.milestone_id !== null) {
      const { data: ms } = await supabase
        .from('installation_milestones')
        .select('id')
        .eq('id', d.milestone_id)
        .eq('tracking_record_id', tracking.id)
        .maybeSingle();
      if (!ms) {
        return jsonResponse({ error: 'Milestone does not belong to this installation.' }, 403);
      }
    }
    updates.milestone_id = d.milestone_id;
  }

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  // Strictly scoped to tracking.project_id & is_private=true (IDOR guard)
  const { data: updated, error } = await supabase
    .from('media')
    .update(updates)
    .eq('id', d.media_id)
    .eq('project_id', tracking.project_id)
    .eq('is_private', true)
    .select('id, milestone_id, alt_text, caption, is_customer_visible')
    .maybeSingle();

  if (error || !updated) {
    return jsonResponse({ error: 'Photograph not found for this installation.' }, 404);
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: tracking.id,
    project_id: tracking.project_id,
    action: 'photo_updated',
    new_value: updates,
    reason: 'Updated installation photograph metadata/visibility.',
    actor_user_id: admin.userId,
  });

  return jsonResponse({ photo: updated });
};

export const DELETE: APIRoute = async ({ params, url, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  const mediaIdCheck = uuidSchema.safeParse(url.searchParams.get('mediaId'));
  if (!idCheck.success || !mediaIdCheck.success) {
    return jsonResponse({ error: 'Valid tracking and media IDs are required.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  const adminClient = createSupabaseAdminClient();
  if (!supabase || !adminClient) return jsonResponse({ error: 'Storage or database unavailable.' }, 503);

  const { data: tracking } = await supabase
    .from('installation_tracking')
    .select('id, project_id')
    .eq('id', idCheck.data)
    .maybeSingle();
  if (!tracking) return jsonResponse({ error: 'Tracking record not found.' }, 404);

  const { data: existing } = await supabase
    .from('media')
    .select('id, storage_path')
    .eq('id', mediaIdCheck.data)
    .eq('project_id', tracking.project_id)
    .eq('is_private', true)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Photograph not found.' }, 404);

  if (isSafeInstallationStoragePath(existing.storage_path)) {
    const { error: rmErr } = await adminClient.storage
      .from(INSTALLATION_MEDIA_BUCKET)
      .remove([existing.storage_path]);
    if (rmErr) {
      return jsonResponse({ error: 'Failed to remove photograph from private storage.' }, 500);
    }
  }

  const { error: delErr } = await supabase
    .from('media')
    .delete()
    .eq('id', existing.id)
    .eq('project_id', tracking.project_id)
    .eq('is_private', true);

  if (delErr) {
    return jsonResponse({ error: 'Failed to delete photograph record.' }, 500);
  }

  await supabase.from('installation_audit_logs').insert({
    tracking_record_id: tracking.id,
    project_id: tracking.project_id,
    action: 'photo_deleted',
    previous_value: { media_id: existing.id },
    reason: 'Deleted private installation photograph.',
    actor_user_id: admin.userId,
  });

  return jsonResponse({ deleted: true, media_id: existing.id });
};
