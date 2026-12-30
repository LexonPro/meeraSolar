import { defineMiddleware } from 'astro:middleware';
import { isSameOriginRequest, jsonResponse } from './lib/admin-helpers';
import { checkRateLimit } from './lib/rate-limit';
import { getCanonicalBaseUrl } from './lib/seo';
import { getVerifiedAdmin, isProductionCookie } from './lib/supabase';

const PUBLIC_ADMIN_PATHS = new Set([
  '/admin/login',
  '/admin/forgot-password',
  '/admin/reset-password',
]);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function buildCsp(scope: 'public' | 'admin' | 'api'): string {
  if (scope === 'api') {
    return "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
  }

  const upgradeDirective = isProductionCookie() ? '; upgrade-insecure-requests' : '';

  if (scope === 'admin') {
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.supabase.co",
      "font-src 'self' data:",
      "connect-src 'self'",
      "media-src 'none'",
      "frame-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ') + upgradeDirective;
  }

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.supabase.co https://maps.gstatic.com https://*.googleapis.com",
    "font-src 'self' data:",
    "connect-src 'self' https://api.web3forms.com",
    "media-src 'self' blob:",
    "frame-src https://maps.google.com https://www.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.web3forms.com",
    "frame-ancestors 'none'",
  ].join('; ') + upgradeDirective;
}

function applySecurityHeaders(
  headers: Headers,
  scope: 'public' | 'admin' | 'api',
  isSensitive: boolean
): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Content-Security-Policy', buildCsp(scope));

  if (isProductionCookie()) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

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
  const scope: 'public' | 'admin' | 'api' = isAnyApi
    ? 'api'
    : isAdminPage
      ? 'admin'
      : 'public';

  context.locals.admin = null;

  // Enforce strict same-origin CSRF verification on ALL state-changing API requests
  // (including application/json and bodyless DELETE, which Astro's built-in checkOrigin skips).
  if (isAnyApi && !SAFE_METHODS.has(context.request.method.toUpperCase())) {
    if (!isSameOriginRequest(context.request, context.url.origin, getCanonicalBaseUrl())) {
      const res = jsonResponse({ error: 'Cross-origin request blocked.' }, 403);
      applySecurityHeaders(res.headers, 'api', true);
      return res;
    }
  }

  // Enforce server-verified active admin session on all protected /admin pages and /api/admin endpoints
  if ((isAdminPage && !PUBLIC_ADMIN_PATHS.has(pathname)) || isAdminApi || isPasswordUpdateApi) {
    const admin = await getVerifiedAdmin(context.cookies, context.request);
    context.locals.admin = admin;

    if (!admin) {
      if (isAdminApi || isPasswordUpdateApi) {
        const res = jsonResponse(
          { error: 'Authentication required. Active admin session missing.' },
          401
        );
        applySecurityHeaders(res.headers, 'api', true);
        return res;
      }

      const safeNext = pathname.startsWith('/admin') ? pathname : '/admin';
      const redirectUrl = `/admin/login?next=${encodeURIComponent(safeNext)}`;
      const res = context.redirect(redirectUrl, 302);
      applySecurityHeaders(res.headers, 'admin', true);
      return res;
    }

    // Throttle authenticated admin mutations to guard against compromised/runaway scripts
    if (isAdminApi && !SAFE_METHODS.has(context.request.method.toUpperCase())) {
      const rl = checkRateLimit(`admin-mut:${admin.userId}`, 60, 60_000);
      if (!rl.allowed) {
        const res = jsonResponse(
          { error: 'Too many admin requests. Please pause briefly and try again.' },
          429,
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
        applySecurityHeaders(res.headers, 'api', true);
        return res;
      }
    }
  }

  const response = await next();
  applySecurityHeaders(response.headers, scope, isSensitive);
  return response;
});
