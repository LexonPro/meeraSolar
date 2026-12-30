# Production Security Operations Checklist

Controls enforced in application code are active on every build. The items below require **external dashboard configuration** (Vercel / Supabase) for full defense-in-depth in production (`https://meera-solar.vercel.app`).

## 1. Vercel Firewall / Edge Rate Limiting (Required for Distributed Protection)

Because `src/lib/rate-limit.ts` uses an in-memory `Map` (scoped per warm serverless instance, capped at `10,000` buckets), distributed attackers hitting cold instances or multiple regions can exceed per-instance counters.

Configure rules in **Vercel Dashboard → Project → Firewall → Configure**:
- `/api/enquiries` (`POST`): Rate limit **10 requests / 10 min per IP** (Challenge or 429).
- `/api/auth/login` (`POST`): Rate limit **10 requests / 15 min per IP**.
- `/api/auth/forgot-password` (`POST`): Rate limit **5 requests / 15 min per IP**.
- Optional Bot Protection / Attack Challenge Mode if traffic spikes unexpectedly.

## 2. Supabase Auth Dashboard Hardening

In **Supabase Dashboard → Authentication**:
1. **Providers → Email → Enable Sign Ups:** Turn **OFF** *(live probe on 2026-12-30 showed `disable_signup: false`)*.
2. **URL Configuration:**
   - **Site URL:** `https://meera-solar.vercel.app`
   - **Redirect URLs:** `https://meera-solar.vercel.app/admin/reset-password`
3. **Rate Limits:** Keep strict defaults enabled for sign-in, password reset, and token endpoints.
4. **MFA (Recommended):** Enroll owner accounts in TOTP MFA when available.
5. **Password Policy:** Enforce minimum 12 characters in Supabase Auth settings to match app validation.

## 3. Supabase Database & Storage Security

1. Promote your primary admin row in `public.admin_users` to `role = 'owner'` *(live check showed 1 `admin` and 0 `owner` rows)*.
2. Execute `supabase/migrations/0002_security_hardening.sql` *(verified not yet applied)*.
3. Optional confidentiality upgrade: if draft project photographs must remain inaccessible even to someone guessing a random UUID URL, change bucket `project-media` to `public = false` and switch public gallery rendering to signed URLs.

## 4. Application-Layer Protections Already Active

- Scoped CSP (`public`, `admin`, `api`) with **no** `unsafe-eval` and **no** wildcard (`*`) script/frame sources.
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- Strict same-origin CSRF check (`Sec-Fetch-Site` / `Origin` / `Referer`) on **all** non-safe `/api/*` requests, including JSON and bodyless `DELETE`.
- Zero wildcard CORS (`Access-Control-Allow-Origin`) headers anywhere.
- Astro `devToolbar` disabled; zero stack traces or internal env var names leaked in error responses.
- Request body size caps (`4–32 KB`), magic-byte image checks, `sharp` WebP re-encode (`limitInputPixels: 40_000_000`), PostgREST search sanitization, CSV formula neutralization, and JSON-LD `<` escaping.
