import crypto from 'node:crypto';
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { jsonResponse, requireActiveAdmin, uuidSchema } from '../../../../../../lib/admin-helpers';
import {
  projectImageCategorySchema,
  sanitizeFilename,
} from '../../../../../../lib/project-showcase';
import { createSupabaseServerClient, getStorageBucketName } from '../../../../../../lib/supabase';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  detectImageMime,
  MAX_IMAGE_SIZE_BYTES,
  stripControlChars,
} from '../../../../../../lib/validation';

export const GET: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('media')
    .select('*')
    .eq('project_id', idCheck.data)
    .order('is_primary', { ascending: false })
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) return jsonResponse({ error: 'Failed to load project media.' }, 500);
  return jsonResponse({ items: data ?? [] });
};

export const POST: APIRoute = async ({ params, cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const idCheck = uuidSchema.safeParse(params.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid project ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  // Verify project exists before accepting bytes
  const { data: projectRow } = await supabase
    .from('projects')
    .select('id, title')
    .eq('id', idCheck.data)
    .maybeSingle();
  if (!projectRow) return jsonResponse({ error: 'Project not found.' }, 404);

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
  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    return jsonResponse({ error: 'Image must be between 1 byte and 5 MB.' }, 400);
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return jsonResponse({ error: 'Allowed formats: JPEG, PNG, WebP, or AVIF.' }, 400);
  }

  const altText = stripControlChars(String(formData.get('alt_text') || ''), false).trim();
  if (altText.length < 2 || altText.length > 240) {
    return jsonResponse({ error: 'Alt text must be between 2 and 240 characters.' }, 400);
  }

  const caption = stripControlChars(String(formData.get('caption') || ''), false).trim().slice(0, 300);
  const rawCategory = String(formData.get('image_category') || 'gallery').trim();
  const catCheck = projectImageCategorySchema.safeParse(rawCategory);
  if (!catCheck.success) {
    return jsonResponse({ error: 'Invalid image category.' }, 400);
  }
  const pairKeyRaw = stripControlChars(String(formData.get('pair_key') || ''), false).trim().slice(0, 64);
  const pairKey = pairKeyRaw.length > 0 ? pairKeyRaw : null;
  const makePrimary = String(formData.get('is_primary') || '') === 'true' || catCheck.data === 'main';
  const replaceMediaIdRaw = String(formData.get('replace_media_id') || '').trim();

  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageMime(rawBuffer);
  if (!detected) {
    return jsonResponse({ error: 'File contents do not match a valid image format.' }, 400);
  }

  // Re-encode with sharp (EXIF stripped, dimension/pixel ceiling enforced)
  let optimizedBuffer: Buffer;
  let width: number | null = null;
  let height: number | null = null;
  try {
    const result = await sharp(Buffer.from(rawBuffer), {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
    optimizedBuffer = result.data;
    width = result.info.width ?? null;
    height = result.info.height ?? null;
  } catch {
    return jsonResponse({ error: 'Uploaded file could not be decoded as a valid image.' }, 400);
  }

  const bucket = getStorageBucketName();
  const safePath = `projects/${idCheck.data}/${crypto.randomUUID()}.webp`;

  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(safePath, optimizedBuffer, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    });
  if (uploadErr) {
    return jsonResponse({ error: 'Failed to store uploaded image.' }, 500);
  }

  const { data: pub } = supabase.storage.from(bucket).getPublicUrl(safePath);

  // Replacement flow (strictly scoped to this project_id to block IDOR!)
  if (replaceMediaIdRaw) {
    const repCheck = uuidSchema.safeParse(replaceMediaIdRaw);
    if (!repCheck.success) {
      await supabase.storage.from(bucket).remove([safePath]);
      return jsonResponse({ error: 'Invalid replace_media_id.' }, 400);
    }

    const { data: oldRow } = await supabase
      .from('media')
      .select('id, storage_path')
      .eq('id', repCheck.data)
      .eq('project_id', idCheck.data)
      .maybeSingle();

    if (!oldRow) {
      await supabase.storage.from(bucket).remove([safePath]);
      return jsonResponse({ error: 'Image to replace does not belong to this project.' }, 404);
    }

    const { data: updated, error: updErr } = await supabase
      .from('media')
      .update({
        storage_path: safePath,
        public_url: pub.publicUrl,
        original_filename: sanitizeFilename(file.name),
        mime_type: 'image/webp',
        file_size_bytes: optimizedBuffer.length,
        width,
        height,
        alt_text: altText,
        caption,
        image_category: catCheck.data,
        pair_key: pairKey,
      })
      .eq('id', repCheck.data)
      .eq('project_id', idCheck.data)
      .select('*')
      .single();

    if (updErr || !updated) {
      await supabase.storage.from(bucket).remove([safePath]);
      return jsonResponse({ error: 'Failed to update media record.' }, 500);
    }

    await supabase.storage.from(bucket).remove([oldRow.storage_path]);
    return jsonResponse({ item: updated, replaced: true });
  }

  // New upload flow
  const { count: existingCount } = await supabase
    .from('media')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', idCheck.data);

  const shouldBePrimary = makePrimary || (existingCount ?? 0) === 0;
  if (shouldBePrimary && (existingCount ?? 0) > 0) {
    await supabase
      .from('media')
      .update({ is_primary: false })
      .eq('project_id', idCheck.data)
      .eq('is_primary', true);
  }

  const { data: inserted, error: insErr } = await supabase
    .from('media')
    .insert({
      project_id: idCheck.data,
      storage_path: safePath,
      public_url: pub.publicUrl,
      original_filename: sanitizeFilename(file.name),
      alt_text: altText,
      caption,
      image_category: catCheck.data,
      display_order: existingCount ?? 0,
      is_primary: shouldBePrimary,
      pair_key: pairKey,
      mime_type: 'image/webp',
      file_size_bytes: optimizedBuffer.length,
      width,
      height,
      created_by: admin.userId,
    })
    .select('*')
    .single();

  if (insErr || !inserted) {
    await supabase.storage.from(bucket).remove([safePath]);
    return jsonResponse({ error: 'Failed to save image metadata.' }, 500);
  }

  return jsonResponse({ item: inserted }, 201);
};
