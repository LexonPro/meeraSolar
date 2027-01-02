import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  sanitizePostgrestSearch,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { hydrateProductRow } from '../../../../lib/catalog-data';
import { productInputSchema } from '../../../../lib/catalog-validation';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { toSlug } from '../../../../lib/validation';

export const GET: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(5, Number.parseInt(url.searchParams.get('pageSize') || '25', 10) || 25)
  );
  const categoryId = url.searchParams.get('category_id') || '';
  const availability = url.searchParams.get('availability') || '';
  const activeParam = url.searchParams.get('active') || '';
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('products')
    .select(
      'id, category_id, name, slug, sku, brand, model_number, short_description, description, specifications, selling_price, currency, unit, allows_decimal_qty, min_quantity, max_quantity, availability_status, is_active, warranty_information, display_order, created_at, updated_at, product_categories(id, name, slug, storage_folder), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)',
      { count: 'exact' }
    )
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (categoryId && categoryId !== 'all') {
    if (!uuidSchema.safeParse(categoryId).success) {
      return jsonResponse({ error: 'Invalid category filter.' }, 400);
    }
    query = query.eq('category_id', categoryId);
  }
  if (availability === 'available' || availability === 'unavailable') {
    query = query.eq('availability_status', availability);
  }
  if (activeParam === 'true') query = query.eq('is_active', true);
  if (activeParam === 'false') query = query.eq('is_active', false);
  if (search) {
    query = query.or(
      `name.ilike.%${search}%,sku.ilike.%${search}%,brand.ilike.%${search}%,model_number.ilike.%${search}%`
    );
  }

  const { data, count, error } = await query;
  if (error) return jsonResponse({ error: 'Failed to load products.' }, 500);

  return jsonResponse({
    items: (data ?? []).map((row) =>
      hydrateProductRow(row as unknown as Record<string, unknown>, supabase)
    ),
    total: count ?? 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
  });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 64 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = productInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid product data.' },
      400
    );
  }

  const d = parsed.data;
  const slug = d.slug || toSlug(`${d.name}-${d.sku}`);
  if (slug.length < 2) return jsonResponse({ error: 'Unable to derive a valid product slug.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: catExists } = await supabase
    .from('product_categories')
    .select('id')
    .eq('id', d.category_id)
    .maybeSingle();
  if (!catExists) return jsonResponse({ error: 'Referenced product category does not exist.' }, 400);

  const { data, error } = await supabase
    .from('products')
    .insert({
      category_id: d.category_id,
      name: d.name,
      slug,
      sku: d.sku,
      brand: d.brand,
      model_number: d.model_number,
      short_description: d.short_description,
      description: d.description,
      specifications: d.specifications,
      selling_price: d.selling_price,
      currency: 'INR',
      unit: d.unit,
      allows_decimal_qty: d.allows_decimal_qty,
      min_quantity: d.min_quantity,
      max_quantity: d.max_quantity,
      availability_status: d.availability_status,
      is_active: d.is_active,
      warranty_information: d.warranty_information,
      display_order: d.display_order,
      created_by: admin.userId,
      updated_by: admin.userId,
    })
    .select(
      '*, product_categories(id, name, slug, storage_folder), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)'
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      return jsonResponse({ error: 'A product with that SKU or slug already exists.' }, 409);
    }
    return jsonResponse({ error: 'Failed to create product.' }, 500);
  }

  return jsonResponse(
    { item: hydrateProductRow(data as unknown as Record<string, unknown>, supabase) },
    201
  );
};
