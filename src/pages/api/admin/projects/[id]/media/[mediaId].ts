import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../../../lib/admin-helpers';
import { showcaseMediaPatchSchema } from '../../../../../../lib/project-showcase';
import { createSupabaseServerClient, getStorageBucketName } from '../../../../../../lib/supabase';

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const projectCheck = uuidSchema.safeParse(params.id);
  const mediaCheck = uuidSchema.safeParse(params.mediaId);
  if (!projectCheck.success || !mediaCheck.success) {
    return jsonResponse({ error: 'Valid project and media IDs are required.' }, 400);
  }

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = showcaseMediaPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid media update.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  // Strict cross-project IDOR guard: verify media belongs to params.id
  const { data: existing } = await supabase
    .from('media')
    .select('id, project_id')
    .eq('id', mediaCheck.data)
    .eq('project_id', projectCheck.data)
    .maybeSingle();

  if (!existing) {
    return jsonResponse({ error: 'Media item not found for this project.' }, 404);
  }

  if (parsed.data.is_primary === true) {
    await supabase
      .from('media')
      .update({ is_primary: false })
      .eq('project_id', projectCheck.data)
      .eq('is_primary', true)
      .neq('id', mediaCheck.data);
  }

  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) updates[k] = v;
  }
  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  const { data, error } = await supabase
    .from('media')
    .update(updates)
    .eq('id', mediaCheck.data)
    .eq('project_id', projectCheck.data)
    .select('*')
    .single();

  if (error || !data) return jsonResponse({ error: 'Failed to update project image.' }, 500);
  return jsonResponse({ item: data });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const projectCheck = uuidSchema.safeParse(params.id);
  const mediaCheck = uuidSchema.safeParse(params.mediaId);
  if (!projectCheck.success || !mediaCheck.success) {
    return jsonResponse({ error: 'Valid project and media IDs are required.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('media')
    .select('id, storage_path, is_primary')
    .eq('id', mediaCheck.data)
    .eq('project_id', projectCheck.data)
    .maybeSingle();

  if (!existing) {
    return jsonResponse({ error: 'Media item not found for this project.' }, 404);
  }

  const bucket = getStorageBucketName();
  const { error: removeErr } = await supabase.storage.from(bucket).remove([existing.storage_path]);
  if (removeErr) {
    return jsonResponse({ error: 'Failed to remove file from Storage. Metadata retained.' }, 502);
  }

  const { error: delErr } = await supabase
    .from('media')
    .delete()
    .eq('id', existing.id)
    .eq('project_id', projectCheck.data);

  if (delErr) return jsonResponse({ error: 'Failed to delete media record.' }, 500);

  if (existing.is_primary) {
    const { data: nextImg } = await supabase
      .from('media')
      .select('id')
      .eq('project_id', projectCheck.data)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextImg) {
      await supabase.from('media').update({ is_primary: true }).eq('id', nextImg.id);
    }
  }

  return jsonResponse({ deleted: true, id: existing.id });
};
