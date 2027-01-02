import type { APIRoute } from 'astro';
import { jsonResponse, sanitizePostgrestSearch } from '../../../lib/admin-helpers';
import { fetchPublishedShowcaseProjects } from '../../../lib/project-showcase';
import { createSupabasePublicClient } from '../../../lib/supabase';

export const GET: APIRoute = async ({ url }) => {
  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({
      items: [],
      total: 0,
      page: 1,
      pageSize: 12,
      totalPages: 1,
      configured: false,
    });
  }

  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(
    48,
    Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '12', 10) || 12)
  );
  const category = (url.searchParams.get('category') || 'all').trim().toLowerCase();
  const capacityRange = (url.searchParams.get('capacity') || 'all').trim().toLowerCase();
  const city = sanitizePostgrestSearch(url.searchParams.get('city') || '');
  const state = sanitizePostgrestSearch(url.searchParams.get('state') || '');
  const q = sanitizePostgrestSearch(url.searchParams.get('q') || '');
  const sort = (url.searchParams.get('sort') || 'latest').trim().toLowerCase();

  try {
    const result = await fetchPublishedShowcaseProjects(supabase, {
      category,
      capacityRange,
      city,
      state,
      q,
      sort,
      page,
      pageSize,
    });

    return jsonResponse(
      { ...result, configured: true },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load projects right now.' }, 500);
  }
};
