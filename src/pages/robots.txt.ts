import type { APIRoute } from 'astro';
import { getCanonicalBaseUrl } from '../lib/seo';

export const GET: APIRoute = () => {
  const baseUrl = getCanonicalBaseUrl();
  const body = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/

Sitemap: ${baseUrl}/sitemap.xml
`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
