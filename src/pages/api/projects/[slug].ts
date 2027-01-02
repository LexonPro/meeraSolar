import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/admin-helpers';
import {
  extractBeforeAfterPairs,
  fetchPublishedProjectBySlug,
  fetchPublishedShowcaseProjects,
} from '../../../lib/project-showcase';
import { createSupabasePublicClient } from '../../../lib/supabase';
import { slugSchema } from '../../../lib/validation';

export const GET: APIRoute = async ({ params }) => {
  const slugCheck = slugSchema.safeParse(params.slug);
  if (!slugCheck.success) {
    return jsonResponse({ error: 'Invalid project slug.' }, 400);
  }

  const supabase = createSupabasePublicClient();
  if (!supabase) {
    return jsonResponse({ error: 'Project portfolio is not configured.' }, 503);
  }

  try {
    const project = await fetchPublishedProjectBySlug(supabase, slugCheck.data);
    if (!project) {
      return jsonResponse({ error: 'Project not found.' }, 404);
    }

    const relatedRes = await fetchPublishedShowcaseProjects(supabase, {
      category: project.project_category,
      sort: 'featured',
      page: 1,
      pageSize: 4,
    });
    const related = relatedRes.items.filter((p) => p.slug !== project.slug).slice(0, 3);

    return jsonResponse(
      {
        item: project,
        beforeAfterPairs: extractBeforeAfterPairs(project.media),
        related,
      },
      200,
      { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' }
    );
  } catch {
    return jsonResponse({ error: 'Unable to load project details.' }, 500);
  }
};
