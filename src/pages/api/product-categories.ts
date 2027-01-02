import type { APIRoute } from 'astro';
import { jsonResponse } from '../../lib/admin-helpers';
import { fetchActiveCategories } from '../../lib/catalog-data';
import { createSupabasePublicClient } from '../../lib/supabase';

export const GET: APIRoute = async () => {
  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({ items: [], configured: false }, 200);
  }

  try {
    const items = await fetchActiveCategories(supabase);
    return jsonResponse(
      { items, configured: true },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load product categories.' }, 500);
  }
};
