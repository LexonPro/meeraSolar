import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  sanitizePostgrestSearch,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { adminEnquiryUpdateSchema, enquiryStatusSchema } from '../../../../lib/validation';

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    50,
    Math.max(5, Number.parseInt(url.searchParams.get('pageSize') || '15', 10) || 15)
  );
  const statusParam = url.searchParams.get('status') || '';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('enquiries')
    .select(
      'id, name, phone, email, service_requested, message, source_page, status, notes, created_at, updated_at',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (statusParam && statusParam !== 'all') {
    const parsedStatus = enquiryStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return jsonResponse({ error: 'Invalid status filter.' }, 400);
    }
    query = query.eq('status', parsedStatus.data);
  }

  if (search) {
    query = query.or(
      `name.ilike.%${search}%,phone.ilike.%${search}%,service_requested.ilike.%${search}%,message.ilike.%${search}%`
    );
  }

  const { data, count, error } = await query;
  if (error) return jsonResponse({ error: 'Failed to load enquiries.' }, 500);

  return jsonResponse({
    items: data ?? [],
    total: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
  });
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid enquiry ID is required.' }, 400);

  const parsed = adminEnquiryUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' }, 400);
  }

  const updates: Record<string, string> = {};
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes;

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('enquiries')
    .update(updates)
    .eq('id', idCheck.data)
    .select(
      'id, name, phone, email, service_requested, message, source_page, status, notes, created_at, updated_at'
    )
    .single();

  if (error || !data) return jsonResponse({ error: 'Enquiry not found or update failed.' }, 404);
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
  if (!idCheck.success) return jsonResponse({ error: 'Valid enquiry ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deletedRows, error } = await supabase
    .from('enquiries')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete enquiry.' }, 500);
  if (!deletedRows || deletedRows.length === 0) {
    return jsonResponse({ error: 'Enquiry not found.' }, 404);
  }

  return jsonResponse({ deleted: true, id: idCheck.data });
};
