import type { APIRoute } from 'astro';
import { fetchPublishedProjectSlugsForSitemap } from '../lib/project-showcase';
import { buildCanonicalUrl } from '../lib/seo';
import { createSupabasePublicClient } from '../lib/supabase';

const CANONICAL_ROUTES = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/about', priority: '0.8', changefreq: 'monthly' },
  { path: '/services', priority: '0.9', changefreq: 'weekly' },
  { path: '/products', priority: '0.9', changefreq: 'weekly' },
  { path: '/quote', priority: '0.9', changefreq: 'weekly' },
  { path: '/projects', priority: '0.7', changefreq: 'weekly' },
  { path: '/track-installation', priority: '0.7', changefreq: 'monthly' },
  { path: '/contact', priority: '0.9', changefreq: 'monthly' },
];

export const GET: APIRoute = async () => {
  const staticUrls = CANONICAL_ROUTES.map(
    (route) => `  <url>
    <loc>${buildCanonicalUrl(route.path)}</loc>
    <changefreq>${route.changefreq}</changefreq>
    <priority>${route.priority}</priority>
  </url>`
  );

  const supabase = createSupabasePublicClient();
  let projectUrls: string[] = [];
  if (supabase) {
    try {
      const slugs = await fetchPublishedProjectSlugsForSitemap(supabase);
      projectUrls = slugs.map((p) => {
        const lastmod = p.updated_at ? `\n    <lastmod>${String(p.updated_at).split('T')[0]}</lastmod>` : '';
        return `  <url>
    <loc>${buildCanonicalUrl(`/projects/${encodeURIComponent(p.slug)}`)}</loc>${lastmod}
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>`;
      });
    } catch {
      projectUrls = [];
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...projectUrls].join('\n')}
</urlset>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
