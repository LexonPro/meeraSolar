import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  sanitizePostgrestSearch,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import {
  hydrateShowcaseProject,
  projectCategorySchema,
  projectLifecycleStatusSchema,
  showcaseProjectInputSchema,
  validateProjectReadyToPublish,
  type ShowcaseMetrics,
} from '../../../../lib/project-showcase';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { toSlug } from '../../../../lib/validation';

async function computeMetrics(
  supabase: NonNullable<ReturnType<typeof createSupabaseServerClient>>
): Promise<ShowcaseMetrics> {
  const [total, published, draft, archived, residential, commercial, industrial, featured] =
    await Promise.all([
      supabase.from('projects').select('id', { count: 'exact', head: true }),
      supabase
        .from('projects')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'published')
        .eq('project_status', 'completed'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('project_status', 'draft'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('project_status', 'archived'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('project_category', 'residential'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('project_category', 'commercial'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('project_category', 'industrial'),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('is_featured', true),
    ]);

  return {
    total: total.count ?? 0,
    published: published.count ?? 0,
    draft: draft.count ?? 0,
    archived: archived.count ?? 0,
    residential: residential.count ?? 0,
    commercial: commercial.count ?? 0,
    industrial: industrial.count ?? 0,
    featured: featured.count ?? 0,
  };
}

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(5, Number.parseInt(url.searchParams.get('pageSize') || '20', 10) || 20));
  const category = url.searchParams.get('category') || '';
  const pubStatus = url.searchParams.get('status') || '';
  const lifecycle = url.searchParams.get('project_status') || '';
  const sort = url.searchParams.get('sort') || 'latest';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('projects')
    .select(
      'id, slug, title, short_description, description, project_category, system_type, capacity_kw, location, city, state, project_date, completion_date, technical_details, project_status, status, is_featured, display_order, created_at, updated_at, media(id, project_id, storage_path, public_url, alt_text, original_filename, caption, image_category, display_order, is_primary, pair_key, width, height, created_at)',
      { count: 'exact' }
    );

  if (category && category !== 'all') {
    const cCheck = projectCategorySchema.safeParse(category);
    if (!cCheck.success) return jsonResponse({ error: 'Invalid category filter.' }, 400);
    query = query.eq('project_category', cCheck.data);
  }
  if (pubStatus === 'draft' || pubStatus === 'published') {
    query = query.eq('status', pubStatus);
  }
  if (lifecycle && lifecycle !== 'all') {
    const lCheck = projectLifecycleStatusSchema.safeParse(lifecycle);
    if (!lCheck.success) return jsonResponse({ error: 'Invalid project status filter.' }, 400);
    query = query.eq('project_status', lCheck.data);
  }
  if (search) {
    query = query.or(
      `title.ilike.%${search}%,location.ilike.%${search}%,city.ilike.%${search}%,description.ilike.%${search}%`
    );
  }

  if (sort === 'oldest') query = query.order('created_at', { ascending: true });
  else if (sort === 'order') query = query.order('display_order', { ascending: true }).order('created_at', { ascending: false });
  else if (sort === 'capacity_desc') query = query.order('capacity_kw', { ascending: false, nullsFirst: false });
  else query = query.order('created_at', { ascending: false });

  const { data, count, error } = await query.range(from, to);

  if (error) {
    const fb = await supabase
      .from('projects')
      .select(
        'id, slug, title, location, system_type, capacity_kw, completion_date, description, status, is_featured, display_order, created_at, updated_at, media(id, storage_path, public_url, alt_text)',
        { count: 'exact' }
      )
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (fb.error) return jsonResponse({ error: 'Failed to load projects.' }, 500);
    return jsonResponse({
      items: (fb.data ?? []).map((p) => hydrateShowcaseProject(p as unknown as Record<string, unknown>)),
      total: fb.count ?? 0,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil((fb.count ?? 0) / pageSize)),
      metrics: null,
      extendedSchema: false,
    });
  }

  const metrics = await computeMetrics(supabase);
  return jsonResponse({
    items: (data ?? []).map((p) => hydrateShowcaseProject(p as unknown as Record<string, unknown>)),
    total: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
    metrics,
    extendedSchema: true,
  });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 64 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = showcaseProjectInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid project data.' },
      400
    );
  }

  const d = parsed.data;
  if (d.status === 'published') {
    if (d.project_status !== 'completed') {
      return jsonResponse(
        { error: 'Only completed projects can be published. Set project status to Completed.' },
        400
      );
    }
    const ready = validateProjectReadyToPublish(d);
    if (!ready.ok) return jsonResponse({ error: ready.message }, 400);
  }

  const slug = d.slug || toSlug(`${d.title}-${Date.now().toString(36).slice(-4)}`);
  if (slug.length < 2) return jsonResponse({ error: 'Unable to derive a valid slug.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .insert({
      title: d.title,
      slug,
      short_description: d.short_description,
      description: d.description,
      project_category: d.project_category,
      system_type: d.system_type,
      capacity_kw: d.capacity_kw,
      location: d.location,
      city: d.city,
      state: d.state,
      project_date: d.project_date,
      completion_date: d.completion_date,
      technical_details: d.technical_details,
      project_status: d.project_status,
      status: d.status,
      is_featured: d.is_featured,
      display_order: d.display_order,
      created_by: admin.userId,
      updated_by: admin.userId,
    })
    .select('*, media(*)')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'A project with this slug already exists.' : 'Failed to create project.';
    return jsonResponse({ error: msg }, status);
  }

  return jsonResponse(
    { item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) },
    201
  );
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 64 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const parsed = showcaseProjectInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid project update data.' },
      400
    );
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
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'Slug already in use.' : 'Failed to update project.';
    return jsonResponse({ error: msg }, status);
  }
  return jsonResponse({ item: hydrateShowcaseProject(data as unknown as Record<string, unknown>) });
};

export const DELETE: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  let rawId = url.searchParams.get('id');
  if (!rawId) {
    const body = await parseJsonBody(request, 4 * 1024);
    if (body && typeof body.id === 'string') rawId = body.id;
  }

  const idCheck = uuidSchema.safeParse(rawId);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { count: mediaCount } = await supabase
    .from('media')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', idCheck.data);

  if ((mediaCount ?? 0) > 0) {
    return jsonResponse(
      { error: 'Project has attached media records. Archive the project or remove media first.' },
      409
    );
  }

  const { data: deletedRows, error } = await supabase
    .from('projects')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete project.' }, 500);
  if (!deletedRows || deletedRows.length === 0) {
    return jsonResponse({ error: 'Project not found.' }, 404);
  }
  return jsonResponse({ deleted: true, id: idCheck.data });
};
