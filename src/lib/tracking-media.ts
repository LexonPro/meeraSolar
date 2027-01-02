import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import {
  buildInstallationMediaPath,
  INSTALLATION_MEDIA_BUCKET,
  isSafeInstallationStoragePath,
  type TrackingStage,
} from './installation-tracking';
import { detectImageMime, MAX_IMAGE_SIZE_BYTES } from './validation';

export const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

export interface ProcessedInstallationImage {
  buffer: Buffer;
  storagePath: string;
  mimeType: 'image/webp';
  sizeBytes: number;
  width: number;
  height: number;
}

/**
 * Validates magic bytes, size cap, pixel dimensions, strips EXIF metadata,
 * and re-encodes to WebP for private storage in `installation-media`.
 */
export async function processInstallationImage(
  file: File,
  projectId: string,
  stage: TrackingStage
): Promise<{ ok: true; data: ProcessedInstallationImage } | { ok: false; error: string }> {
  if (file.size === 0) {
    return { ok: false, error: 'Image file is empty.' };
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return { ok: false, error: 'Image exceeds the 5 MB maximum upload size.' };
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageMime(rawBytes);
  if (!detected) {
    return { ok: false, error: 'Unsupported or invalid image format. Allowed: JPEG, PNG, WebP, AVIF.' };
  }

  try {
    const pipeline = sharp(Buffer.from(rawBytes), {
      limitInputPixels: 40_000_000,
      failOn: 'error',
    });
    const meta = await pipeline.metadata();
    if (!meta.width || !meta.height) {
      return { ok: false, error: 'Unable to read image dimensions.' };
    }

    const optimized = await pipeline
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    const storagePath = buildInstallationMediaPath(projectId, stage);
    if (!isSafeInstallationStoragePath(storagePath)) {
      return { ok: false, error: 'Generated storage path failed validation.' };
    }

    return {
      ok: true,
      data: {
        buffer: optimized.data,
        storagePath,
        mimeType: 'image/webp',
        sizeBytes: optimized.info.size,
        width: optimized.info.width,
        height: optimized.info.height,
      },
    };
  } catch {
    return { ok: false, error: 'Malformed or unreadable image file.' };
  }
}

/**
 * Generates short-lived signed URLs for private `installation-media` objects.
 * Never returns public URLs or exposes unverified paths.
 */
export async function signInstallationMediaPaths(
  supabase: SupabaseClient,
  storagePaths: string[],
  expiresInSeconds = SIGNED_URL_TTL_SECONDS
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const validPaths = [...new Set(storagePaths.filter((p) => isSafeInstallationStoragePath(p)))];
  if (validPaths.length === 0) return map;

  const { data, error } = await supabase.storage
    .from(INSTALLATION_MEDIA_BUCKET)
    .createSignedUrls(validPaths, Math.min(900, Math.max(60, expiresInSeconds)));

  if (error || !data) return map;
  for (const row of data) {
    if (row.path && row.signedUrl && !row.error) {
      map.set(row.path, row.signedUrl);
    }
  }
  return map;
}
