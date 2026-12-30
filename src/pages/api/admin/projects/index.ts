import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { projectInputSchema, toSlug } from '../../../../lib/validation';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .select(
      'id, slug, title, location, system_type, capacity_kw, completion_date, description, status, is_featured, display_order, created_at, updated_at, media(id, storage_path, public_url, alt_text)'
    )
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) return jsonResponse({ error: 'Failed to load projects.' }, 500);
  return jsonResponse({
    items: (data ?? []).map((p) => ({
      ...p,
      capacity_kw: p.capacity_kw !== null ? Number(p.capacity_kw) : null,
      media: Array.isArray(p.media) ? p.media : [],
    })),
  });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = projectInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid project data.' },
      400
    );
  }

  const slug = parsed.data.slug || toSlug(`${parsed.data.title}-${Date.now().toString(36).slice(-4)}`);
  if (slug.length < 2) return jsonResponse({ error: 'Unable to derive a valid slug.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .insert({
      title: parsed.data.title,
      slug,
      location: parsed.data.location,
      system_type: parsed.data.system_type,
      capacity_kw: parsed.data.capacity_kw,
      completion_date: parsed.data.completion_date,
      description: parsed.data.description,
      status: parsed.data.status,
      is_featured: parsed.data.is_featured,
      display_order: parsed.data.display_order,
    })
    .select('*, media(id, storage_path, public_url, alt_text)')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'A project with this slug already exists.' : 'Failed to create project.';
    return jsonResponse({ error: msg }, status);
  }

  return jsonResponse({ item: data }, 201);
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const parsed = projectInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid project update data.' },
      400
    );
  }

  const updates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v !== undefined) updates[k] = v;
  }
  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('projects')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*, media(id, storage_path, public_url, alt_text)')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'Slug already in use.' : 'Failed to update project.';
    return jsonResponse({ error: msg }, status);
  }
  if (!data) return jsonResponse({ error: 'Project not found.' }, 404);
  return jsonResponse({ item: data });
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
