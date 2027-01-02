import type { APIRoute } from 'astro';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  uuidSchema,
} from '../../../../../lib/admin-helpers';
import { hydrateProductImage } from '../../../../../lib/catalog-data';
import {
  productImagePatchSchema,
  productImageReorderSchema,
} from '../../../../../lib/catalog-validation';
import {
  prepareProductImageUpload,
  removeProductImage,
  sanitizeOriginalFilename,
  uploadProductImage,
} from '../../../../../lib/product-storage';
import { createSupabaseServerClient } from '../../../../../lib/supabase';
import { stripControlChars } from '../../../../../lib/validation';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('product_images')
    .select('*')
    .eq('product_id', idCheck.data)
    .order('is_primary', { ascending: false })
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) return jsonResponse({ error: 'Failed to load product images.' }, 500);
  return jsonResponse({
    items: (data ?? []).map((row) => hydrateProductImage(row, supabase)),
  });
};

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: 'Expected multipart form-data upload.' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return jsonResponse({ error: 'Please select an image file to upload.' }, 400);
  }

  const altText = stripControlChars(String(formData.get('alt_text') || ''), false).trim();
  const makePrimary = String(formData.get('is_primary') || '') === 'true';
  const replaceImageIdRaw = String(formData.get('replace_image_id') || '').trim();

  // Fetch product & category storage_folder (never trust client-provided storage paths!)
  const { data: product, error: prodErr } = await supabase
    .from('products')
    .select('id, name, product_categories(storage_folder)')
    .eq('id', idCheck.data)
    .maybeSingle();

  if (prodErr || !product) {
    return jsonResponse({ error: 'Product not found.' }, 404);
  }

  const catObj = product.product_categories as { storage_folder?: string } | { storage_folder?: string }[] | null;
  const folder = Array.isArray(catObj)
    ? catObj[0]?.storage_folder || 'accessories'
    : catObj?.storage_folder || 'accessories';

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const prepared = await prepareProductImageUpload(rawBytes, file.type, folder);
  if (!prepared.ok) {
    return jsonResponse({ error: prepared.error }, 400);
  }

  const uploadRes = await uploadProductImage(supabase, prepared.value);
  if (!uploadRes.ok) {
    return jsonResponse({ error: uploadRes.error }, 500);
  }

  const safeOriginal = sanitizeOriginalFilename(file.name);

  // Replacement flow (immutable UUID path avoids stale browser/CDN cache)
  if (replaceImageIdRaw) {
    const repCheck = uuidSchema.safeParse(replaceImageIdRaw);
    if (!repCheck.success) {
      await removeProductImage(supabase, prepared.value.storagePath);
      return jsonResponse({ error: 'Invalid replace_image_id.' }, 400);
    }

    const { data: oldImg } = await supabase
      .from('product_images')
      .select('id, storage_path')
      .eq('id', repCheck.data)
      .eq('product_id', idCheck.data)
      .maybeSingle();

    if (!oldImg) {
      await removeProductImage(supabase, prepared.value.storagePath);
      return jsonResponse({ error: 'Image to replace was not found.' }, 404);
    }

    const { data: updated, error: updErr } = await supabase
      .from('product_images')
      .update({
        storage_path: prepared.value.storagePath,
        original_filename: safeOriginal,
        mime_type: prepared.value.mimeType,
        file_size: prepared.value.buffer.length,
        width: prepared.value.width,
        height: prepared.value.height,
        alt_text: altText || String(product.name).slice(0, 240),
      })
      .eq('id', repCheck.data)
      .select('*')
      .single();

    if (updErr || !updated) {
      await removeProductImage(supabase, prepared.value.storagePath);
      return jsonResponse({ error: 'Failed to replace product image metadata.' }, 500);
    }

    // Delete old Storage object ONLY if not referenced by historical quotations
    const { count: histRefs } = await supabase
      .from('quotation_items')
      .select('id', { count: 'exact', head: true })
      .eq('image_path_snapshot', oldImg.storage_path);
    if ((histRefs ?? 0) === 0) {
      await removeProductImage(supabase, oldImg.storage_path);
    }

    return jsonResponse({ item: hydrateProductImage(updated, supabase), replaced: true });
  }

  // New upload flow
  const { count: existingCount } = await supabase
    .from('product_images')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', idCheck.data);

  const shouldBePrimary = makePrimary || (existingCount ?? 0) === 0;
  if (shouldBePrimary && (existingCount ?? 0) > 0) {
    await supabase
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', idCheck.data)
      .eq('is_primary', true);
  }

  const { data: inserted, error: insErr } = await supabase
    .from('product_images')
    .insert({
      product_id: idCheck.data,
      storage_path: prepared.value.storagePath,
      original_filename: safeOriginal,
      mime_type: prepared.value.mimeType,
      file_size: prepared.value.buffer.length,
      width: prepared.value.width,
      height: prepared.value.height,
      is_primary: shouldBePrimary,
      display_order: existingCount ?? 0,
      alt_text: altText || String(product.name).slice(0, 240),
    })
    .select('*')
    .single();

  if (insErr || !inserted) {
    // Roll back uploaded Storage object to avoid orphans
    await removeProductImage(supabase, prepared.value.storagePath);
    return jsonResponse({ error: 'Failed to save product image metadata.' }, 500);
  }

  return jsonResponse({ item: hydrateProductImage(inserted, supabase) }, 201);
};

export const PATCH: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  const rawBody = await parseJsonBody(request, 16 * 1024);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  // Batch reorder support
  if (Array.isArray(rawBody.ordered_ids)) {
    const reorderParsed = productImageReorderSchema.safeParse(rawBody);
    if (!reorderParsed.success) {
      return jsonResponse({ error: 'Invalid image reorder list.' }, 400);
    }
    for (let idx = 0; idx < reorderParsed.data.ordered_ids.length; idx++) {
      const imgId = reorderParsed.data.ordered_ids[idx];
      await supabase
        .from('product_images')
        .update({ display_order: idx })
        .eq('id', imgId)
        .eq('product_id', idCheck.data);
    }
    const { data: refreshed } = await supabase
      .from('product_images')
      .select('*')
      .eq('product_id', idCheck.data)
      .order('is_primary', { ascending: false })
      .order('display_order', { ascending: true });
    return jsonResponse({
      items: (refreshed ?? []).map((row) => hydrateProductImage(row, supabase)),
    });
  }

  const parsed = productImagePatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error.issues[0]?.message || 'Invalid image update.' }, 400);
  }

  if (parsed.data.is_primary === true) {
    await supabase
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', idCheck.data)
      .eq('is_primary', true)
      .neq('id', parsed.data.image_id);
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.is_primary !== undefined) updates.is_primary = parsed.data.is_primary;
  if (parsed.data.display_order !== undefined) updates.display_order = parsed.data.display_order;
  if (parsed.data.alt_text !== undefined) updates.alt_text = parsed.data.alt_text;

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  const { data, error } = await supabase
    .from('product_images')
    .update(updates)
    .eq('id', parsed.data.image_id)
    .eq('product_id', idCheck.data)
    .select('*')
    .maybeSingle();

  if (error || !data) return jsonResponse({ error: 'Image not found or update failed.' }, 404);
  return jsonResponse({ item: hydrateProductImage(data, supabase) });
};

export const DELETE: APIRoute = async ({ params, url, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const prodCheck = uuidSchema.safeParse(params.id);
  if (!prodCheck.success) return jsonResponse({ error: 'Valid product ID is required.' }, 400);

  let rawImageId = url.searchParams.get('image_id');
  if (!rawImageId) {
    const body = await parseJsonBody(request, 4 * 1024);
    if (body && typeof body.image_id === 'string') rawImageId = body.image_id;
  }
  const imgCheck = uuidSchema.safeParse(rawImageId);
  if (!imgCheck.success) return jsonResponse({ error: 'Valid image ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('product_images')
    .select('id, storage_path, is_primary')
    .eq('id', imgCheck.data)
    .eq('product_id', prodCheck.data)
    .maybeSingle();

  if (!existing) return jsonResponse({ error: 'Product image not found.' }, 404);

  // Check historical quotation references BEFORE touching Storage
  const { count: histRefs } = await supabase
    .from('quotation_items')
    .select('id', { count: 'exact', head: true })
    .eq('image_path_snapshot', existing.storage_path);

  if ((histRefs ?? 0) > 0) {
    return jsonResponse(
      { error: 'Cannot delete an image referenced by historical quotations.' },
      409
    );
  }

  // Delete metadata first (protected by DB trigger too), then remove Storage file
  const { error: delErr } = await supabase
    .from('product_images')
    .delete()
    .eq('id', existing.id)
    .eq('product_id', prodCheck.data);

  if (delErr) {
    if (delErr.code === '23503') {
      return jsonResponse({ error: 'Cannot delete an image referenced by historical quotations.' }, 409);
    }
    return jsonResponse({ error: 'Failed to delete product image metadata.' }, 500);
  }

  await removeProductImage(supabase, existing.storage_path);

  // Promote next remaining image to primary if primary was deleted
  if (existing.is_primary) {
    const { data: nextImg } = await supabase
      .from('product_images')
      .select('id')
      .eq('product_id', prodCheck.data)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextImg) {
      await supabase
        .from('product_images')
        .update({ is_primary: true })
        .eq('id', nextImg.id);
    }
  }

  return jsonResponse({ deleted: true, id: existing.id });
};
