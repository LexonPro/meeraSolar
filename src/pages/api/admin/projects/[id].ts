import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import {
  hydrateShowcaseProject,
  showcaseProjectInputSchema,
  validateProjectReadyToPublish,
} from '../../../../lib/project-showcase';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .select('*, media(*)')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (error) return jsonResponse({ error: 'Failed to load project.' }, 500);
  if (!data) return jsonResponse({ error: 'Project not found.' }, 404);
  return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 64 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = showcaseProjectInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid update data.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('projects')
    .select('title, location, description, project_category, project_status, status')
    .eq('id', idCheck.data)
    .maybeSingle();
  if (!existing) return jsonResponse({ error: 'Project not found.' }, 404);

  const nextStatus = parsed.data.status ?? existing.status;
  const nextLifecycle = parsed.data.project_status ?? existing.project_status;
  if (nextStatus === 'published') {
    if (nextLifecycle !== 'completed') {
      return jsonResponse({ error: 'Only completed projects can be published.' }, 400);
    }
    const ready = validateProjectReadyToPublish({
      title: parsed.data.title ?? existing.title,
      location: parsed.data.location ?? existing.location,
      description: parsed.data.description ?? existing.description,
      project_category: parsed.data.project_category ?? existing.project_category,
      project_status: nextLifecycle,
    });
    if (!ready.ok) return jsonResponse({ error: ready.message }, 400);
  }

  const updates: Record<string, unknown> = { updated_by: admin.userId };
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) updates[k] = v;
  }

  const { data, error } = await supabase
    .from('projects')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*, media(*)')
    .single();

  if (error) {
    if (error.code === '23505') return jsonResponse({ error: 'Slug already in use.' }, 409);
    return jsonResponse({ error: 'Failed to update project.' }, 500);
  }
  return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { count: mediaCount } = await supabase
    .from('media')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', idCheck.data);

  if ((mediaCount ?? 0) > 0) {
    return jsonResponse(
      { error: 'Project has attached media. Archive it or remove media first.' },
      409
    );
  }

  const { data: deleted, error } = await supabase
    .from('projects')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete project.' }, 500);
  if (!deleted || deleted.length === 0) return jsonResponse({ error: 'Project not found.' }, 404);
  return jsonResponse({ deleted: true, id: idCheck.data });
};
