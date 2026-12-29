import { defineMiddleware } from 'astro:middleware';
import { getVerifiedAdmin } from './lib/supabase';

const PUBLIC_ADMIN_PATHS = new Set([
  '/admin/login',
  '/admin/forgot-password',
  '/admin/reset-password',
]);

function applySecurityHeaders(headers: Headers, isSensitive: boolean): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');

  if (isSensitive) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    headers.set('Cache-Control', 'private, no-store, max-age=0');
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname.replace(/\/+$/, '') || '/';
  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/');
  const isAdminApi = pathname.startsWith('/api/admin');
  const isAnyApi = pathname.startsWith('/api/');
  const isPasswordUpdateApi = pathname === '/api/auth/update-password';
  const isSensitive = isAdminPage || isAnyApi;

  context.locals.admin = null;

  // Enforce server-verified active admin session on all protected /admin pages and /api/admin endpoints
  if ((isAdminPage && !PUBLIC_ADMIN_PATHS.has(pathname)) || isAdminApi || isPasswordUpdateApi) {
    const admin = await getVerifiedAdmin(context.cookies, context.request);
    context.locals.admin = admin;

    if (!admin) {
      if (isAdminApi || isPasswordUpdateApi) {
        const res = new Response(
          JSON.stringify({ error: 'Authentication required. Active admin session missing.' }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          }
        );
        applySecurityHeaders(res.headers, true);
        return res;
      }

      const safeNext = pathname.startsWith('/admin') ? pathname : '/admin';
      const redirectUrl = `/admin/login?next=${encodeURIComponent(safeNext)}`;
      const res = context.redirect(redirectUrl, 302);
      applySecurityHeaders(res.headers, true);
      return res;
    }
  }

  const response = await next();
  applySecurityHeaders(response.headers, isSensitive);
  return response;
});
