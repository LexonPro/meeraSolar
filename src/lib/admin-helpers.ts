import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid record ID.');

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

export async function parseJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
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
