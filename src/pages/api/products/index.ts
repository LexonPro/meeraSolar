import type { APIRoute } from 'astro';
import { jsonResponse, sanitizePostgrestSearch, uuidSchema } from '../../../lib/admin-helpers';
import { hydrateProductRow } from '../../../lib/catalog-data';
import { createSupabasePublicClient } from '../../../lib/supabase';

const SORT_MAP: Record<string, { column: string; ascending: boolean }> = {
  order: { column: 'display_order', ascending: true },
  price_asc: { column: 'selling_price', ascending: true },
  price_desc: { column: 'selling_price', ascending: false },
  name_asc: { column: 'name', ascending: true },
  newest: { column: 'created_at', ascending: false },
};

export const GET: APIRoute = async ({ url }) => {
  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({
      items: [],
      total: 0,
      page: 1,
      pageSize: 24,
      totalPages: 1,
      brands: [],
      configured: false,
    });
  }

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    48,
    Math.max(4, Number.parseInt(url.searchParams.get('pageSize') || '24', 10) || 24)
  );
  const categoryParam = (url.searchParams.get('category') || '').trim();
  const brandParam = sanitizePostgrestSearch(url.searchParams.get('brand') || '');
  const availabilityParam = (url.searchParams.get('availability') || '').trim().toLowerCase();
  const search = sanitizePostgrestSearch(url.searchParams.get('q') || '');
  const sortKey = url.searchParams.get('sort') || 'order';
  const sortCfg = SORT_MAP[sortKey] ?? SORT_MAP.order;

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    let categoryIdFilter: string | null = null;
    if (categoryParam && categoryParam !== 'all') {
      if (uuidSchema.safeParse(categoryParam).success) {
        categoryIdFilter = categoryParam;
      } else {
        const { data: catRow } = await supabase
          .from('product_categories')
          .select('id')
          .eq('slug', categoryParam.toLowerCase())
          .eq('is_active', true)
          .maybeSingle();
        if (!catRow) {
          return jsonResponse({
            items: [],
            total: 0,
            page,
            pageSize,
            totalPages: 1,
            brands: [],
            configured: true,
          });
        }
        categoryIdFilter = catRow.id;
      }
    }

    let query = supabase
      .from('products')
      .select(
        'id, category_id, name, slug, sku, brand, model_number, short_description, description, specifications, selling_price, currency, unit, allows_decimal_qty, min_quantity, max_quantity, availability_status, is_active, warranty_information, display_order, product_categories!inner(id, name, slug, storage_folder, is_active), product_images(id, product_id, storage_path, original_filename, mime_type, file_size, width, height, is_primary, display_order, alt_text, created_at)',
        { count: 'exact' }
      )
      .eq('is_active', true)
      .eq('product_categories.is_active', true)
      .order(sortCfg.column, { ascending: sortCfg.ascending })
      .order('name', { ascending: true })
      .range(from, to);

    if (categoryIdFilter) {
      query = query.eq('category_id', categoryIdFilter);
    }
    if (availabilityParam === 'available' || availabilityParam === 'unavailable') {
      query = query.eq('availability_status', availabilityParam);
    }
    if (brandParam && brandParam.toLowerCase() !== 'all') {
      query = query.ilike('brand', brandParam);
    }
    if (search) {
      query = query.or(
        `name.ilike.%${search}%,brand.ilike.%${search}%,model_number.ilike.%${search}%,sku.ilike.%${search}%,short_description.ilike.%${search}%`
      );
    }

    const { data, count, error } = await query;
    if (error) {
      return jsonResponse({ error: 'Unable to load products right now.' }, 500);
    }

    const { data: brandRows } = await supabase
      .from('products')
      .select('brand')
      .eq('is_active', true)
      .neq('brand', '');
    const brands = [...new Set((brandRows ?? []).map((r) => String(r.brand).trim()).filter(Boolean))].sort();

    const items = (data ?? []).map((row) =>
      hydrateProductRow(row as unknown as Record<string, unknown>, supabase)
    );
    const total = count ?? 0;

    return jsonResponse(
      {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        brands,
        configured: true,
      },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load products right now.' }, 500);
  }
};
