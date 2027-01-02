import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
} from '../../../../lib/admin-helpers';
import { productCategoryInputSchema } from '../../../../lib/catalog-validation';
import { buildProductImagePublicUrl } from '../../../../lib/product-storage';
import { createSupabaseServerClient } from '../../../../lib/supabase';
import { toSlug } from '../../../../lib/validation';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('product_categories')
    .select('id, name, slug, storage_folder, description, image_path, display_order, is_active, created_at, updated_at')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (error) return jsonResponse({ error: 'Failed to load product categories.' }, 500);

  return jsonResponse({
    items: (data ?? []).map((c) => ({
      ...c,
      image_url: buildProductImagePublicUrl(c.image_path, supabase),
    })),
  });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const parsed = productCategoryInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid category data.' },
      400
    );
  }

  const slug = parsed.data.slug || toSlug(parsed.data.name);
  const storageFolder = parsed.data.storage_folder || slug;
  if (slug.length < 2 || storageFolder.length < 2) {
    return jsonResponse({ error: 'Unable to derive a valid slug/folder.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('product_categories')
    .insert({
      name: parsed.data.name,
      slug,
      storage_folder: storageFolder,
      description: parsed.data.description,
      display_order: parsed.data.display_order,
      is_active: parsed.data.is_active,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return jsonResponse({ error: 'A category with that slug or storage folder already exists.' }, 409);
    }
    return jsonResponse({ error: 'Failed to create product category.' }, 500);
  }

  return jsonResponse({ item: data }, 201);
};
