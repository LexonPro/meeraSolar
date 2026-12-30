import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import {
  aboutSettingsSchema,
  businessSettingsSchema,
  homepageSettingsSchema,
  seoSettingsSchema,
  settingsKeySchema,
  socialSettingsSchema,
} from '../../../../lib/validation';

const SCHEMA_BY_KEY = {
  business: businessSettingsSchema,
  homepage: homepageSettingsSchema,
  about: aboutSettingsSchema,
  social: socialSettingsSchema,
  seo: seoSettingsSchema,
} as const;

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('site_settings')
    .select('key, value, updated_at')
    .in('key', ['business', 'homepage', 'about', 'social', 'seo']);

  if (error) return jsonResponse({ error: 'Failed to load site settings.' }, 500);

  const settings: Record<string, unknown> = {};
  for (const row of data ?? []) {
    settings[row.key] = row.value;
  }

  return jsonResponse({ settings });
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 32 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const keyCheck = settingsKeySchema.safeParse(rawBody.key);
  if (!keyCheck.success) {
    return jsonResponse({ error: 'Invalid settings section key.' }, 400);
  }

  const validator = SCHEMA_BY_KEY[keyCheck.data];
  const valueCheck = validator.safeParse(rawBody.value);
  if (!valueCheck.success) {
    return jsonResponse(
      {
        error: valueCheck.error.issues[0]?.message || 'Invalid settings values.',
        issues: z.flattenError(valueCheck.error as z.ZodError<Record<string, unknown>>).fieldErrors,
      },
      400
    );
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('site_settings')
    .upsert(
      {
        key: keyCheck.data,
        value: valueCheck.data,
        updated_by: admin.userId,
      },
      { onConflict: 'key' }
    )
    .select('key, value, updated_at')
    .single();

  if (error || !data) {
    return jsonResponse({ error: 'Failed to save site settings.' }, 500);
  }

  return jsonResponse({ saved: true, setting: data });
};
