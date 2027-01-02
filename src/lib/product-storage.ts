import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { getSupabaseUrl } from './supabase';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const QUOTATION_PDFS_BUCKET = 'quotation-pdfs';
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_QUOTATION_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_PRODUCT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const SAFE_FOLDER_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Verifies real image bytes strictly for JPG, JPEG, PNG, and WebP.
 * Rejects AVIF, SVG, HTML, scripts, and polyglots.
 */
export function detectProductImageMime(
  bytes: Uint8Array
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function sanitizeOriginalFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() || 'product-image';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 180);
  return cleaned.length > 0 ? cleaned : 'product-image';
}

export function sanitizeStorageFolder(folder: string): string {
  const cleaned = folder.trim().toLowerCase();
  return SAFE_FOLDER_RE.test(cleaned) ? cleaned : 'accessories';
}

export function isValidProductStoragePath(storagePath: string): boolean {
  if (!storagePath || storagePath.length < 5 || storagePath.length > 300) return false;
  if (storagePath.includes('..') || storagePath.startsWith('/') || storagePath.includes('\\')) {
    return false;
  }
  return /^[a-z0-9-]+(?:\/[a-z0-9._-]+)+$/i.test(storagePath);
}

/**
 * Generates an immutable public URL for a product image using the configured
 * Supabase URL without hardcoding any environment-specific origin.
 */
export function buildProductImagePublicUrl(
  storagePath: string | null | undefined,
  supabase?: SupabaseClient | null
): string | null {
  if (!storagePath || !isValidProductStoragePath(storagePath)) return null;

  if (supabase) {
    const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(storagePath);
    if (data?.publicUrl) return data.publicUrl;
  }

  const baseUrl = getSupabaseUrl();
  if (!baseUrl) return null;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const encodedPath = storagePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${cleanBase}/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/${encodedPath}`;
}

export interface OptimizedProductImage {
  buffer: Buffer;
  mimeType: 'image/webp';
  ext: 'webp';
  width: number | null;
  height: number | null;
  storagePath: string;
}

/**
 * Validates magic bytes, strips EXIF metadata, enforces pixel ceiling, and re-encodes
 * uploaded product images to WebP under an immutable UUID path inside the category folder.
 */
export async function prepareProductImageUpload(
  rawBytes: Uint8Array,
  declaredMime: string,
  categoryFolder: string
): Promise<{ ok: true; value: OptimizedProductImage } | { ok: false; error: string }> {
  if (rawBytes.byteLength <= 0 || rawBytes.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
    return { ok: false, error: 'Image must be between 1 byte and 5 MB.' };
  }

  const normalizedMime = declaredMime.toLowerCase().trim();
  if (!ALLOWED_PRODUCT_IMAGE_MIMES.has(normalizedMime)) {
    return { ok: false, error: 'Allowed image formats: JPG, JPEG, PNG, or WebP.' };
  }

  const detected = detectProductImageMime(rawBytes);
  if (!detected) {
    return {
      ok: false,
      error: 'File contents do not match a valid JPG, PNG, or WebP image.',
    };
  }

  let optimizedBuffer: Buffer;
  let width: number | null = null;
  let height: number | null = null;
  try {
    const result = await sharp(Buffer.from(rawBytes), {
      failOn: 'error',
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    optimizedBuffer = result.data;
    width = result.info.width ?? null;
    height = result.info.height ?? null;
  } catch {
    return { ok: false, error: 'Uploaded file could not be decoded as a valid image.' };
  }

  const safeFolder = sanitizeStorageFolder(categoryFolder);
  const storagePath = `${safeFolder}/${crypto.randomUUID()}.webp`;

  return {
    ok: true,
    value: {
      buffer: optimizedBuffer,
      mimeType: 'image/webp',
      ext: 'webp',
      width,
      height,
      storagePath,
    },
  };
}

export async function uploadProductImage(
  supabase: SupabaseClient,
  prepared: OptimizedProductImage
): Promise<{ ok: true; publicUrl: string } | { ok: false; error: string }> {
  const { error } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(prepared.storagePath, prepared.buffer, {
      contentType: prepared.mimeType,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) {
    return { ok: false, error: 'Failed to upload product image to Storage.' };
  }

  const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(prepared.storagePath);
  return { ok: true, publicUrl: data.publicUrl };
}

export async function removeProductImage(
  supabase: SupabaseClient,
  storagePath: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidProductStoragePath(storagePath)) {
    return { ok: false, error: 'Invalid storage path.' };
  }
  const { error } = await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([storagePath]);
  if (error) {
    return { ok: false, error: 'Failed to remove product image from Storage.' };
  }
  return { ok: true };
}

export async function uploadQuotationPdf(
  supabase: SupabaseClient,
  quotationNumber: string,
  version: number,
  pdfBytes: Uint8Array
): Promise<{ ok: true; storagePath: string } | { ok: false; error: string }> {
  if (pdfBytes.byteLength <= 0 || pdfBytes.byteLength > MAX_QUOTATION_PDF_BYTES) {
    return { ok: false, error: 'PDF size exceeds allowed storage limit.' };
  }
  const safeNum = quotationNumber.replace(/[^A-Z0-9-]/gi, '');
  const storagePath = `quotations/${safeNum}-v${Math.max(1, Math.floor(version))}-${crypto.randomUUID().slice(0, 8)}.pdf`;

  const { error } = await supabase.storage
    .from(QUOTATION_PDFS_BUCKET)
    .upload(storagePath, Buffer.from(pdfBytes), {
      contentType: 'application/pdf',
      cacheControl: 'private, max-age=0',
      upsert: false,
    });

  if (error) {
    return { ok: false, error: 'Failed to archive quotation PDF.' };
  }
  return { ok: true, storagePath };
}

export async function downloadQuotationPdf(
  supabase: SupabaseClient,
  storagePath: string
): Promise<Uint8Array | null> {
  if (!isValidProductStoragePath(storagePath)) return null;
  const { data, error } = await supabase.storage
    .from(QUOTATION_PDFS_BUCKET)
    .download(storagePath);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}
