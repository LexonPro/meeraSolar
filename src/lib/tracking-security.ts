import crypto from 'node:crypto';
import type { AstroCookies } from 'astro';
import { isProductionCookie } from './supabase';

export const TRACKING_SESSION_COOKIE = 'ms_track_sess';
export const TRACKING_SESSION_TTL_MINUTES = 30;
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;

/**
 * Generates a cryptographically strong 6-digit numeric verification code.
 * Never log or store this value in plaintext.
 */
export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function generateOtpSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function hashOtp(otp: string, salt: string): string {
  return crypto
    .createHmac('sha256', salt)
    .update(otp.trim(), 'utf8')
    .digest('hex');
}

export function verifyOtp(otp: string, salt: string, expectedHashHex: string): boolean {
  if (!/^\d{6}$/.test(otp) || !salt || !/^[a-f0-9]{64}$/i.test(expectedHashHex)) {
    return false;
  }
  const actualBuf = Buffer.from(hashOtp(otp, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * SHA-256 digest for contact lookup / rate-limit bucketing (avoids storing/logging raw PII).
 */
export function hashContact(normalizedValue: string): string {
  return crypto
    .createHash('sha256')
    .update(normalizedValue.trim().toLowerCase(), 'utf8')
    .digest('hex');
}

/**
 * Opaque 256-bit customer tracking session token (only SHA-256 hash stored in DB).
 */
export function generateTrackingSessionToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashTrackingSessionToken(token) };
}

export function hashTrackingSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function setTrackingSessionCookie(cookies: AstroCookies, token: string): void {
  cookies.set(TRACKING_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProductionCookie(),
    path: '/api/tracking',
    maxAge: TRACKING_SESSION_TTL_MINUTES * 60,
  });
}

export function clearTrackingSessionCookie(cookies: AstroCookies): void {
  cookies.delete(TRACKING_SESSION_COOKIE, {
    path: '/api/tracking',
  });
}

export function readTrackingSessionCookie(cookies: AstroCookies): string | null {
  const raw = cookies.get(TRACKING_SESSION_COOKIE)?.value?.trim();
  if (!raw || raw.length < 32 || raw.length > 128) return null;
  return raw;
}
