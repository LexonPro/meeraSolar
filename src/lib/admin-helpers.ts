import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid record ID.');

export type AdminRole = App.AdminSession['role'];

const DEFAULT_MAX_JSON_BYTES = 32 * 1024; // 32 KB

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      ...extraHeaders,
    },
  });
}

export async function parseJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES
): Promise<Record<string, unknown> | null> {
  try {
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        return null;
      }
    }

    const rawText = await request.text();
    if (!rawText || new TextEncoder().encode(rawText).byteLength > maxBytes) {
      return null;
    }

    const body: unknown = JSON.parse(rawText);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function sanitizePostgrestSearch(input: string): string {
  // Strip PostgREST logic operators and wildcard abuses from user search terms
  return input
    .trim()
    .slice(0, 80)
    .replace(/[%_,()"'\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function requireActiveAdmin(locals: App.Locals): App.AdminSession | Response {
  if (!locals.admin) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }
  return locals.admin;
}

export function requireRole(
  locals: App.Locals,
  allowedRoles: readonly AdminRole[]
): App.AdminSession | Response {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;
  if (!allowedRoles.includes(admin.role)) {
    return jsonResponse({ error: 'Insufficient permissions for this action.' }, 403);
  }
  return admin;
}

/**
 * Verifies same-origin intent for state-changing requests (including JSON and bodyless DELETE,
 * which Astro's built-in `checkOrigin` does not inspect).
 */
export function isSameOriginRequest(
  request: Request,
  requestOrigin: string,
  canonicalOrigin?: string
): boolean {
  const allowedOrigins = new Set<string>([requestOrigin]);
  if (canonicalOrigin) {
    try {
      allowedOrigins.add(new URL(canonicalOrigin).origin);
    } catch {
      // ignore invalid canonical override
    }
  }

  const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return false;
  }

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      return allowedOrigins.has(new URL(origin).origin);
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return allowedOrigins.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  // If a browser cookie is present with no Origin/Referer/Sec-Fetch-Site header, reject as suspicious
  if (request.headers.get('cookie') && !fetchSite) {
    return false;
  }

  return true;
}

export function sanitizeSafeAdminRedirect(rawNext: string | null | undefined): string {
  if (!rawNext) return '/admin';
  const trimmed = rawNext.trim();
  if (
    trimmed.startsWith('/admin') &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('\\') &&
    !trimmed.includes(':')
  ) {
    return trimmed;
  }
  return '/admin';
}
