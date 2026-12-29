# Meera Enterprises (Solar) — Website & Admin Panel

Production-oriented website and secure admin dashboard for **Meera Enterprises (Solar)**, Jaunpur, Uttar Pradesh (`https://meerasolar.in`).

- **Established:** 24 June 2025
- **Address:** Lakhanpur, Shahganj Road, Near Kamla Nehru School, Jaunpur, Uttar Pradesh 222001, India
- **Phone / WhatsApp:** +91 7800559676
- **Email:** meeraenterprises62jnp@gmail.com
- **Business Hours:** Monday–Sunday, 10:00 AM–10:00 PM

---

## 1. Architecture Overview

- **Framework:** Astro 5 (`output: 'server'`) with strict TypeScript and `@astrojs/vercel`
- **Package Manager:** `pnpm`
- **Public Rendering:** Option A — Edge-cached SSR (`Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`) backed by Supabase PostgreSQL, with automatic verified static fallback (`src/lib/defaults.ts`) when Supabase environment variables are absent or unreachable.
- **Animation:** Custom inline SVG compositions (desktop `1440×810` + mobile portrait `430×780`) driven by a single ~8s GSAP master timeline (`src/components/SolarIntro.astro`, `src/scripts/solar-animation.ts`) with Skip/Replay controls, `sessionStorage` play-once, `prefers-reduced-motion` static final frame, and no-JS static fallback.
- **Public Enquiry Pipeline:** Explicit dual-step submission:
  1. Email notification via **Web3Forms** (`PUBLIC_WEB3FORMS_ACCESS_KEY`)
  2. Validated database insert via `POST /api/enquiries` into **Supabase PostgreSQL** (`enquiries`)
  - Partial failures are reported truthfully without claiming unconfirmed success.
- **Admin Dashboard (`/admin`):** Protected by **Supabase Auth** (`@supabase/ssr`, `HttpOnly`, `SameSite=Lax`, `Secure` in production), server-side `getUser()` verification in `src/middleware.ts`, active allowlist check against `public.admin_users`, and PostgreSQL **Row Level Security (RLS)** on every table.
- **Media Storage:** **Supabase Storage** bucket `project-media` with magic-byte verification, `sharp` re-encoding to WebP (strips EXIF metadata), 5 MB limit, and UUID filenames.

---

## 2. Public Pages & Legacy Redirects

Canonical pages included in `/sitemap.xml`:
- `/` — Home (13-section sequence including animated solar intro, comparison, brands handled, FAQs, areas, and enquiry form)
- `/about` — Story, founding date, approach, coverage, contact info
- `/services` — All 12 services with *what it is*, *who it suits*, *key considerations*, and on-grid/hybrid/off-grid comparison table
- `/projects` — Verified installation gallery (shows an honest empty state until real installations are published via `/admin`)
- `/contact` — Full NAP, address-based Google Maps embed, enquiry form, social links

Legacy URL handling (`vercel.json`):
- The 100 thin duplicate doorway URLs from the previous site (`/best-solar-energy-installation-company-in-<locality>`) permanently redirect (`301`) to `/services`.
- `/sitemap_index.xml` and `/page-sitemap.xml` redirect (`301`) to `/sitemap.xml`.
- `/faq` redirects (`301`) to `/#faq`.

---

## 3. Local Setup & Installation

Prerequisites: Node.js 22+ (tested on v24.18.1) and `pnpm`.

```bash
pnpm install
cp .env.example .env
# Edit .env with your local/staging values (never commit .env!)
pnpm dev
```

Useful commands:
- `pnpm dev` — Start local Astro dev server
- `pnpm check` — Run `astro check` (TypeScript + Astro template diagnostics)
- `pnpm test` — Run Vitest unit & security contract tests
- `pnpm build` — Type-check and build production bundle for Vercel

---

## 4. Environment Variables

Configure these in `.env` locally and in **Vercel → Project Settings → Environment Variables**:

| Variable | Scope | Required | Where to Obtain / Purpose |
|---|---|---|---|
| `PUBLIC_SITE_URL` | Public | Yes | Canonical domain, e.g. `https://meerasolar.in` |
| `PUBLIC_WEB3FORMS_ACCESS_KEY` | Public | For email delivery | [web3forms.com](https://web3forms.com/) — register an access key routed to `meeraenterprises62jnp@gmail.com` |
| `PUBLIC_SUPABASE_URL` | Public | For CMS/Admin | Supabase Dashboard → Project Settings → API → Project URL |
| `PUBLIC_SUPABASE_ANON_KEY` | Public | For CMS/Admin | Supabase Dashboard → Project Settings → API → `anon` public key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | For DB enquiry writes & admin bootstrap | Supabase Dashboard → Project Settings → API → `service_role` key (**never prefix with `PUBLIC_`**) |
| `SUPABASE_STORAGE_BUCKET` | Server-only | Optional | Defaults to `project-media` |
| `PUBLIC_MAP_QUERY` | Public | Optional | Address query or verified lat,lng for Google Maps embed |

---

## 5. Supabase Database, Storage & Auth Setup

1. Create a new Supabase project.
2. Open **SQL Editor** and run `supabase/migrations/0001_initial_schema.sql`.
   - Creates `admin_users`, `enquiries`, `services`, `projects`, `media`, `faqs`, `site_settings`.
   - Enables RLS on **all** tables with `public.is_active_admin()`.
   - Creates the `project-media` Storage bucket (5 MB cap, JPEG/PNG/WebP/AVIF only) with public read and active-admin write/delete policies.
3. Run `supabase/seed.sql` to load verified business info, 12 services, and 8 factual FAQs (zero fake projects, reviews, or ratings).
4. In **Authentication → Providers → Email**:
   - Disable **Enable Sign Ups** (no public administrator registration).
5. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://meerasolar.in`.
   - Add Redirect URL: `https://meerasolar.in/admin/reset-password` (and `http://localhost:4321/admin/reset-password` for local testing).

### Creating the First Administrator

Never commit admin passwords or hardcode defaults. Run locally:

```bash
PUBLIC_SUPABASE_URL="https://your-project.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
ADMIN_EMAIL="your-admin@example.com" \
ADMIN_PASSWORD="StrongUniquePassword123!" \
ADMIN_FULL_NAME="Meera Enterprises Owner" \
ADMIN_ROLE="owner" \
pnpm create-admin
```

Alternatively, create the user in **Supabase → Authentication → Users**, then insert their UUID into `public.admin_users`:

```sql
insert into public.admin_users (user_id, email, full_name, role, is_active)
values ('<AUTH_USER_UUID>', 'your-admin@example.com', 'Owner Name', 'owner', true);
```

---

## 6. Using the Admin Panel (`/admin`)

- **Overview:** Real live counts from Supabase (enquiries by status, published/draft projects, services, FAQs, settings).
- **Enquiries:** Search, filter by status, open details, mark `new`/`read`/`replied`/`archived`, save internal notes, open WhatsApp directly to the customer's number, copy contact info, export filtered CSV (with formula-injection protection), and delete with confirmation.
- **Services:** Add, edit, reorder, feature on homepage, publish/unpublish, delete.
- **Projects:** Create draft or published entries with optional verified capacity (kW) and completion date, attach photos via optimized WebP upload, delete with confirmation.
- **FAQs:** Add, edit, reorder, publish/unpublish, delete.
- **Media Library:** Drag/select image upload with live preview, alt text editing, URL copy, and Storage + DB deletion.
- **Settings:** Edit business details, homepage copy, about text, social URLs, SEO metadata, and update administrator password (secrets are never exposed).

---

## 7. Vercel Deployment & Rollback

> Do **not** deploy to production or change DNS until explicitly approved and verified.

1. Connect the GitHub repository (`LexonPro/meeraSolar`) to a new Vercel project.
2. Framework preset is auto-detected (`astro`, build command `pnpm build`).
3. Add all environment variables from Section 4 (ensure `SUPABASE_SERVICE_ROLE_KEY` is marked sensitive / server-only).
4. Deploy to a **Preview URL** first and verify:
   - All 5 public pages, SolarIntro animation, mobile/tablet/desktop responsiveness
   - Web3Forms email delivery to `meeraenterprises62jnp@gmail.com`
   - Enquiry insertion into Supabase and appearance in `/admin/enquiries`
   - Admin login/logout, unauthenticated redirect from `/admin`, 401 on `/api/admin/*`
   - Image upload to `project-media`
   - Google Maps pin physically verified against the storefront at Lakhanpur, Shahganj Road, Near Kamla Nehru School
5. **Rollback:** In Vercel → Deployments, promote the previous known-good deployment with **Instant Rollback**. Keep DNS records pointing to the previous host until preview verification succeeds.

---

## 8. Security Notes

- `security.checkOrigin: true` in Astro 5 enforces same-origin CSRF checks for mutations.
- No `SUPABASE_SERVICE_ROLE_KEY` or admin secrets exist in client-side bundles.
- Admin dashboard scripts render untrusted database text with `textContent` / DOM builders (no `innerHTML`).
- CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
- Uploaded images undergo MIME check, magic-byte sniffing, and `sharp` re-encoding to WebP before Storage upload.
- In-memory rate limiting in `src/lib/rate-limit.ts` is scoped per warm serverless instance. For production distributed brute-force protection, pair with Supabase Auth rate limits and **Vercel Firewall** rules.
- Verify Supabase RLS independently after applying `0001_initial_schema.sql` using an anonymous key client (ensure `enquiries` and `admin_users` return empty/denied).

---

## 9. Troubleshooting

- **`Supabase not configured yet` banner on `/admin/login`:** Add `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to `.env` (or Vercel) and restart/redeploy.
- **Public enquiry form reports email not configured:** Set `PUBLIC_WEB3FORMS_ACCESS_KEY` to a real Web3Forms access key.
- **`403` on admin login:** User exists in Supabase Auth but is missing or inactive (`is_active = false`) in `public.admin_users`. Run `pnpm create-admin` or update `public.admin_users`.
- **Upload fails on valid image:** Confirm the file is under 5 MB, is a real JPEG/PNG/WebP/AVIF (not renamed SVG/HTML), and that the `project-media` bucket exists with the admin insert policy from `0001_initial_schema.sql`.
