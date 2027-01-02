import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import { CAPACITY_RANGES, fetchPublicProjectFilterFacets } from '../../../lib/project-showcase';
import { createSupabasePublicClient } from '../../../lib/supabase';

export const GET: APIRoute = async () => {
  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({
      cities: [],
      states: [],
      categories: [],
      capacityRanges: CAPACITY_RANGES,
      configured: false,
    });
  }

  try {
    const facets = await fetchPublicProjectFilterFacets(supabase);
    return jsonResponse(
      { ...facets, capacityRanges: CAPACITY_RANGES, configured: true },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load project filter options.' }, 500);
  }
};
