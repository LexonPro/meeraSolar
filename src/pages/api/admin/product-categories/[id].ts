import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { productCategoryInputSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid category ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = productCategoryInputSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid category update data.' },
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
    .from('product_categories')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return jsonResponse({ error: 'Slug or storage folder is already in use.' }, 409);
    }
    return jsonResponse({ error: 'Failed to update category.' }, 500);
  }
  if (!data) return jsonResponse({ error: 'Category not found.' }, 404);
  return jsonResponse({ item: data });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid category ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  // Guard against deleting categories that contain products
  const { count } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', idCheck.data);

  if ((count ?? 0) > 0) {
    return jsonResponse(
      { error: 'Cannot delete a category that contains products. Deactivate it instead.' },
      409
    );
  }

  const { data: deleted, error } = await supabase
    .from('product_categories')
    .delete()
    .eq('id', idCheck.data)
    .select('id');

  if (error) {
    if (error.code === '23503') {
      return jsonResponse({ error: 'Category is referenced by existing records and cannot be deleted.' }, 409);
    }
    return jsonResponse({ error: 'Failed to delete category.' }, 500);
  }
  if (!deleted || deleted.length === 0) return jsonResponse({ error: 'Category not found.' }, 404);
  return jsonResponse({ deleted: true, id: idCheck.data });
};
