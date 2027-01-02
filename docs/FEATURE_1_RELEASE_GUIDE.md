# Feature 1 Release Guide — Product-Based Quotation System

> **IMPORTANT:** Do **not** execute SQL migrations against production Supabase or promote to production `main` until explicitly approved by the business owner.

## 1. Prerequisites in Supabase Dashboard (Pending Live Execution)

Verified read-only on `2027-01-02`:
- `public.admin_users` currently has **1** active account with `role = 'admin'` and **0** accounts with `role = 'owner'`.
- `supabase/migrations/0002_security_hardening.sql` has **not** been applied yet (`is_admin_owner()` returns `PGRST202`, `anon` can still execute `is_active_admin()`).
- Only the `project-media` Storage bucket exists (`product-images` and `quotation-pdfs` are created by `0004_storage_buckets.sql`).

### Step-by-Step Setup Order

1. **Promote primary administrator to `owner`:**
   ```sql
   update public.admin_users
   set role = 'owner'
   where email = '<OWNER_EMAIL>';
   ```
   Verify `select email, role, is_active from public.admin_users;` returns an active `owner`.

2. **Disable public Auth signups** in Supabase Dashboard → Authentication → Providers → Email → **Enable Sign Ups = OFF**.

3. **Apply migrations sequentially** in Supabase Dashboard → SQL Editor:
   1. `supabase/migrations/0002_security_hardening.sql`
   2. `supabase/migrations/0003_quotations_catalog.sql`
   3. `supabase/migrations/0004_storage_buckets.sql`

   *Safety note:* `0003_quotations_catalog.sql` is idempotent and does not fail if run before `0002`, but running `0002` first hardens existing tables too. None of these migrations modify or drop existing data or touch `project-media`.

4. **Verify Storage buckets** in Supabase Dashboard → Storage:
   - `product-images`: `public = true`, max `5 MB`, allowed MIME types: `image/jpeg`, `image/png`, `image/webp`.
   - `quotation-pdfs`: `public = false` (PRIVATE), max `10 MB`, allowed MIME types: `application/pdf`.
   - `project-media`: unchanged.

5. **Post-migration RLS verification SQL (read-only):**
   ```sql
   select tablename, rowsecurity
   from pg_tables
   where schemaname = 'public'
     and tablename in (
       'product_categories', 'products', 'product_images', 'product_price_history',
       'product_compatibility_rules', 'product_compatibility_rule_products',
       'quotation_pricing_configs', 'quotation_sequences',
       'quotations', 'quotation_items', 'quotation_audit_logs'
     )
   order by tablename;

   select count(*) as seeded_categories from public.product_categories; -- expect 9
   select version, is_active, is_reviewed, tax_enabled, tax_rate_percent
   from public.quotation_pricing_configs; -- expect v1, active=true, reviewed=false, 0%
   ```

   With an anonymous (`anon`) key client, confirm:
   - `quotations`, `quotation_items`, `quotation_audit_logs`, `product_price_history`, `quotation_sequences`, `quotation_pricing_configs` return empty/denied.
   - `product_categories` returns the 9 active categories.

## 2. Environment Variables

No new **mandatory** environment variables were introduced for Feature 1! All existing Supabase variables remain unchanged:
- `PUBLIC_SITE_URL`
- `PUBLIC_SUPABASE_URL`
- `PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — never prefix with `PUBLIC_`)
- `SUPABASE_STORAGE_BUCKET` (existing `project-media` override; product/PDF buckets use dedicated names `product-images` and `quotation-pdfs`)
- `PUBLIC_WEB3FORMS_ACCESS_KEY` (still placeholder in local `.env` as of last audit; optional for existing enquiry emails)

## 3. Owner Configuration Checklist Before Public Launch

1. Open `/admin/quotation-config` signed in as `owner`:
   - Confirm applicable **tax name, tax rate %, and tax enable toggle** (default v1 is `0% / disabled / unreviewed`).
   - Confirm **installation charges** (flat or per-kW) and **transportation charges** (default ₹0).
   - Confirm **discount rules**, **validity days** (default 15), and **terms & conditions**.
   - Check **"Mark this configuration as reviewed by owner"** and save as Version 2.
2. Open `/admin/product-categories`: review the 9 initial categories and reorder/add/deactivate as needed.
3. Open `/admin/products`: add verified real products with accurate SKUs, selling prices (INR), availability (`Available` / `Unavailable`), warranty text, technical specifications (`wattage_wp`, `voc_v`, `rated_power_kw`, `max_dc_input_w`, `max_dc_voltage_v`, `battery_voltage_v`, `voltage_v`, `chemistry`, `phase`), and upload photos to `product-images`.
4. Open `/admin/compatibility-rules`: add any site-specific business rules (e.g., required ACDB/DCDB, minimum cable sq.mm, mutually exclusive products).

## 4. Vercel Firewall Recommendations

In addition to built-in per-instance rate limiting (`src/lib/rate-limit.ts`), add edge rules in **Vercel → Project → Firewall**:
- `POST /api/quotations`: 10 requests / 15 min per IP
- `POST /api/quotations/validate`: 60 requests / min per IP
- `GET /api/quotations/pdf`: 20 requests / 10 min per IP

## 5. Preview QA Checklist & Rollback

Deploy `feat/product-quotation-system` to a **Vercel Preview URL** first (do not merge to `main` until verified):
1. Existing regression check: `/`, `/about`, `/services`, `/projects`, `/contact`, enquiry submission, admin login.
2. `/products` & `/products/[slug]`: filters, search, gallery switcher, unavailable button disabled, add-to-cart.
3. `/quote`: guided flow, live server validation (`compatible` / `incompatible` / `needs_info`), price tampering test (browser payload edits ignored), atomic `MS-QTN-YYYY-NNNNNN`, PDF download with valid token, `401`/`403` with missing/wrong token, visual check of `₹` glyph and logo in PDF.
4. `/admin/products`, `/admin/product-categories`, `/admin/compatibility-rules`, `/admin/quotations`, `/admin/quotation-config`: editor (`admin`) vs `owner` RBAC checks, price-history logging, image upload/replace/primary/reorder/ref-guarded delete, controlled status transitions, CSV export.
5. Mobile (`360px–430px`), tablet (`768px–1024px`), desktop (`1280px–1920px`): header fit, table scrolling, `.whatsapp-fab` clearance.

**Rollback:** In Vercel → Deployments, promote the previous known-good deployment with **Instant Rollback**. Because `0003` and `0004` are strictly additive migrations, rolling back app code leaves all existing tables and `project-media` intact.
