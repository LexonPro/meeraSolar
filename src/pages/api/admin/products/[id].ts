import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { hydrateProductRow } from '../../../../lib/catalog-data';
import { productPatchSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('products')
    .select(
      '*, product_categories(id, name, slug, storage_folder), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)'
    )
    .eq('id', idCheck.data)
    .maybeSingle();

  if (error) return jsonResponse({ error: 'Failed to load product.' }, 500);
  if (!data) return jsonResponse({ error: 'Product not found.' }, 404);

  return jsonResponse({
    item: hydrateProductRow(data as unknown as Record<string, unknown>, supabase),
  });
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 64 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = productPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid product update data.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { price_change_reason, selling_price, ...rest } = parsed.data;
  const updates: Record<string, unknown> = { updated_by: admin.userId };
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined) updates[k] = v;
  }

  // If selling_price changed, update via audited RPC first so reason is recorded atomically
  if (selling_price !== undefined) {
    const { error: priceErr } = await supabase.rpc('update_product_selling_price', {
      p_product_id: idCheck.data,
      p_new_price: selling_price,
      p_reason: price_change_reason || 'Updated via product editor',
      p_actor_id: admin.userId,
    });
    if (priceErr) {
      if (priceErr.code === 'P0002') return jsonResponse({ error: 'Product not found.' }, 404);
      return jsonResponse({ error: 'Failed to update product selling price.' }, 500);
    }
  }

  if (Object.keys(updates).length > 1) {
    const { error: updErr } = await supabase
      .from('products')
      .update(updates)
      .eq('id', idCheck.data);
    if (updErr) {
      if (updErr.code === '23505') {
        return jsonResponse({ error: 'SKU or slug is already in use.' }, 409);
      }
      if (updErr.code === '23503') {
        return jsonResponse({ error: 'Referenced category does not exist.' }, 400);
      }
      return jsonResponse({ error: 'Failed to update product details.' }, 500);
    }
  }

  const { data, error } = await supabase
    .from('products')
    .select(
      '*, product_categories(id, name, slug, storage_folder), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)'
    )
    .eq('id', idCheck.data)
    .maybeSingle();

  if (error || !data) return jsonResponse({ error: 'Product not found.' }, 404);
  return jsonResponse({
    item: hydrateProductRow(data as unknown as Record<string, unknown>, supabase),
  });
};

export const DELETE: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { count } = await supabase
    .from('quotation_items')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', idCheck.data);

  if ((count ?? 0) > 0) {
    return jsonResponse(
      {
        error:
          'Cannot delete a product referenced by historical quotations. Deactivate or mark it unavailable instead.',
      },
      409
    );
  }

  const { data: deleted, error } = await supabase
    .from('products')
    .delete()
    .eq('id', idCheck.data)
    .select('id');

  if (error) {
    if (error.code === '23503') {
      return jsonResponse(
        { error: 'Product is referenced by historical records and cannot be deleted.' },
        409
      );
    }
    return jsonResponse({ error: 'Failed to delete product.' }, 500);
  }
  if (!deleted || deleted.length === 0) return jsonResponse({ error: 'Product not found.' }, 404);
  return jsonResponse({ deleted: true, id: idCheck.data });
};
