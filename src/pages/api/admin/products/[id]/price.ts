import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import { productPriceUpdateSchema } from '../../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../../lib/supabase';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('product_price_history')
    .select('id, product_id, old_price, new_price, changed_by, change_reason, changed_at')
    .eq('product_id', idCheck.data)
    .order('changed_at', { ascending: false })
    .limit(100);

  if (error) return jsonResponse({ error: 'Failed to load price history.' }, 500);
  return jsonResponse({
    items: (data ?? []).map((row) => ({
      ...row,
      old_price: Number(row.old_price),
      new_price: Number(row.new_price),
    })),
  });
};

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 8 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = productPriceUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid price update payload.' },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase.rpc('update_product_selling_price', {
    p_product_id: idCheck.data,
    p_new_price: parsed.data.new_price,
    p_reason: parsed.data.change_reason,
    p_actor_id: admin.userId,
  });

  if (error) {
    if (error.code === 'P0002') return jsonResponse({ error: 'Product not found.' }, 404);
    if (error.code === '42501') return jsonResponse({ error: 'Insufficient permissions.' }, 403);
    return jsonResponse({ error: 'Failed to update selling price.' }, 500);
  }

  return jsonResponse({
    updated: true,
    product: data ? { ...data, selling_price: Number(data.selling_price) } : null,
  });
};
