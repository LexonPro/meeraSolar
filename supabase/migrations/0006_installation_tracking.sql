-- ==============================================================================
-- Meera Enterprises (Solar) — Feature 3: Installation Tracking System
-- Reuses existing `public.projects`, `public.enquiries`, `public.quotations`,
-- and `public.media` tables (zero duplicate projects or media tables).
-- Adds private `installation-media` Storage bucket (`public = false`) for
-- customer progress photographs served strictly via short-lived signed URLs.
-- Idempotent & safe even if 0002_security_hardening.sql has not run yet.
-- Contains ZERO fabricated projects, customers, or tracking records.
-- NEVER run against production without explicit owner approval.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Ensure owner helper exists (idempotent with 0002/0005)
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
-- 1. Installation tracking header (1:1 linked to existing `public.projects`)
-- ------------------------------------------------------------------------------
create table if not exists public.installation_tracking (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  enquiry_id uuid references public.enquiries(id) on delete set null,
  quotation_id uuid references public.quotations(id) on delete set null,
  tracking_id text not null unique
    check (tracking_id ~ '^MS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  customer_name text not null
    check (char_length(trim(customer_name)) between 2 and 120),
  customer_phone text not null
    check (customer_phone ~ '^\+?[0-9]{10,15}$'),
  customer_email text
    check (
      customer_email is null
      or (
        customer_email = lower(customer_email)
        and char_length(customer_email) <= 160
        and position('@' in customer_email) > 1
      )
    ),
  current_stage text not null default 'enquiry_received'
    check (
      current_stage in (
        'enquiry_received',
        'site_inspection',
        'quotation_approval',
        'material_procurement',
        'installation',
        'testing_and_commissioning',
        'project_completed'
      )
    ),
  overall_status text not null default 'in_progress'
    check (overall_status in ('pending', 'in_progress', 'completed', 'on_hold')),
  expected_completion_date date,
  customer_summary text not null default ''
    check (char_length(customer_summary) <= 1500),
  internal_notes text not null default ''
    check (char_length(internal_notes) <= 4000),
  last_updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent converting the same enquiry into multiple installation tracking records
create unique index if not exists uq_installation_tracking_enquiry_id
  on public.installation_tracking (enquiry_id)
  where enquiry_id is not null;

create index if not exists idx_installation_tracking_stage_status
  on public.installation_tracking (current_stage, overall_status, updated_at desc);

create index if not exists idx_installation_tracking_expected_date
  on public.installation_tracking (expected_completion_date)
  where overall_status <> 'completed' and expected_completion_date is not null;

create index if not exists idx_installation_tracking_customer_phone
  on public.installation_tracking (customer_phone);

create index if not exists idx_installation_tracking_customer_email
  on public.installation_tracking (lower(customer_email))
  where customer_email is not null;

drop trigger if exists trg_installation_tracking_updated_at on public.installation_tracking;
create trigger trg_installation_tracking_updated_at
  before update on public.installation_tracking
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 2. Seven ordered milestones per installation
-- ------------------------------------------------------------------------------
create table if not exists public.installation_milestones (
  id uuid primary key default gen_random_uuid(),
  tracking_record_id uuid not null references public.installation_tracking(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  stage text not null
    check (
      stage in (
        'enquiry_received',
        'site_inspection',
        'quotation_approval',
        'material_procurement',
        'installation',
        'testing_and_commissioning',
        'project_completed'
      )
    ),
  stage_order smallint not null check (stage_order between 1 and 7),
  title text not null check (char_length(trim(title)) between 2 and 120),
  customer_description text not null default '' check (char_length(customer_description) <= 1000),
  internal_notes text not null default '' check (char_length(internal_notes) <= 2000),
  completion_status text not null default 'pending'
    check (completion_status in ('pending', 'in_progress', 'completed', 'on_hold')),
  completed_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, stage),
  unique (project_id, stage_order)
);

create index if not exists idx_installation_milestones_tracking_order
  on public.installation_milestones (tracking_record_id, stage_order asc);

create index if not exists idx_installation_milestones_stage_status
  on public.installation_milestones (stage, completion_status);

drop trigger if exists trg_installation_milestones_updated_at on public.installation_milestones;
create trigger trg_installation_milestones_updated_at
  before update on public.installation_milestones
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Extend existing `public.media` to link milestone progress photos privately
-- ------------------------------------------------------------------------------
alter table public.media
  add column if not exists milestone_id uuid references public.installation_milestones(id) on delete set null,
  add column if not exists is_customer_visible boolean not null default false,
  add column if not exists is_private boolean not null default false;

-- Allow non-public URI marker (`private://installation-media/...`) for private progress media
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'media_public_url_check'
      and conrelid = 'public.media'::regclass
  ) then
    alter table public.media drop constraint media_public_url_check;
  end if;
  alter table public.media
    add constraint media_public_url_check
    check (public_url ~ '^(https?://|private://)');
end $$;

create index if not exists idx_media_milestone_id
  on public.media (milestone_id, created_at desc)
  where milestone_id is not null;

create index if not exists idx_media_private_customer_visible
  on public.media (project_id, is_private, is_customer_visible)
  where project_id is not null;

-- Harden public SELECT policies so private installation photos can NEVER leak publicly
drop policy if exists "media_public_select_published" on public.media;
create policy "media_public_select_published"
  on public.media for select
  to anon, authenticated
  using (
    public.is_active_admin()
    or (
      is_private = false
      and project_id is not null
      and exists (
        select 1 from public.projects p
        where p.id = project_id
          and p.status = 'published'
          and p.project_status = 'completed'
      )
    )
  );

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
          and m.is_private = false
          and p.status = 'published'
          and p.project_status = 'completed'
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 4. Installation audit trail (admin-only reads; append-only via server/admin)
-- ------------------------------------------------------------------------------
create table if not exists public.installation_audit_logs (
  id uuid primary key default gen_random_uuid(),
  tracking_record_id uuid not null references public.installation_tracking(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  action text not null
    check (
      action in (
        'created_from_enquiry',
        'stage_transition',
        'stage_correction',
        'status_updated',
        'estimate_updated',
        'notes_updated',
        'photo_uploaded',
        'photo_updated',
        'photo_deleted',
        'notification_dispatched'
      )
    ),
  stage text,
  previous_value jsonb not null default '{}'::jsonb,
  new_value jsonb not null default '{}'::jsonb,
  reason text not null default '' check (char_length(reason) <= 500),
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_installation_audit_tracking_created
  on public.installation_audit_logs (tracking_record_id, created_at desc);

-- ------------------------------------------------------------------------------
-- 5. Hashed OTP verification challenges (server-only; zero plaintext OTPs!)
-- ------------------------------------------------------------------------------
create table if not exists public.installation_verification_challenges (
  id uuid primary key default gen_random_uuid(),
  tracking_record_id uuid not null references public.installation_tracking(id) on delete cascade,
  contact_type text not null check (contact_type in ('email', 'phone')),
  contact_hash text not null check (contact_hash ~ '^[a-f0-9]{64}$'),
  otp_salt text not null check (char_length(otp_salt) between 16 and 128),
  otp_hash text not null check (otp_hash ~ '^[a-f0-9]{64}$'),
  attempts smallint not null default 0 check (attempts >= 0 and attempts <= 10),
  max_attempts smallint not null default 5 check (max_attempts between 1 and 10),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_installation_challenges_lookup
  on public.installation_verification_challenges (tracking_record_id, contact_hash, created_at desc)
  where consumed_at is null;

-- ------------------------------------------------------------------------------
-- 6. Short-lived revocable customer tracking sessions (server-only!)
-- ------------------------------------------------------------------------------
create table if not exists public.installation_tracking_sessions (
  id uuid primary key default gen_random_uuid(),
  tracking_record_id uuid not null references public.installation_tracking(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_installation_sessions_tracking
  on public.installation_tracking_sessions (tracking_record_id, expires_at desc)
  where revoked_at is null;

-- ------------------------------------------------------------------------------
-- 7. Deduplicated installation notifications log
-- ------------------------------------------------------------------------------
create table if not exists public.installation_notifications (
  id uuid primary key default gen_random_uuid(),
  tracking_record_id uuid not null references public.installation_tracking(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  notification_type text not null
    check (
      notification_type in (
        'project_created',
        'site_inspection_completed',
        'quotation_approved',
        'material_procurement_started',
        'material_procurement_completed',
        'installation_started',
        'installation_completed',
        'testing_commissioning_completed',
        'project_completed',
        'completion_date_changed',
        'installation_delayed',
        'verification_code'
      )
    ),
  channel text not null check (channel in ('email', 'whatsapp')),
  recipient text not null check (char_length(recipient) between 3 and 160),
  subject text not null default '' check (char_length(subject) <= 200),
  message text not null check (char_length(message) <= 2000),
  dedupe_key text not null unique check (char_length(dedupe_key) between 4 and 200),
  delivery_status text not null default 'pending'
    check (
      delivery_status in (
        'pending',
        'sent',
        'failed',
        'queued_awaiting_provider',
        'skipped_no_recipient'
      )
    ),
  provider text not null default 'none' check (char_length(provider) <= 60),
  attempt_count smallint not null default 0 check (attempt_count >= 0 and attempt_count <= 20),
  last_error text not null default '' check (char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_installation_notifications_tracking
  on public.installation_notifications (tracking_record_id, created_at desc);

create index if not exists idx_installation_notifications_status
  on public.installation_notifications (delivery_status, created_at desc);

drop trigger if exists trg_installation_notifications_updated_at on public.installation_notifications;
create trigger trg_installation_notifications_updated_at
  before update on public.installation_notifications
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 8. Row Level Security (strict zero-anon access across ALL tracking tables!)
-- ------------------------------------------------------------------------------
alter table public.installation_tracking enable row level security;
alter table public.installation_milestones enable row level security;
alter table public.installation_audit_logs enable row level security;
alter table public.installation_verification_challenges enable row level security;
alter table public.installation_tracking_sessions enable row level security;
alter table public.installation_notifications enable row level security;

-- installation_tracking: active admins read/insert/update; owners delete
drop policy if exists "installation_tracking_admin_select" on public.installation_tracking;
create policy "installation_tracking_admin_select"
  on public.installation_tracking for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "installation_tracking_admin_insert" on public.installation_tracking;
create policy "installation_tracking_admin_insert"
  on public.installation_tracking for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "installation_tracking_admin_update" on public.installation_tracking;
create policy "installation_tracking_admin_update"
  on public.installation_tracking for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "installation_tracking_owner_delete" on public.installation_tracking;
create policy "installation_tracking_owner_delete"
  on public.installation_tracking for delete
  to authenticated
  using (public.is_admin_owner());

-- installation_milestones: active admins read/insert/update; owners delete
drop policy if exists "installation_milestones_admin_select" on public.installation_milestones;
create policy "installation_milestones_admin_select"
  on public.installation_milestones for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "installation_milestones_admin_insert" on public.installation_milestones;
create policy "installation_milestones_admin_insert"
  on public.installation_milestones for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "installation_milestones_admin_update" on public.installation_milestones;
create policy "installation_milestones_admin_update"
  on public.installation_milestones for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "installation_milestones_owner_delete" on public.installation_milestones;
create policy "installation_milestones_owner_delete"
  on public.installation_milestones for delete
  to authenticated
  using (public.is_admin_owner());

-- installation_audit_logs: active admins read & append; NO update/delete policies (immutable)
drop policy if exists "installation_audit_logs_admin_select" on public.installation_audit_logs;
create policy "installation_audit_logs_admin_select"
  on public.installation_audit_logs for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "installation_audit_logs_admin_insert" on public.installation_audit_logs;
create policy "installation_audit_logs_admin_insert"
  on public.installation_audit_logs for insert
  to authenticated
  with check (public.is_active_admin());

-- installation_verification_challenges & sessions: ZERO client/admin policies (service_role only)
-- (RLS enabled with zero policies denies all anon/authenticated direct table reads/writes.)

-- installation_notifications: active admins read/insert/update; NO delete except service_role
drop policy if exists "installation_notifications_admin_select" on public.installation_notifications;
create policy "installation_notifications_admin_select"
  on public.installation_notifications for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "installation_notifications_admin_insert" on public.installation_notifications;
create policy "installation_notifications_admin_insert"
  on public.installation_notifications for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "installation_notifications_admin_update" on public.installation_notifications;
create policy "installation_notifications_admin_update"
  on public.installation_notifications for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- ------------------------------------------------------------------------------
-- 9. Atomic enquiry-to-installation conversion RPC (service_role ONLY)
-- ------------------------------------------------------------------------------
create or replace function public.create_installation_from_enquiry(
  p_enquiry_id uuid,
  p_tracking_id text,
  p_project_title text,
  p_project_slug text,
  p_location text,
  p_project_category text,
  p_system_type text,
  p_capacity_kw numeric,
  p_expected_completion_date date,
  p_actor_user_id uuid,
  p_quotation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enq public.enquiries%rowtype;
  v_existing uuid;
  v_project_id uuid;
  v_tracking_row_id uuid;
begin
  select * into v_enq
  from public.enquiries
  where id = p_enquiry_id
  for update;

  if not found then
    raise exception 'ENQUIRY_NOT_FOUND';
  end if;

  select id into v_existing
  from public.installation_tracking
  where enquiry_id = p_enquiry_id;

  if v_existing is not null then
    raise exception 'ENQUIRY_ALREADY_CONVERTED';
  end if;

  -- Reuse `public.projects` kept strictly draft/private until verified completed
  insert into public.projects (
    slug,
    title,
    location,
    system_type,
    project_category,
    capacity_kw,
    description,
    status,
    project_status,
    is_featured,
    display_order,
    created_by,
    updated_by
  )
  values (
    p_project_slug,
    p_project_title,
    p_location,
    p_system_type,
    p_project_category,
    p_capacity_kw,
    coalesce(v_enq.message, ''),
    'draft',
    'draft',
    false,
    0,
    p_actor_user_id,
    p_actor_user_id
  )
  returning id into v_project_id;

  insert into public.installation_tracking (
    project_id,
    enquiry_id,
    quotation_id,
    tracking_id,
    customer_name,
    customer_phone,
    customer_email,
    current_stage,
    overall_status,
    expected_completion_date,
    customer_summary,
    last_updated_by
  )
  values (
    v_project_id,
    p_enquiry_id,
    p_quotation_id,
    p_tracking_id,
    v_enq.name,
    v_enq.phone,
    lower(nullif(trim(coalesce(v_enq.email, '')), '')),
    'enquiry_received',
    'in_progress',
    p_expected_completion_date,
    'Your solar enquiry has been registered and assigned for site inspection.',
    p_actor_user_id
  )
  returning id into v_tracking_row_id;

  insert into public.installation_milestones (
    tracking_record_id,
    project_id,
    stage,
    stage_order,
    title,
    customer_description,
    completion_status,
    completed_at,
    updated_by
  )
  values
    (v_tracking_row_id, v_project_id, 'enquiry_received', 1, 'Enquiry received', 'Enquiry logged by Meera Enterprises (Solar).', 'completed', now(), p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'site_inspection', 2, 'Site inspection', '', 'pending', null, p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'quotation_approval', 3, 'Quotation approval', '', 'pending', null, p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'material_procurement', 4, 'Material procurement', '', 'pending', null, p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'installation', 5, 'Installation', '', 'pending', null, p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'testing_and_commissioning', 6, 'Testing and commissioning', '', 'pending', null, p_actor_user_id),
    (v_tracking_row_id, v_project_id, 'project_completed', 7, 'Project completed', '', 'pending', null, p_actor_user_id);

  insert into public.installation_audit_logs (
    tracking_record_id,
    project_id,
    action,
    stage,
    previous_value,
    new_value,
    reason,
    actor_user_id
  )
  values (
    v_tracking_row_id,
    v_project_id,
    'created_from_enquiry',
    'enquiry_received',
    jsonb_build_object('enquiry_id', p_enquiry_id, 'enquiry_status', v_enq.status),
    jsonb_build_object('tracking_id', p_tracking_id, 'project_id', v_project_id, 'current_stage', 'enquiry_received'),
    'Converted customer enquiry into installation tracking project.',
    p_actor_user_id
  );

  if v_enq.status = 'new' then
    update public.enquiries
    set status = 'replied'
    where id = p_enquiry_id;
  end if;

  return jsonb_build_object(
    'id', v_tracking_row_id,
    'project_id', v_project_id,
    'tracking_id', p_tracking_id
  );
end;
$$;

revoke all on function public.create_installation_from_enquiry(uuid, text, text, text, text, text, text, numeric, date, uuid, uuid) from public;
revoke execute on function public.create_installation_from_enquiry(uuid, text, text, text, text, text, text, numeric, date, uuid, uuid) from anon, authenticated;
grant execute on function public.create_installation_from_enquiry(uuid, text, text, text, text, text, text, numeric, date, uuid, uuid) to service_role;

-- ------------------------------------------------------------------------------
-- 10. Dedicated PRIVATE storage bucket for installation progress photographs
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'installation-media',
  'installation-media',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_installation_media_admin_select" on storage.objects;
create policy "storage_installation_media_admin_select"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'installation-media' and public.is_active_admin());

drop policy if exists "storage_installation_media_admin_insert" on storage.objects;
create policy "storage_installation_media_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'installation-media' and public.is_active_admin());

drop policy if exists "storage_installation_media_admin_update" on storage.objects;
create policy "storage_installation_media_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'installation-media' and public.is_active_admin())
  with check (bucket_id = 'installation-media' and public.is_active_admin());

drop policy if exists "storage_installation_media_owner_delete" on storage.objects;
create policy "storage_installation_media_owner_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'installation-media' and public.is_admin_owner());
