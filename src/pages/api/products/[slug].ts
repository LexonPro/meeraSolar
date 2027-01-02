import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import { hydrateProductRow } from '../../../lib/catalog-data';
import { createSupabasePublicClient } from '../../../lib/supabase';
import { slugSchema } from '../../../lib/validation';

export const GET: APIRoute = async ({ params }) => {
  const slugCheck = slugSchema.safeParse(params.slug);
  if (!slugCheck.success) {
    return jsonResponse({ error: 'Invalid product slug.' }, 400);
  }

  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({ error: 'Product catalogue is not yet configured.' }, 503);
  }

  try {
    const { data, error } = await supabase
      .from('products')
      .select(
        'id, category_id, name, slug, sku, brand, model_number, short_description, description, specifications, selling_price, currency, unit, allows_decimal_qty, min_quantity, max_quantity, availability_status, is_active, warranty_information, display_order, product_categories!inner(id, name, slug, storage_folder, is_active), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)'
      )
      .eq('slug', slugCheck.data)
      .eq('is_active', true)
      .eq('product_categories.is_active', true)
      .maybeSingle();

    if (error) {
      return jsonResponse({ error: 'Unable to load product details.' }, 500);
    }
    if (!data) {
      return jsonResponse({ error: 'Product not found.' }, 404);
    }

    return jsonResponse(
      { item: hydrateProductRow(data as unknown as Record<string, unknown>, supabase) },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load product details.' }, 500);
  }
};
