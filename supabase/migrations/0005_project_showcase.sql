-- ==============================================================================
-- Meera Enterprises (Solar) — Feature 2: Project Showcase Extension
-- Extends existing `public.projects`, `public.media`, and `project-media` RLS
-- WITHOUT dropping tables, duplicating tables, or modifying prior migrations.
-- Numbered 0005 to avoid filename conflicts with Feature 1 (0003/0004).
-- Idempotent & safe even if 0002_security_hardening.sql has not run yet.
-- Contains ZERO fabricated projects, customers, capacities, or photos.
-- NEVER run against production without explicit owner approval.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Idempotent owner RBAC helper (safe whether or not 0002 is applied)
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
-- 1. Extend existing `public.projects` table (preserves all existing columns/data)
-- ------------------------------------------------------------------------------
alter table public.projects
  add column if not exists short_description text not null default ''
    check (char_length(short_description) <= 320),
  add column if not exists project_category text not null default 'residential'
    check (project_category in ('residential', 'commercial', 'industrial')),
  add column if not exists city text not null default ''
    check (char_length(city) <= 100),
  add column if not exists state text not null default 'Uttar Pradesh'
    check (char_length(state) <= 100),
  add column if not exists project_date date,
  add column if not exists technical_details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(technical_details) = 'object'),
  add column if not exists project_status text not null default 'draft'
    check (project_status in ('draft', 'completed', 'archived')),
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_by uuid references auth.users(id) on delete set null;

-- Keep any existing published rows consistent with the new lifecycle column
update public.projects
set project_status = 'completed'
where status = 'published'
  and project_status = 'draft';

-- Prevent publishing drafts or archived projects
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_projects_publish_requires_completed'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint chk_projects_publish_requires_completed
      check (status <> 'published' or project_status = 'completed');
  end if;
end $$;

create index if not exists idx_projects_showcase_category
  on public.projects (project_category, status, project_status, display_order asc, completion_date desc);

create index if not exists idx_projects_showcase_location
  on public.projects (lower(city), lower(state))
  where status = 'published' and project_status = 'completed';

create index if not exists idx_projects_showcase_capacity
  on public.projects (capacity_kw)
  where status = 'published' and project_status = 'completed';

create index if not exists idx_projects_showcase_featured
  on public.projects (is_featured desc, display_order asc, completion_date desc nulls last, created_at desc);

create index if not exists idx_projects_showcase_lifecycle
  on public.projects (project_status, status, created_at desc);

-- ------------------------------------------------------------------------------
-- 2. Extend existing `public.media` table (preserves all existing columns/data)
-- ------------------------------------------------------------------------------
alter table public.media
  add column if not exists original_filename text not null default ''
    check (char_length(original_filename) <= 255),
  add column if not exists caption text not null default ''
    check (char_length(caption) <= 300),
  add column if not exists image_category text not null default 'gallery'
    check (image_category in ('main', 'gallery', 'before', 'after', 'installation', 'equipment')),
  add column if not exists display_order integer not null default 0
    check (display_order >= 0 and display_order <= 1000),
  add column if not exists is_primary boolean not null default false,
  add column if not exists pair_key text
    check (pair_key is null or (char_length(trim(pair_key)) between 1 and 64));

create index if not exists idx_media_project_gallery_order
  on public.media (project_id, is_primary desc, display_order asc, created_at asc);

create index if not exists idx_media_project_category
  on public.media (project_id, image_category)
  where project_id is not null;

-- At most one primary image per project
create unique index if not exists uq_media_one_primary_per_project
  on public.media (project_id)
  where project_id is not null and is_primary = true;

-- ------------------------------------------------------------------------------
-- 3. Harden RLS policies so ONLY verified completed & published projects are public
-- ------------------------------------------------------------------------------
drop policy if exists "projects_public_select_published" on public.projects;
create policy "projects_public_select_published"
  on public.projects for select
  to anon, authenticated
  using (
    (status = 'published' and project_status = 'completed')
    or public.is_active_admin()
  );

drop policy if exists "media_public_select_published" on public.media;
create policy "media_public_select_published"
  on public.media for select
  to anon, authenticated
  using (
    public.is_active_admin()
    or (
      project_id is not null
      and exists (
        select 1 from public.projects p
        where p.id = project_id
          and p.status = 'published'
          and p.project_status = 'completed'
      )
    )
  );

drop policy if exists "projects_admin_delete" on public.projects;
create policy "projects_admin_delete"
  on public.projects for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "media_admin_delete" on public.media;
create policy "media_admin_delete"
  on public.media for delete
  to authenticated
  using (public.is_admin_owner());

-- Storage listing policy on existing `project-media` bucket (reused; no duplicate bucket)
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
          and p.project_status = 'completed'
      )
    )
  );
