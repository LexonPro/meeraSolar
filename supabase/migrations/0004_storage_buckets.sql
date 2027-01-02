-- ==============================================================================
-- Meera Enterprises (Solar) — Dedicated Storage Buckets (Product Images & PDFs)
-- Does NOT modify the existing `project-media` bucket or its policies.
-- Apply after 0003_quotations_catalog.sql.
-- NEVER run against production without explicit owner approval.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Dedicated public bucket for product catalogue photographs (`product-images`)
--    Subfolders: panels/, inverters/, batteries/, wires/, acdb/, dcdb/,
--                pipes/, mounting-structures/, accessories/
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_product_images_public_select" on storage.objects;
create policy "storage_product_images_public_select"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'product-images'
    and (
      public.is_active_admin()
      or exists (
        select 1
        from public.product_images pi
        join public.products p on p.id = pi.product_id
        where pi.storage_path = name
          and p.is_active = true
      )
    )
  );

drop policy if exists "storage_product_images_admin_insert" on storage.objects;
create policy "storage_product_images_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_active_admin());

drop policy if exists "storage_product_images_admin_update" on storage.objects;
create policy "storage_product_images_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_active_admin())
  with check (bucket_id = 'product-images' and public.is_active_admin());

drop policy if exists "storage_product_images_admin_delete" on storage.objects;
create policy "storage_product_images_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_active_admin());

-- ------------------------------------------------------------------------------
-- 2. Dedicated PRIVATE bucket for archived quotation PDFs (`quotation-pdfs`)
--    NEVER store customer quotation PDFs in `product-images` or `project-media`.
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'quotation-pdfs',
  'quotation-pdfs',
  false,
  10485760,
  array['application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_quotation_pdfs_admin_select" on storage.objects;
create policy "storage_quotation_pdfs_admin_select"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'quotation-pdfs' and public.is_active_admin());

drop policy if exists "storage_quotation_pdfs_admin_insert" on storage.objects;
create policy "storage_quotation_pdfs_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'quotation-pdfs' and public.is_active_admin());

drop policy if exists "storage_quotation_pdfs_owner_delete" on storage.objects;
create policy "storage_quotation_pdfs_owner_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'quotation-pdfs' and public.is_admin_owner());
