import type { APIRoute } from 'astro';
import { jsonResponse, requireActiveAdmin, uuidSchema } from '../../../../../lib/admin-helpers';
import { hydrateShowcaseProject } from '../../../../../lib/project-showcase';
import { createSupabaseServerClient } from '../../../../../lib/supabase';

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .update({
      project_status: 'archived',
      status: 'draft',
      is_featured: false,
      updated_by: admin.userId,
    })
    .eq('id', idCheck.data)
    .select('*, media(*)')
    .maybeSingle();

  if (error) return jsonResponse({ error: 'Failed to archive project.' }, 500);
  if (!data) return jsonResponse({ error: 'Project not found.' }, 404);
  return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
};
