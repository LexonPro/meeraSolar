import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { faqInputSchema } from '../../../../lib/validation';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('faqs')
    .select('id, question, answer, display_order, is_published, created_at, updated_at')
    .order('display_order', { ascending: true });

  if (error) return jsonResponse({ error: 'Failed to load FAQs.' }, 500);
  return jsonResponse({ items: data ?? [] });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = faqInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid FAQ data.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('faqs')
    .insert({
      question: parsed.data.question,
      answer: parsed.data.answer,
      display_order: parsed.data.display_order,
      is_published: parsed.data.is_published,
    })
    .select('*')
    .single();

  if (error) return jsonResponse({ error: 'Failed to create FAQ.' }, 500);
  return jsonResponse({ item: data }, 201);
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid FAQ ID is required.' }, 400);

  const parsed = faqInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid FAQ update data.' }, 400);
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
    .from('faqs')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*')
    .single();

  if (error || !data) return jsonResponse({ error: 'FAQ not found or update failed.' }, 404);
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
  if (!idCheck.success) return jsonResponse({ error: 'Valid FAQ ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: deletedRows, error } = await supabase
    .from('faqs')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete FAQ.' }, 500);
  if (!deletedRows || deletedRows.length === 0) {
    return jsonResponse({ error: 'FAQ not found.' }, 404);
  }
  return jsonResponse({ deleted: true, id: idCheck.data });
};
