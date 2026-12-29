-- ==============================================================================
-- Meera Enterprises (Solar) — Initial PostgreSQL Schema & Row Level Security
-- Safe to run on a fresh Supabase project via SQL Editor or `supabase db push`.
-- ==============================================================================

create extension if not exists "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. Shared updated_at trigger function
-- ------------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 2. Admin allowlist table (no public signup; roles managed via SQL/service role)
-- ------------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email = lower(email) and position('@' in email) > 1),
  full_name text not null check (char_length(trim(full_name)) >= 2 and char_length(full_name) <= 120),
  role text not null default 'admin' check (role in ('owner', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_admin_users_updated_at on public.admin_users;
create trigger trg_admin_users_updated_at
  before update on public.admin_users
  for each row execute function public.handle_updated_at();

-- SECURITY DEFINER helper evaluated safely inside RLS policies
create or replace function public.is_active_admin()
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
  );
$$;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated, anon;

-- ------------------------------------------------------------------------------
-- 3. Customer enquiries (private; admin-only reads/writes; insert via server API)
-- ------------------------------------------------------------------------------
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  email text check (email is null or (char_length(email) <= 160 and position('@' in email) > 1)),
  service_requested text not null check (char_length(trim(service_requested)) between 2 and 140),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  source_page text not null default '/' check (char_length(source_page) <= 120),
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_enquiries_status_created_at
  on public.enquiries (status, created_at desc);

create index if not exists idx_enquiries_created_at
  on public.enquiries (created_at desc);

create index if not exists idx_enquiries_phone_created_at
  on public.enquiries (phone, created_at desc);

drop trigger if exists trg_enquiries_updated_at on public.enquiries;
create trigger trg_enquiries_updated_at
  before update on public.enquiries
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Services CMS table
-- ------------------------------------------------------------------------------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) between 2 and 120),
  category text not null default 'installation'
    check (category in ('installation', 'system', 'subsidy', 'maintenance')),
  summary text not null check (char_length(trim(summary)) between 10 and 300),
  description text not null check (char_length(trim(description)) between 10 and 3000),
  suitable_for text not null check (char_length(trim(suitable_for)) between 5 and 600),
  key_considerations text[] not null default '{}'::text[],
  icon_name text not null default 'sun' check (char_length(icon_name) <= 40),
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  is_featured boolean not null default false,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_services_published_order
  on public.services (is_published, display_order asc);

drop trigger if exists trg_services_updated_at on public.services;
create trigger trg_services_updated_at
  before update on public.services
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 5. Projects gallery table (only real verified installations should be published)
-- ------------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) between 3 and 140),
  location text not null check (char_length(trim(location)) between 2 and 140),
  system_type text not null
    check (system_type in ('on-grid', 'hybrid', 'off-grid', 'commercial', 'maintenance')),
  capacity_kw numeric(8, 2) check (capacity_kw is null or (capacity_kw > 0 and capacity_kw <= 100000)),
  completion_date date,
  description text not null default '' check (char_length(description) <= 3000),
  status text not null default 'draft' check (status in ('draft', 'published')),
  is_featured boolean not null default false,
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_status_order
  on public.projects (status, display_order asc, created_at desc);

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 6. Uploaded media metadata table
-- ------------------------------------------------------------------------------
create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  storage_path text not null unique check (char_length(storage_path) between 3 and 300),
  public_url text not null check (public_url ~ '^https?://'),
  alt_text text not null check (char_length(trim(alt_text)) between 2 and 240),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 5242880),
  width integer check (width is null or (width > 0 and width <= 10000)),
  height integer check (height is null or (height > 0 and height <= 10000)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_media_project_id on public.media (project_id);
create index if not exists idx_media_created_at on public.media (created_at desc);

-- ------------------------------------------------------------------------------
-- 7. FAQs CMS table
-- ------------------------------------------------------------------------------
create table if not exists public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(trim(question)) between 5 and 260),
  answer text not null check (char_length(trim(answer)) between 10 and 2000),
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_faqs_published_order
  on public.faqs (is_published, display_order asc);

drop trigger if exists trg_faqs_updated_at on public.faqs;
create trigger trg_faqs_updated_at
  before update on public.faqs
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 8. Site settings (JSONB key-value restricted to allowlisted public keys)
-- ------------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key check (key in ('business', 'homepage', 'about', 'social', 'seo')),
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_site_settings_updated_at on public.site_settings;
create trigger trg_site_settings_updated_at
  before update on public.site_settings
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 9. Enable Row Level Security on ALL tables
-- ------------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.enquiries enable row level security;
alter table public.services enable row level security;
alter table public.projects enable row level security;
alter table public.media enable row level security;
alter table public.faqs enable row level security;
alter table public.site_settings enable row level security;

-- admin_users: active admins can read roster; zero public access; modifications via service role/SQL only
drop policy if exists "admin_users_select_active_admin" on public.admin_users;
create policy "admin_users_select_active_admin"
  on public.admin_users for select
  to authenticated
  using (public.is_active_admin());

-- enquiries: strictly active-admin only (no anon SELECT, INSERT, UPDATE, DELETE)
drop policy if exists "enquiries_admin_select" on public.enquiries;
create policy "enquiries_admin_select"
  on public.enquiries for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "enquiries_admin_insert" on public.enquiries;
create policy "enquiries_admin_insert"
  on public.enquiries for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "enquiries_admin_update" on public.enquiries;
create policy "enquiries_admin_update"
  on public.enquiries for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "enquiries_admin_delete" on public.enquiries;
create policy "enquiries_admin_delete"
  on public.enquiries for delete
  to authenticated
  using (public.is_active_admin());

-- services: public reads published; active admins manage all
drop policy if exists "services_public_select_published" on public.services;
create policy "services_public_select_published"
  on public.services for select
  to anon, authenticated
  using (is_published = true or public.is_active_admin());

drop policy if exists "services_admin_insert" on public.services;
create policy "services_admin_insert"
  on public.services for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "services_admin_update" on public.services;
create policy "services_admin_update"
  on public.services for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "services_admin_delete" on public.services;
create policy "services_admin_delete"
  on public.services for delete
  to authenticated
  using (public.is_active_admin());

-- projects: public reads published only; active admins manage all
drop policy if exists "projects_public_select_published" on public.projects;
create policy "projects_public_select_published"
  on public.projects for select
  to anon, authenticated
  using (status = 'published' or public.is_active_admin());

drop policy if exists "projects_admin_insert" on public.projects;
create policy "projects_admin_insert"
  on public.projects for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "projects_admin_update" on public.projects;
create policy "projects_admin_update"
  on public.projects for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "projects_admin_delete" on public.projects;
create policy "projects_admin_delete"
  on public.projects for delete
  to authenticated
  using (public.is_active_admin());

-- media: public reads media attached to published projects; active admins manage all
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
        where p.id = project_id and p.status = 'published'
      )
    )
  );

drop policy if exists "media_admin_insert" on public.media;
create policy "media_admin_insert"
  on public.media for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "media_admin_update" on public.media;
create policy "media_admin_update"
  on public.media for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "media_admin_delete" on public.media;
create policy "media_admin_delete"
  on public.media for delete
  to authenticated
  using (public.is_active_admin());

-- faqs: public reads published; active admins manage all
drop policy if exists "faqs_public_select_published" on public.faqs;
create policy "faqs_public_select_published"
  on public.faqs for select
  to anon, authenticated
  using (is_published = true or public.is_active_admin());

drop policy if exists "faqs_admin_insert" on public.faqs;
create policy "faqs_admin_insert"
  on public.faqs for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "faqs_admin_update" on public.faqs;
create policy "faqs_admin_update"
  on public.faqs for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "faqs_admin_delete" on public.faqs;
create policy "faqs_admin_delete"
  on public.faqs for delete
  to authenticated
  using (public.is_active_admin());

-- site_settings: public reads allowlisted public keys; active admins update/insert
drop policy if exists "site_settings_public_select" on public.site_settings;
create policy "site_settings_public_select"
  on public.site_settings for select
  to anon, authenticated
  using (key in ('business', 'homepage', 'about', 'social', 'seo'));

drop policy if exists "site_settings_admin_insert" on public.site_settings;
create policy "site_settings_admin_insert"
  on public.site_settings for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "site_settings_admin_update" on public.site_settings;
create policy "site_settings_admin_update"
  on public.site_settings for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- ------------------------------------------------------------------------------
-- 10. Supabase Storage Bucket & Policies (project-media)
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-media',
  'project-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_project_media_public_read" on storage.objects;
create policy "storage_project_media_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'project-media');

drop policy if exists "storage_project_media_admin_insert" on storage.objects;
create policy "storage_project_media_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'project-media' and public.is_active_admin());

drop policy if exists "storage_project_media_admin_update" on storage.objects;
create policy "storage_project_media_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'project-media' and public.is_active_admin())
  with check (bucket_id = 'project-media' and public.is_active_admin());

drop policy if exists "storage_project_media_admin_delete" on storage.objects;
create policy "storage_project_media_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'project-media' and public.is_active_admin());
