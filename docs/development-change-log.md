# Development Change Log

All tracked file changes on both feature branches received individual Git commits and verified pushes using real-time timestamps (zero backdating).

---

## Feature 1 — Product-Based Quotation System (Merged into `main` via PR #1)

- **Branch:** `feat/product-quotation-system` (isolated from production `main` @ `dff50e8`)
- **Commit Policy:** Strictly **1 file = 1 commit = 1 individual push** with real-time timestamps (zero backdating).
- **Validation Summary:** `pnpm check` (95 files: 0 errors, 0 warnings, 0 hints), `pnpm typecheck` (0 errors), `pnpm test` (8 files / 58 tests passed), `pnpm build` (server built in 3.68s).

| # | Timestamp (IST) | File | Commit Summary | Commit | Push Status |
|---:|---|---|---|---|---|
| 1 | 2027-01-02T09:07:07+05:30 | `scripts/commit-push-file.mjs` | chore(git): add single-file commit and push helper | `c54fb20` | Verified (remote matched) |
| 2 | 2027-01-02T09:07:11+05:30 | `scripts/git-auto-commit.mjs` | chore(git): add sequential filesystem auto-commit watcher | `cbdb1d9` | Verified (remote matched) |
| 3 | 2027-01-02T09:08:06+05:30 | `supabase/migrations/0003_quotations_catalog.sql` | feat(db): add product catalogue, compatibility, and quotation schema migration | `ba33c90` | Verified (remote matched) |
| 4 | 2027-01-02T09:08:10+05:30 | `supabase/migrations/0004_storage_buckets.sql` | feat(storage): add dedicated product-images and private quotation-pdfs buckets migration | `0198184` | Verified (remote matched) |
| 5 | 2027-01-02T09:08:13+05:30 | `src/lib/catalog-types.ts` | feat(types): add shared product catalogue and quotation TypeScript types | `9fa9961` | Verified (remote matched) |
| 6 | 2027-01-02T09:08:47+05:30 | `src/lib/product-storage.ts` | feat(storage): add product image and private quotation PDF storage helpers | `a6fe26f` | Verified (remote matched) |
| 7 | 2027-01-02T09:08:50+05:30 | `src/lib/catalog-validation.ts` | feat(validation): add Zod v4 schemas for catalogue, pricing, compatibility, and quotations | `adc2ae7` | Verified (remote matched) |
| 8 | 2027-01-02T09:09:04+05:30 | `src/assets/pdf/meera-logo-mark.png` | feat(assets): add PNG brand mark for server-side quotation PDF embedding | `2c8ae7c` | Verified (remote matched) |
| 9 | 2027-01-02T09:09:08+05:30 | `src/assets/pdf/NotoSans-Regular.ttf` | feat(assets): add Noto Sans Regular TTF font supporting INR rupee glyph | `1a41efe` | Verified (remote matched) |
| 10 | 2027-01-02T09:09:14+05:30 | `src/assets/pdf/NotoSans-Bold.ttf` | feat(assets): add Noto Sans Bold TTF font supporting INR rupee glyph | `581edd5` | Verified (remote matched) |
| 11 | 2027-01-02T09:10:10+05:30 | `package.json` | chore(deps): add pdf-lib and @pdf-lib/fontkit for quotation PDF generation | `30febbe` | Verified (remote matched) |
| 12 | 2027-01-02T09:10:14+05:30 | `pnpm-lock.yaml` | chore(lock): update pnpm-lock.yaml for pdf-lib and @pdf-lib/fontkit | `53ed874` | Verified (remote matched) |
| 13 | 2027-01-02T09:10:18+05:30 | `src/lib/catalog-data.ts` | feat(catalog): add Supabase data loaders and row hydration helpers | `1576432` | Verified (remote matched) |
| 14 | 2027-01-02T09:10:21+05:30 | `src/lib/compatibility.ts` | feat(compat): add modular server-side solar compatibility engine | `b665d43` | Verified (remote matched) |
| 15 | 2027-01-02T09:10:25+05:30 | `src/lib/quotation-calc.ts` | feat(quotation): add integer-paise server-side quotation calculation engine | `f8655f6` | Verified (remote matched) |
| 16 | 2027-01-02T09:11:20+05:30 | `astro.config.mjs` | chore(build): include quotation PDF assets in Vercel serverless bundle | `798bb98` | Verified (remote matched) |
| 17 | 2027-01-02T09:11:25+05:30 | `src/lib/quotation-security.ts` | feat(security): add SHA-256 constant-time quotation token helpers | `fa2849d` | Verified (remote matched) |
| 18 | 2027-01-02T09:11:28+05:30 | `src/lib/quotation-pdf.ts` | feat(pdf): add multi-page A4 quotation PDF generator using pdf-lib and Noto Sans | `b283489` | Verified (remote matched) |
| 19 | 2027-01-02T09:11:31+05:30 | `src/pages/api/product-categories.ts` | feat(api): add public product categories endpoint | `e80d11a` | Verified (remote matched) |
| 20 | 2027-01-02T09:11:35+05:30 | `src/pages/api/products/index.ts` | feat(api): add public filterable products listing endpoint | `8285c5b` | Verified (remote matched) |
| 21 | 2027-01-02T09:11:39+05:30 | `src/pages/api/products/[slug].ts` | feat(api): add public product detail endpoint by slug | `be945f4` | Verified (remote matched) |
| 22 | 2027-01-02T09:11:42+05:30 | `src/pages/api/quotations/validate.ts` | feat(api): add server-side quotation validation and pricing preview endpoint | `667ae9c` | Verified (remote matched) |
| 23 | 2027-01-02T09:11:46+05:30 | `src/pages/api/quotations/index.ts` | feat(api): add atomic server-recalculated quotation submission endpoint | `c539c1f` | Verified (remote matched) |
| 24 | 2027-01-02T09:11:49+05:30 | `src/pages/api/quotations/pdf.ts` | feat(api): add token-verified public quotation PDF download endpoint | `b83221c` | Verified (remote matched) |
| 25 | 2027-01-02T09:12:48+05:30 | `src/pages/api/admin/product-categories/index.ts` | feat(api): add admin product categories list and create endpoint | `c953c31` | Verified (remote matched) |
| 26 | 2027-01-02T09:12:52+05:30 | `src/pages/api/admin/product-categories/[id].ts` | feat(api): add admin product category update and restricted delete endpoint | `257847a` | Verified (remote matched) |
| 27 | 2027-01-02T09:12:56+05:30 | `src/pages/api/admin/products/index.ts` | feat(api): add admin products listing and create endpoint | `bc23b48` | Verified (remote matched) |
| 28 | 2027-01-02T09:12:59+05:30 | `src/pages/api/admin/products/[id].ts` | feat(api): add admin product detail, update, and owner delete endpoint | `369f8e6` | Verified (remote matched) |
| 29 | 2027-01-02T09:13:03+05:30 | `src/pages/api/admin/products/[id]/images.ts` | feat(api): add admin product image upload, reorder, replace, and safe delete endpoint | `73ab334` | Verified (remote matched) |
| 30 | 2027-01-02T09:13:07+05:30 | `src/pages/api/admin/products/[id]/price.ts` | feat(api): add audited selling-price update and history endpoint | `d9af47a` | Verified (remote matched) |
| 31 | 2027-01-02T09:13:10+05:30 | `src/pages/api/admin/compatibility-rules/index.ts` | feat(api): add admin compatibility rules CRUD endpoint | `46a9f4a` | Verified (remote matched) |
| 32 | 2027-01-02T09:13:14+05:30 | `src/pages/api/admin/quotation-config/index.ts` | feat(api): add owner-only versioned quotation configuration endpoint | `81e200f` | Verified (remote matched) |
| 33 | 2027-01-02T09:13:17+05:30 | `src/pages/api/admin/quotations/index.ts` | feat(api): add admin quotations list and filter endpoint | `89f56f1` | Verified (remote matched) |
| 34 | 2027-01-02T09:13:21+05:30 | `src/pages/api/admin/quotations/[id].ts` | feat(api): add admin quotation detail, transition, and delete endpoint | `18d0e98` | Verified (remote matched) |
| 35 | 2027-01-02T09:13:24+05:30 | `src/pages/api/admin/quotations/[id]/pdf.ts` | feat(api): add authenticated admin quotation PDF generation endpoint | `afa16ab` | Verified (remote matched) |
| 36 | 2027-01-02T09:13:27+05:30 | `src/pages/api/admin/quotations/export.ts` | feat(api): add formula-safe admin quotations CSV export endpoint | `f776798` | Verified (remote matched) |
| 37 | 2027-01-02T09:14:39+05:30 | `src/pages/products/index.astro` | feat(ui): add database-driven customer products catalogue page | `fb17596` | Verified (remote matched) |
| 38 | 2027-01-02T09:14:44+05:30 | `src/pages/products/[slug].astro` | feat(ui): add product detail page with gallery, specs, and quote cart action | `45a9a32` | Verified (remote matched) |
| 39 | 2027-01-02T09:14:47+05:30 | `src/pages/quote.astro` | feat(ui): add guided product-based quotation builder with live server validation | `f63bc46` | Verified (remote matched) |
| 40 | 2027-01-02T09:14:51+05:30 | `src/components/Header.astro` | feat(nav): add Products and Get quote links to site header | `f578cd1` | Verified (remote matched) |
| 41 | 2027-01-02T09:14:55+05:30 | `src/components/Footer.astro` | feat(nav): add Products Catalogue and Instant Quotation links to footer | `93a293f` | Verified (remote matched) |
| 42 | 2027-01-02T09:14:58+05:30 | `src/pages/sitemap.xml.ts` | feat(seo): include /products and /quote in canonical sitemap.xml | `7b338a9` | Verified (remote matched) |
| 43 | 2027-01-02T09:15:03+05:30 | `src/pages/index.astro` | feat(home): add Build quotation CTA button to homepage overview | `0a78943` | Verified (remote matched) |
| 44 | 2027-01-02T09:15:07+05:30 | `src/pages/services.astro` | feat(services): add Build product quotation CTA to services page | `b4082c3` | Verified (remote matched) |
| 45 | 2027-01-02T09:15:11+05:30 | `src/layouts/AdminLayout.astro` | feat(admin): add catalogue, compatibility, and quotation navigation links | `a29049e` | Verified (remote matched) |
| 46 | 2027-01-02T09:15:16+05:30 | `src/pages/admin/index.astro` | feat(admin): add quick actions for quotations, products, categories, rules, and config | `5288dac` | Verified (remote matched) |
| 47 | 2027-01-02T09:15:36+05:30 | `src/pages/admin/product-categories.astro` | feat(admin): add product categories management page | `b40be03` | Verified (remote matched) |
| 48 | 2027-01-02T09:15:41+05:30 | `src/pages/admin/compatibility-rules.astro` | feat(admin): add compatibility rules management page | `1fe1764` | Verified (remote matched) |
| 49 | 2027-01-02T09:15:44+05:30 | `src/pages/admin/quotation-config.astro` | feat(admin): add owner-only versioned quotation configuration page | `1a441d2` | Verified (remote matched) |
| 50 | 2027-01-02T09:15:48+05:30 | `src/pages/admin/products.astro` | feat(admin): add product, selling-price history, and image management page | `6e1dee7` | Verified (remote matched) |
| 51 | 2027-01-02T09:15:52+05:30 | `src/pages/admin/quotations.astro` | feat(admin): add quotations management, status transitions, and PDF console | `d68ba15` | Verified (remote matched) |
| 52 | 2027-01-02T09:16:43+05:30 | `src/lib/catalog-validation.ts` | refactor(validation): remove deprecated Zod v4 .finite() calls for zero hints | `ef307a1` | Verified (remote matched) |
| 53 | 2027-01-02T09:16:49+05:30 | `src/pages/api/admin/quotation-config/index.ts` | fix(api): restore previous active quotation config if version insert fails | `fcb9009` | Verified (remote matched) |
| 54 | 2027-01-02T09:16:52+05:30 | `tests/quotation-calc.test.ts` | test(quotation): add integer-paise calculation and validation unit tests | `6f90af3` | Verified (remote matched) |
| 55 | 2027-01-02T09:16:57+05:30 | `tests/compatibility.test.ts` | test(compat): add solar compatibility engine and missing-spec tests | `3926e7c` | Verified (remote matched) |
| 56 | 2027-01-02T09:17:08+05:30 | `tests/quotation-pdf.test.ts` | test(pdf): add multi-page A4 quotation PDF generation smoke test | `ffb464a` | Verified (remote matched) |
| 57 | 2027-01-02T09:17:12+05:30 | `tests/product-storage.test.ts` | test(security): add storage magic-byte, path traversal, and token verification tests | `a6675a1` | Verified (remote matched) |
| 58 | 2027-01-02T09:17:16+05:30 | `tests/endpoints.test.ts` | test(api): update sitemap check and add Feature 1 auth/RBAC/token endpoint tests | `efc35a6` | Verified (remote matched) |
| 59 | 2027-01-02T09:17:19+05:30 | `tests/security.test.ts` | test(security): verify Feature 1 RLS, private PDF bucket, and no cost/stock invariants | `1d913c6` | Verified (remote matched) |
| 60 | 2027-01-02T09:17:23+05:30 | `docs/FEATURE_1_RELEASE_GUIDE.md` | docs(release): add Feature 1 migration, storage, owner config, and rollout guide | `72906b4` | Verified (remote matched) |

*(Note: This change log itself is committed as its own single-file commit immediately after generation to avoid recursive watcher loops.)*

---

## Feature 2 — Project Showcase

Branch: `feat/project-showcase` (branched from `main` @ `dff50e885a703b44af4169783e53d544cd0d00c6`; merged `origin/main` @ `9297aef` to resolve conflicts with PR #1)

Every tracked file change received its own individual Git commit and individual verified push using real-time timestamps (no backdating).

| # | Date/Time | Phase | File | Summary | Commit | Validation | Push |
|---|---|---|---|---|---|---|---|
| 1 | 2027-01-02T09:28:25+05:30 | Git Automation | `scripts/commit-push-file.mjs` | chore(git): add single-file commit and push helper | `5146272` | pass | verified |
| 2 | 2027-01-02T09:28:30+05:30 | Git Automation | `scripts/git-auto-commit.mjs` | chore(git): add sequential filesystem auto-commit watcher | `bd402ee` | pass | verified |
| 3 | 2027-01-02T09:29:27+05:30 | Database & RLS | `supabase/migrations/0005_project_showcase.sql` | feat(db): extend existing projects and media tables for Project Showcase | `68382d9` | pass | verified |
| 4 | 2027-01-02T09:29:33+05:30 | Validation & Helpers | `src/lib/project-showcase.ts` | feat(projects): add showcase types, Zod validation, filtering, and query helpers | `24c8479` | pass | verified |
| 5 | 2027-01-02T09:30:23+05:30 | Public API | `src/pages/api/projects/index.ts` | feat(api): add public filterable and paginated projects endpoint | `45c3d8f` | pass | verified |
| 6 | 2027-01-02T09:30:27+05:30 | Public API | `src/pages/api/projects/filters.ts` | feat(api): add public project filter facets endpoint | `dd0b6d3` | pass | verified |
| 7 | 2027-01-02T09:30:32+05:30 | Public API | `src/pages/api/projects/[slug].ts` | feat(api): add public project detail endpoint with related projects | `8a68791` | pass | verified |
| 8 | 2027-01-02T09:30:36+05:30 | Admin API | `src/pages/api/admin/projects/[id].ts` | feat(api): add admin project detail, update, and guarded delete endpoint | `3e0b6f1` | pass | verified |
| 9 | 2027-01-02T09:30:39+05:30 | Admin API | `src/pages/api/admin/projects/[id]/publish.ts` | feat(api): add admin project publish/unpublish lifecycle endpoint | `db2d1c4` | pass | verified |
| 10 | 2027-01-02T09:30:43+05:30 | Admin API | `src/pages/api/admin/projects/[id]/archive.ts` | feat(api): add admin project archive endpoint | `1fe2bdb` | pass | verified |
| 11 | 2027-01-02T09:30:46+05:30 | Media Upload & Storage API | `src/pages/api/admin/projects/[id]/media/index.ts` | feat(api): add admin multi-image upload and replace endpoint with sharp optimization | `889faeb` | pass | verified |
| 12 | 2027-01-02T09:30:49+05:30 | Media Upload & Storage API | `src/pages/api/admin/projects/[id]/media/[mediaId].ts` | feat(api): add IDOR-safe admin project media update and delete endpoint | `3b0ec6b` | pass | verified |
| 13 | 2027-01-02T09:33:07+05:30 | SEO & Layout | `src/layouts/MainLayout.astro` | feat(seo): support absolute OG image URLs and custom alt text in MainLayout | `c5854ff` | pass | verified |
| 14 | 2027-01-02T09:33:11+05:30 | Admin API | `src/pages/api/admin/projects/index.ts` | feat(projects): extend admin projects API with filters, metrics, and publish lifecycle | `dc9c9aa` | pass | verified |
| 15 | 2027-01-02T09:33:15+05:30 | Public Showcase UI | `src/components/ProjectGallery.astro` | feat(projects): link showcase cards to project detail pages with honest empty state | `a979219` | pass | verified |
| 16 | 2027-01-02T09:33:18+05:30 | Public Showcase UI | `src/pages/projects.astro` | feat(projects): build filterable, searchable, paginated public project showcase | `c5ce1b6` | pass | verified |
| 17 | 2027-01-02T09:33:21+05:30 | Public Showcase UI | `src/pages/projects/[slug].astro` | feat(projects): add dynamic project detail page with gallery, lightbox, and before-after slider | `11081b9` | pass | verified |
| 18 | 2027-01-02T09:33:25+05:30 | SEO & Sitemap | `src/pages/sitemap.xml.ts` | feat(seo): include published completed project detail URLs in dynamic sitemap | `2558a23` | pass | verified |
| 19 | 2027-01-02T09:33:28+05:30 | Admin Panel | `src/pages/admin/projects.astro` | feat(admin): upgrade project management UI with metrics, lifecycle, and media manager | `eb28d3e` | pass | verified |
| 20 | 2027-01-02T09:33:32+05:30 | Automated Tests | `tests/project-showcase.test.ts` | test(projects): add unit tests for showcase schemas, pairing, and publish checks | `75bb1c5` | pass | verified |
| 21 | 2027-01-02T09:33:35+05:30 | Automated Tests | `tests/endpoints.test.ts` | test(projects): cover public slug validation and admin project/media auth guards | `25066a4` | pass | verified |
| 22 | 2027-01-02T09:33:39+05:30 | Automated Tests | `tests/security.test.ts` | test(security): assert project showcase migration constraints and RLS invariants | `4137b71` | pass | verified |

Note: This file itself (`docs/development-change-log.md`) was committed and pushed individually as commit #23 (`a2ca3a2`).

---

## Feature 3 — Installation Tracking System

Branch: `feat/installation-tracking` (branched from `feat/project-showcase` @ `10cb6ea`, which already contains Feature 1 + Feature 2 cleanly merged)

Every tracked file change received its own individual Git commit and individual verified push using real-time timestamps (no backdating).

| # | Date/Time | File | Summary | Commit | Validation | Push |
|---|---|---|---|---|---|---|
| 1 | 2027-01-02T21:33:20+05:30 | `supabase/migrations/0006_installation_tracking.sql` | feat(tracking): add installation tracking schema, milestones, RLS, and private media bucket | `45f941c` | pass | verified |
| 2 | 2027-01-02T21:33:58+05:30 | `src/lib/installation-tracking.ts` | feat(tracking): add 7-stage domain model, CSPRNG tracking ID, transition rules, and Zod schemas | `49e8d7b` | pass | verified |
| 3 | 2027-01-02T21:34:28+05:30 | `src/lib/tracking-security.ts` | feat(tracking): add salted HMAC OTP and scoped revocable tracking session helpers | `f769e4b` | pass | verified |
| 4 | 2027-01-02T21:34:53+05:30 | `src/env.d.ts` | chore(env): declare optional email and WhatsApp notification env types | `1d4c548` | pass | verified |
| 5 | 2027-01-02T21:36:07+05:30 | `src/lib/tracking-notifications.ts` | feat(tracking): add deduplicated email and WhatsApp notification provider abstraction | `b2e8dec` | pass | verified |
| 6 | 2027-01-02T21:36:40+05:30 | `src/lib/tracking-media.ts` | feat(tracking): add private installation-media Sharp processor and signed URL helper | `6003488` | pass | verified |
| 7 | 2027-01-02T21:37:17+05:30 | `src/pages/api/tracking/request-code.ts` | feat(tracking): add enumeration-safe OTP verification request endpoint | `6d7ad28` | pass | verified |
| 8 | 2027-01-02T21:37:58+05:30 | `src/pages/api/tracking/verify.ts` | feat(tracking): add constant-time OTP verification and revocable session endpoint | `f1752e6` | pass | verified |
| 9 | 2027-01-02T21:38:34+05:30 | `src/pages/api/tracking/session.ts` | feat(tracking): add cookie-scoped customer tracking session endpoint with signed media URLs | `00d938e` | pass | verified |
| 10 | 2027-01-02T21:39:03+05:30 | `src/pages/api/tracking/logout.ts` | feat(tracking): add customer tracking session logout and revocation endpoint | `1b868ad` | pass | verified |
| 11 | 2027-01-02T21:39:34+05:30 | `src/pages/api/admin/tracking/index.ts` | feat(tracking): add admin installation tracking list, filters, and 9-metric dashboard API | `3b17198` | pass | verified |
| 12 | 2027-01-02T21:40:03+05:30 | `src/pages/api/admin/tracking/convert-enquiry.ts` | feat(tracking): add atomic enquiry-to-installation conversion endpoint with collision retry | `36cf85e` | pass | verified |
| 13 | 2027-01-02T21:40:39+05:30 | `src/pages/api/admin/tracking/[id].ts` | feat(tracking): add admin tracking detail, stage transition, audit, and owner delete API | `0c30556` | pass | verified |
| 14 | 2027-01-02T21:41:11+05:30 | `src/pages/api/admin/tracking/[id]/estimate.ts` | feat(tracking): add completion estimate and delay update API with audit and notifications | `2173151` | pass | verified |
| 15 | 2027-01-02T21:41:55+05:30 | `src/pages/api/admin/tracking/[id]/media.ts` | feat(tracking): add private installation progress media upload, visibility, and owner delete API | `8597df4` | pass | verified |
| 16 | 2027-01-02T21:42:20+05:30 | `src/pages/api/admin/tracking/notifications/retry.ts` | feat(tracking): add safe admin retry endpoint for failed or queued notifications | `be259fc` | pass | verified |
| 17 | 2027-01-02T21:43:12+05:30 | `src/pages/track-installation.astro` | feat(tracking): add customer /track-installation page with OTP verification and 7-stage timeline | `eda70b5` | pass | verified |
| 18 | 2027-01-02T21:43:47+05:30 | `src/components/Footer.astro` | feat(nav): add Track Installation link to site footer | `7bb1404` | pass | verified |
| 19 | 2027-01-02T21:44:05+05:30 | `src/components/Header.astro` | feat(nav): add Track Installation link to mobile navigation drawer | `11ddaef` | pass | verified |
| 20 | 2027-01-02T21:45:04+05:30 | `src/pages/admin/tracking.astro` | feat(admin): add installation tracking console, 9 metrics, milestone manager, and private photo UI | `c9603e1` | pass | verified |
| 21 | 2027-01-02T21:45:29+05:30 | `src/layouts/AdminLayout.astro` | feat(admin): add Installations navigation link to admin sidebar | `e6e6f7a` | pass | verified |
| 22 | 2027-01-02T21:45:44+05:30 | `src/pages/admin/index.astro` | feat(admin): add Installation Tracking quick action on admin overview | `640bc17` | pass | verified |
| 23 | 2027-01-02T21:46:00+05:30 | `src/pages/admin/enquiries.astro` | feat(admin): add Convert to installation shortcut in enquiry detail modal | `4fcf778` | pass | verified |
| 24 | 2027-01-02T21:46:17+05:30 | `src/pages/sitemap.xml.ts` | feat(seo): add /track-installation route to canonical sitemap.xml | `24a7ae6` | pass | verified |
| 25 | 2027-01-02T21:46:51+05:30 | `tests/installation-tracking.test.ts` | test(tracking): add unit tests for tracking IDs, transitions, OTP hashing, and notifications | `05d26f2` | pass | verified |
| 26 | 2027-01-02T21:47:22+05:30 | `tests/endpoints.test.ts` | test(tracking): cover sitemap update, spoofed session denial, rate limiting, and admin RBAC | `fb0eeea` | pass | verified |
| 27 | 2027-01-02T21:47:50+05:30 | `tests/security.test.ts` | test(security): verify Feature 3 RLS, private media bucket, and zero sensitive logging | `bdb45f2` | pass | verified |

Note: This change log update itself (`docs/development-change-log.md`) is committed and pushed individually as commit #28 under the same one-file-one-commit-one-push rule.
