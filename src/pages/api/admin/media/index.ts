import crypto from 'node:crypto';
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import {
  jsonResponse,
  parseJsonBody,
  requireActiveAdmin,
  requireRole,
  uuidSchema,
} from '../../../../lib/admin-helpers';
import { createSupabaseServerClient, getStorageBucketName } from '../../../../lib/supabase';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  detectImageMime,
  MAX_IMAGE_SIZE_BYTES,
  stripControlChars,
} from '../../../../lib/validation';

export const GET: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('media')
    .select(
      'id, project_id, storage_path, public_url, alt_text, mime_type, file_size_bytes, width, height, created_at'
    )
    .order('created_at', { ascending: false });

  if (error) return jsonResponse({ error: 'Failed to load media library.' }, 500);
  return jsonResponse({ items: data ?? [] });
};

export const POST: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: 'Expected multipart form-data upload.' }, 400);
  }

  const file = formData.get('file');
  const altText = stripControlChars(String(formData.get('alt_text') || ''), false).trim();
  const projectIdRaw = String(formData.get('project_id') || '').trim();

  if (!(file instanceof File)) {
    return jsonResponse({ error: 'Please select an image file to upload.' }, 400);
  }
  if (altText.length < 2 || altText.length > 240) {
    return jsonResponse({ error: 'Alt text must be between 2 and 240 characters.' }, 400);
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    return jsonResponse({ error: 'Image must be between 1 byte and 5 MB.' }, 400);
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return jsonResponse({ error: 'Allowed formats: JPEG, PNG, WebP, or AVIF.' }, 400);
  }

  let projectId: string | null = null;
  if (projectIdRaw) {
    const pCheck = uuidSchema.safeParse(projectIdRaw);
    if (!pCheck.success) return jsonResponse({ error: 'Invalid project reference.' }, 400);
    const { data: projectRow, error: projErr } = await supabase
      .from('projects')
      .select('id')
      .eq('id', pCheck.data)
      .maybeSingle();
    if (projErr || !projectRow) {
      return jsonResponse({ error: 'Referenced project does not exist.' }, 400);
    }
    projectId = pCheck.data;
  }

  const rawBuffer = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageMime(rawBuffer);
  if (!detected) {
    return jsonResponse(
      { error: 'File contents do not match a supported image format (JPEG, PNG, WebP, AVIF).' },
      400
    );
  }

  // Re-encode to optimized WebP (strips EXIF metadata, enforces pixel ceiling against image bombs)
  let optimizedBuffer: Buffer;
  let width: number | null = null;
  let height: number | null = null;
  try {
    const pipeline = sharp(Buffer.from(rawBuffer), {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 });
    const result = await pipeline.toBuffer({ resolveWithObject: true });
    optimizedBuffer = result.data;
    width = result.info.width ?? null;
    height = result.info.height ?? null;
  } catch {
    return jsonResponse({ error: 'Uploaded file could not be decoded as a valid image.' }, 400);
  }

  const bucket = getStorageBucketName();
  const safeName = `${crypto.randomUUID()}.webp`;
  const storagePath = `uploads/${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, optimizedBuffer, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadError) {
    return jsonResponse({ error: 'Failed to store uploaded image in Storage.' }, 500);
  }

  const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  const publicUrl = pubData.publicUrl;

  const { data: row, error: dbError } = await supabase
    .from('media')
    .insert({
      project_id: projectId,
      storage_path: storagePath,
      public_url: publicUrl,
      alt_text: altText,
      mime_type: 'image/webp',
      file_size_bytes: optimizedBuffer.length,
      width,
      height,
      created_by: admin.userId,
    })
    .select('*')
    .single();

  if (dbError || !row) {
    // Clean up orphaned Storage object on DB error
    await supabase.storage.from(bucket).remove([storagePath]);
    return jsonResponse({ error: 'Failed to save image metadata.' }, 500);
  }

  return jsonResponse({ item: row }, 201);
};

export const PATCH: APIRoute = async ({ cookies, request, locals }) => {
  const admin = requireActiveAdmin(locals);
  if (admin instanceof Response) return admin;

  const rawBody = await parseJsonBody(request);
  if (!rawBody) return jsonResponse({ error: 'Invalid JSON payload.' }, 400);

  const idCheck = uuidSchema.safeParse(rawBody.id);
  if (!idCheck.success) return jsonResponse({ error: 'Valid media ID is required.' }, 400);

  const updates: Record<string, unknown> = {};
  if (typeof rawBody.alt_text === 'string') {
    const alt = stripControlChars(rawBody.alt_text, false).trim();
    if (alt.length < 2 || alt.length > 240) {
      return jsonResponse({ error: 'Alt text must be between 2 and 240 characters.' }, 400);
    }
    updates.alt_text = alt;
  }
  if (rawBody.project_id === null || rawBody.project_id === '') {
    updates.project_id = null;
  } else if (typeof rawBody.project_id === 'string') {
    const pCheck = uuidSchema.safeParse(rawBody.project_id);
    if (!pCheck.success) return jsonResponse({ error: 'Invalid project reference.' }, 400);
    updates.project_id = pCheck.data;
  }

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ error: 'No fields provided to update.' }, 400);
  }

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data, error } = await supabase
    .from('media')
    .update(updates)
    .eq('id', idCheck.data)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23503') {
      return jsonResponse({ error: 'Referenced project does not exist.' }, 400);
    }
    return jsonResponse({ error: 'Media item not found or update failed.' }, 404);
  }
  if (!data) return jsonResponse({ error: 'Media item not found.' }, 404);
  return jsonResponse({ item: data });
};

export const DELETE: APIRoute = async ({ url, cookies, request, locals }) => {
  const admin = requireRole(locals, ['owner']);
  if (admin instanceof Response) return admin;

  let rawId = url.searchParams.get('id');
  if (!rawId) {
    const body = await parseJsonBody(request, 4 * 1024);
    if (body && typeof body.id === 'string') rawId = body.id;
  }

  const idCheck = uuidSchema.safeParse(rawId);
  if (!idCheck.success) return jsonResponse({ error: 'Valid media ID is required.' }, 400);

  const supabase = createSupabaseServerClient(cookies, request);
  if (!supabase) return jsonResponse({ error: 'Database unavailable.' }, 503);

  const { data: existing } = await supabase
    .from('media')
    .select('id, storage_path')
    .eq('id', idCheck.data)
    .single();

  if (!existing) return jsonResponse({ error: 'Media item not found.' }, 404);

  const bucket = getStorageBucketName();
  const { error: removeError } = await supabase.storage.from(bucket).remove([existing.storage_path]);
  if (removeError) {
    return jsonResponse({ error: 'Failed to remove file from Storage. Metadata retained.' }, 502);
  }

  const { data: deletedRows, error } = await supabase
    .from('media')
    .delete()
    .eq('id', idCheck.data)
    .select('id');
  if (error) return jsonResponse({ error: 'Failed to delete media metadata.' }, 500);
  if (!deletedRows || deletedRows.length === 0) {
    return jsonResponse({ error: 'Media item not found.' }, 404);
  }

  return jsonResponse({ deleted: true, id: idCheck.data });
};
