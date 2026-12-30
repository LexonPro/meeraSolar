/**
 * Lightweight in-memory sliding-window rate limiter.
 *
 * Scope note: On serverless deployments (Vercel), memory is scoped per warm function
 * instance. For distributed DDoS/brute-force protection in production, combine this
 * with Supabase Auth's built-in rate limits and Vercel Firewall rules.
 */

interface Bucket {
  timestamps: number[];
}

const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();
let lastPruneAt = Date.now();

function pruneOldBuckets(now: number, maxWindowMs: number): void {
  if (now - lastPruneAt < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastPruneAt = now;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < maxWindowMs);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
  // Hard cap against key-flooding memory exhaustion
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - Math.floor(MAX_BUCKETS * 0.8);
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  pruneOldBuckets(now, Math.max(windowMs, 15 * 60_000));

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, limit - bucket.timestamps.length),
  };
}

function normalizeIpCandidate(raw: string | null): string | null {
  if (!raw) return null;
  const candidate = raw.trim().slice(0, 64);
  if (/^[0-9a-fA-F:.]+$/.test(candidate)) return candidate;
  return null;
}

export function getClientIp(request: Request): string {
  // Prefer Vercel's edge-overwritten header when deployed on Vercel
  const vercelIp = normalizeIpCandidate(request.headers.get('x-vercel-forwarded-for')?.split(',')[0] ?? null);
  if (vercelIp) return vercelIp;

  const realIp = normalizeIpCandidate(request.headers.get('x-real-ip'));
  if (realIp) return realIp;

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded.split(',').map((p) => normalizeIpCandidate(p)).filter((p): p is string => Boolean(p));
    if (parts.length > 0) return parts[0];
  }

  return 'unknown';
}
