# Production Environment Setup (`https://meera-solar.vercel.app`)

Never commit `.env`, API keys, tokens, or passwords to Git. Never print secret values in logs or screenshots.

## Complete Environment Variable Inventory

| Variable Name | Purpose | Status | Classification | Where to Configure | Environments | Safe Verification (no value exposed) |
|---|---|---|---|---|---|---|
| `PUBLIC_SITE_URL` | Canonical production URL (`https://meera-solar.vercel.app`) used for `<link rel="canonical">`, `og:url`, `sitemap.xml`, `robots.txt`, JSON-LD, and password-reset redirects | **Required** | Public | Vercel Project Settings + local `.env` | Production, Preview, Local | Inspect `<link rel="canonical">` and `/sitemap.xml` — must start with `https://meera-solar.vercel.app` |
| `PUBLIC_WEB3FORMS_ACCESS_KEY` | Browser access key for sending enquiry emails via `https://api.web3forms.com/submit` to `meeraenterprises62jnp@gmail.com` | **Required** for email delivery | Public (browser-scoped by Web3Forms) | Vercel Project Settings + local `.env` | Production, Preview (optional), Local | Absence of the "awaiting Web3Forms access key" note under the enquiry form on `/contact` |
| `PUBLIC_SUPABASE_URL` | Supabase project REST/Auth endpoint (`https://<ref>.supabase.co`) | **Required** | Public | Vercel Project Settings + local `.env` | Production, Preview, Local | `/admin/login` renders the sign-in form without "Sign-in is temporarily unavailable" |
| `PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous/public key (strictly constrained by PostgreSQL RLS) | **Required** | Public | Vercel Project Settings + local `.env` | Production, Preview, Local | Public pages load DB content; `anon` SELECT on `enquiries`/`admin_users` returns `[]` |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-only key used by `POST /api/enquiries` (DB insert) and local bootstrap script | **Required** | **SECRET (server-only — NEVER prefix with `PUBLIC_`)** | Vercel Project Settings (Sensitive) + local `.env` | Production, Preview, Local | Confirm client-bundle grep finds `0` occurrences in `.vercel/output/static/` and `POST /api/enquiries` returns `201` (not `503`) |
| `SUPABASE_STORAGE_BUCKET` | Storage bucket name for project gallery uploads (defaults to `project-media`) | Optional | Server-only config | Vercel Project Settings / `.env` | Production, Preview, Local | Upload works in `/admin/media` and image loads from `project-media` bucket |
| `PUBLIC_MAP_QUERY` | Address query or verified `lat,lng` coordinates for Google Maps embed on `/contact` | Optional | Public | Vercel Project Settings / `.env` | Production, Preview, Local | Inspect map iframe location pin on `/contact` |
| `ADMIN_EMAIL` | One-time local CLI bootstrap (`pnpm create-admin`) | Bootstrap-only | Local config — **DO NOT SET IN VERCEL** | Local terminal/env only | Local (one-time) | Remove from `.env` after provisioning |
| `ADMIN_PASSWORD` | One-time local CLI bootstrap (`pnpm create-admin`) | Bootstrap-only | **SECRET — DO NOT SET IN VERCEL** | Local terminal/env only | Local (one-time) | Remove from `.env` after provisioning |
| `ADMIN_FULL_NAME` | One-time local CLI bootstrap (`pnpm create-admin`) | Bootstrap-only | Local config — **DO NOT SET IN VERCEL** | Local terminal/env only | Local (one-time) | Remove from `.env` after provisioning |
| `ADMIN_ROLE` | One-time local CLI bootstrap (`owner` or `admin`) | Bootstrap-only | Local config — **DO NOT SET IN VERCEL** | Local terminal/env only | Local (one-time) | Remove from `.env` after provisioning |

## Local `.env` Hygiene

- Keep `.env` ignored by Git (`.gitignore` already ignores `.env` and `.env.*`, allowing only `.env.example`).
- Restrict file permissions: `chmod 600 .env` (verified `-rw-------`).
- Remove `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME`, and `ADMIN_ROLE` from local `.env` once your `owner` account exists in `public.admin_users`.

## Current Verified Local `.env` Readiness (2026-12-30, zero values printed)

- `PUBLIC_SITE_URL`: Configured and matches `https://meera-solar.vercel.app`
- `PUBLIC_SUPABASE_URL`: Set (non-placeholder)
- `PUBLIC_SUPABASE_ANON_KEY`: Set (non-placeholder)
- `SUPABASE_SERVICE_ROLE_KEY`: Set (non-placeholder)
- `SUPABASE_STORAGE_BUCKET`: Set (non-placeholder)
- `PUBLIC_MAP_QUERY`: Set (non-placeholder)
- `PUBLIC_WEB3FORMS_ACCESS_KEY`: **PLACEHOLDER / MISSING** — real key required before launch
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_FULL_NAME` / `ADMIN_ROLE`: Present in local `.env` (remove after provisioning; never add to Vercel)

## Code Helper

Use `auditRuntimeEnv()` from `src/lib/env.ts` in tests or server health checks to inspect missing or placeholder variable names without printing any values.
