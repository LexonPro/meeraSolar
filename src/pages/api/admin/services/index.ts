import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { serviceInputSchema, toSlug } from '../../../../lib/validation';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('services')
    .select(
      'id, slug, title, category, summary, description, suitable_for, key_considerations, icon_name, display_order, is_featured, is_published, created_at, updated_at'
    )
    .order('display_order', { ascending: true });

  if (error) return jsonResponse({ error: 'Failed to load services.' }, 500);
  return jsonResponse({ items: data ?? [] });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = serviceInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid service data.' },
      400
    );
  }

  const slug = parsed.data.slug || toSlug(parsed.data.title);
  if (slug.length < 2) return jsonResponse({ error: 'Unable to derive a valid slug.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('services')
    .insert({
      title: parsed.data.title,
      slug,
      category: parsed.data.category,
      summary: parsed.data.summary,
      description: parsed.data.description,
      suitable_for: parsed.data.suitable_for,
      key_considerations: parsed.data.key_considerations,
      icon_name: parsed.data.icon_name,
      display_order: parsed.data.display_order,
      is_featured: parsed.data.is_featured,
      is_published: parsed.data.is_published,
    })
    .select('*')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'A service with this slug already exists.' : 'Failed to create service.';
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
  if (!idCheck.success) return jsonResponse({ error: 'Valid service ID is required.' }, 400);

  const parsed = serviceInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid service update data.' },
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
    .from('services')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 500;
    const msg = error.code === '23505' ? 'Slug already in use.' : 'Failed to update service.';
    return jsonResponse({ error: msg }, status);
  }
  if (!data) return jsonResponse({ error: 'Service not found.' }, 404);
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
  if (!idCheck.success) return jsonResponse({ error: 'Valid service ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deletedRows, error } = await supabase
    .from('services')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete service.' }, 500);
  if (!deletedRows || deletedRows.length === 0) {
    return jsonResponse({ error: 'Service not found.' }, 404);
  }
  return jsonResponse({ deleted: true, id: idCheck.data });
};
