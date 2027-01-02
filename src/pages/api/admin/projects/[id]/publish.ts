import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import {
  hydrateShowcaseProject,
  validateProjectReadyToPublish,
} from '../../../../../lib/project-showcase';
import { createSupabaseServerClient } from '../../../../../lib/supabase';

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const body = await parseJsonBody(request, 4 * 1024);
  const action = body?.publish === false ? 'unpublish' : 'publish';

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('projects')
    .select('id, title, location, description, project_category, project_status, status')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Project not found.' }, 404);

  if (action === 'unpublish') {
    const { data, error } = await supabase
      .from('projects')
      .update({ status: 'draft', updated_by: admin.userId })
      .eq('id', idCheck.data)
      .select('*, media(*)')
      .single();
    if (error || !data) return jsonResponse({ error: 'Failed to unpublish project.' }, 500);
    return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
  }

  const ready = validateProjectReadyToPublish({
    title: existing.title,
    location: existing.location,
    description: existing.description,
    project_category: existing.project_category,
    project_status: existing.project_status,
  });
  if (!ready.ok) return jsonResponse({ error: ready.message }, 400);

  const { data, error } = await supabase
    .from('projects')
    .update({
      project_status: 'completed',
      status: 'published',
      updated_by: admin.userId,
    })
    .eq('id', idCheck.data)
    .select('*, media(*)')
    .single();

  if (error || !data) return jsonResponse({ error: 'Failed to publish project.' }, 500);
  return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
};
