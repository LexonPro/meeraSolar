-- ==============================================================================
-- Meera Enterprises (Solar) — Security Hardening Migration (RBAC & Storage RLS)
-- Apply via Supabase SQL Editor or `supabase db push` after 0001_initial_schema.sql.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Least-privilege execute grant on public.is_active_admin()
-- ------------------------------------------------------------------------------
revoke execute on function public.is_active_admin() from anon;
revoke execute on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;

-- ------------------------------------------------------------------------------
-- 2. Owner-only RBAC helper (separates 'owner' from 'admin' editor accounts)
-- ------------------------------------------------------------------------------
create or replace function public.is_admin_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users a
    where a.user_id = auth.uid()
      and a.is_active = true
      and a.role = 'owner'
  );
$$;

revoke all on function public.is_admin_owner() from public;
revoke execute on function public.is_admin_owner() from anon;
grant execute on function public.is_admin_owner() to authenticated;

-- ------------------------------------------------------------------------------
-- 3. Restrict permanent deletes & global site settings mutations to 'owner' role
--    ('admin' editors can still view/update/archive enquiries & edit/publish CMS content)
-- ------------------------------------------------------------------------------
drop policy if exists "enquiries_admin_delete" on public.enquiries;
create policy "enquiries_admin_delete"
  on public.enquiries for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "services_admin_delete" on public.services;
create policy "services_admin_delete"
  on public.services for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "projects_admin_delete" on public.projects;
create policy "projects_admin_delete"
  on public.projects for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "faqs_admin_delete" on public.faqs;
create policy "faqs_admin_delete"
  on public.faqs for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "media_admin_delete" on public.media;
create policy "media_admin_delete"
  on public.media for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "site_settings_admin_insert" on public.site_settings;
create policy "site_settings_admin_insert"
  on public.site_settings for insert
  to authenticated
  with check (public.is_admin_owner());

drop policy if exists "site_settings_admin_update" on public.site_settings;
create policy "site_settings_admin_update"
  on public.site_settings for update
  to authenticated
  using (public.is_admin_owner())
  with check (public.is_admin_owner());

-- ------------------------------------------------------------------------------
-- 4. Restrict Storage SELECT listing policy to published project media only
--    (prevents anonymous listing of draft/unlinked project image paths via Storage API;
--     direct delete restricted to 'owner' role).
--    Note: Supabase serves `public=true` bucket URLs without evaluating SELECT RLS on direct
--    unguessable UUID object fetches. For strict confidentiality of draft images even by URL,
--    switch the bucket to `public=false` and serve signed URLs.
-- ------------------------------------------------------------------------------
drop policy if exists "storage_project_media_public_read" on storage.objects;
create policy "storage_project_media_public_read"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'project-media'
    and (
      public.is_active_admin()
      or exists (
        select 1
        from public.media m
        join public.projects p on p.id = m.project_id
        where m.storage_path = name
          and p.status = 'published'
      )
    )
  );

drop policy if exists "storage_project_media_admin_delete" on storage.objects;
create policy "storage_project_media_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'project-media' and public.is_admin_owner());
