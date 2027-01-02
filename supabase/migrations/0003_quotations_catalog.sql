-- ==============================================================================
-- Meera Enterprises (Solar) — Feature 1: Product Catalogue & Quotation Schema
-- Sequential migration after 0001_initial_schema.sql and 0002_security_hardening.sql.
-- Safe & idempotent: does not depend on 0002 having been applied first.
-- NEVER run against production without explicit owner approval.
-- ==============================================================================

create extension if not exists "pgcrypto";

-- ------------------------------------------------------------------------------
-- 0. Idempotent authorization helper (safe even if 0002 is not yet applied)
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
-- 1. Product categories (dynamic, database-driven)
-- ------------------------------------------------------------------------------
create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  storage_folder text not null unique check (storage_folder ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 1000),
  image_path text check (image_path is null or char_length(image_path) between 3 and 300),
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_categories_active_order
  on public.product_categories (is_active, display_order asc, name asc);

drop trigger if exists trg_product_categories_updated_at on public.product_categories;
create trigger trg_product_categories_updated_at
  before update on public.product_categories
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 2. Products (selling price only; availability only — NO stock, NO cost/margin)
-- ------------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.product_categories(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 180),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  sku text not null unique check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{1,63}$'),
  brand text not null default '' check (char_length(brand) <= 100),
  model_number text not null default '' check (char_length(model_number) <= 100),
  short_description text not null default '' check (char_length(short_description) <= 320),
  description text not null default '' check (char_length(description) <= 4000),
  specifications jsonb not null default '{}'::jsonb check (jsonb_typeof(specifications) = 'object'),
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  unit text not null default 'piece' check (char_length(trim(unit)) between 1 and 32),
  allows_decimal_qty boolean not null default false,
  min_quantity numeric(12, 3) not null default 1 check (min_quantity > 0),
  max_quantity numeric(12, 3) check (max_quantity is null or max_quantity >= min_quantity),
  availability_status text not null default 'available'
    check (availability_status in ('available', 'unavailable')),
  is_active boolean not null default true,
  warranty_information text not null default '' check (char_length(warranty_information) <= 1000),
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_active
  on public.products (category_id, is_active, availability_status, display_order asc);

create index if not exists idx_products_brand
  on public.products (lower(brand));

create index if not exists idx_products_selling_price
  on public.products (selling_price asc);

create index if not exists idx_products_active_created_at
  on public.products (is_active, created_at desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Product images metadata (actual files stored in Supabase Storage `product-images`)
-- ------------------------------------------------------------------------------
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) between 3 and 300),
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  file_size integer not null check (file_size > 0 and file_size <= 5242880),
  width integer check (width is null or (width > 0 and width <= 10000)),
  height integer check (height is null or (height > 0 and height <= 10000)),
  is_primary boolean not null default false,
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 1000),
  alt_text text not null default '' check (char_length(alt_text) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_images_product_order
  on public.product_images (product_id, is_primary desc, display_order asc, created_at asc);

-- At most one primary image per product
create unique index if not exists uq_product_images_one_primary
  on public.product_images (product_id)
  where is_primary = true;

drop trigger if exists trg_product_images_updated_at on public.product_images;
create trigger trg_product_images_updated_at
  before update on public.product_images
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Product selling-price audit history (immutable, append-only)
-- ------------------------------------------------------------------------------
create table if not exists public.product_price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  old_price numeric(12, 2) not null check (old_price >= 0),
  new_price numeric(12, 2) not null check (new_price >= 0),
  changed_by uuid references auth.users(id) on delete set null,
  change_reason text not null default '' check (char_length(change_reason) <= 500),
  changed_at timestamptz not null default now()
);

create index if not exists idx_product_price_history_product_at
  on public.product_price_history (product_id, changed_at desc);

-- Automatic audit trigger guarantees every real selling_price change is recorded
create or replace function public.log_product_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_actor uuid;
begin
  if new.selling_price is distinct from old.selling_price then
    v_reason := coalesce(nullif(trim(current_setting('app.price_change_reason', true)), ''), 'Price updated');
    v_actor := coalesce(auth.uid(), new.updated_by);
    insert into public.product_price_history (
      product_id, old_price, new_price, changed_by, change_reason
    ) values (
      new.id, old.selling_price, new.selling_price, v_actor, left(v_reason, 500)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.log_product_price_change() from public;

drop trigger if exists trg_products_price_audit on public.products;
create trigger trg_products_price_audit
  after update of selling_price on public.products
  for each row execute function public.log_product_price_change();

-- Atomic RPC for selling-price updates with explicit reason
create or replace function public.update_product_selling_price(
  p_product_id uuid,
  p_new_price numeric,
  p_reason text default '',
  p_actor_id uuid default null
)
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated public.products;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.is_active_admin() then
    raise exception 'Insufficient permissions to update selling price.' using errcode = '42501';
  end if;

  if p_new_price is null or p_new_price < 0 then
    raise exception 'Selling price must be zero or positive.' using errcode = '22023';
  end if;

  perform set_config('app.price_change_reason', left(coalesce(trim(p_reason), ''), 500), true);

  update public.products
  set selling_price = round(p_new_price, 2),
      updated_by = coalesce(auth.uid(), p_actor_id, updated_by)
  where id = p_product_id
  returning * into v_updated;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.update_product_selling_price(uuid, numeric, text, uuid) from public;
revoke execute on function public.update_product_selling_price(uuid, numeric, text, uuid) from anon;
grant execute on function public.update_product_selling_price(uuid, numeric, text, uuid) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Product compatibility rules (typed, extensible backend engine rules)
-- ------------------------------------------------------------------------------
create table if not exists public.product_compatibility_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 1000),
  rule_type text not null check (
    rule_type in (
      'panel_inverter_voltage',
      'panel_inverter_power',
      'battery_inverter_voltage',
      'battery_inverter_chemistry',
      'system_phase',
      'string_panel_count',
      'required_category',
      'acdb_dcdb_rating',
      'cable_rating',
      'mutually_exclusive_products'
    )
  ),
  rule_config jsonb not null default '{}'::jsonb check (jsonb_typeof(rule_config) = 'object'),
  severity text not null default 'error' check (severity in ('error', 'warning')),
  is_active boolean not null default true,
  display_order integer not null default 0 check (display_order >= 0 and display_order <= 10000),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_compat_rules_active_order
  on public.product_compatibility_rules (is_active, display_order asc);

drop trigger if exists trg_compat_rules_updated_at on public.product_compatibility_rules;
create trigger trg_compat_rules_updated_at
  before update on public.product_compatibility_rules
  for each row execute function public.handle_updated_at();

create table if not exists public.product_compatibility_rule_products (
  rule_id uuid not null references public.product_compatibility_rules(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  role text not null default 'source' check (role in ('source', 'target', 'excluded')),
  primary key (rule_id, product_id, role)
);

create index if not exists idx_compat_rule_products_product
  on public.product_compatibility_rule_products (product_id);

-- ------------------------------------------------------------------------------
-- 6. Quotation pricing configuration (separate from site_settings; owner-only write)
-- ------------------------------------------------------------------------------
create table if not exists public.quotation_pricing_configs (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique check (version >= 1),
  is_active boolean not null default false,
  is_reviewed boolean not null default false,
  currency text not null default 'INR' check (currency = 'INR'),
  installation_charges numeric(12, 2) not null default 0 check (installation_charges >= 0),
  installation_charge_type text not null default 'flat' check (installation_charge_type in ('flat', 'per_kw')),
  transportation_charges numeric(12, 2) not null default 0 check (transportation_charges >= 0),
  discount_type text not null default 'none' check (discount_type in ('none', 'flat', 'percent')),
  discount_value numeric(12, 2) not null default 0 check (discount_value >= 0),
  max_discount_amount numeric(12, 2) check (max_discount_amount is null or max_discount_amount >= 0),
  tax_enabled boolean not null default false,
  tax_name text not null default 'GST' check (char_length(trim(tax_name)) between 1 and 40),
  tax_rate_percent numeric(5, 2) not null default 0 check (tax_rate_percent >= 0 and tax_rate_percent <= 100),
  validity_days integer not null default 15 check (validity_days >= 1 and validity_days <= 365),
  extra_charges jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_charges) = 'array'),
  terms_and_conditions text not null default '' check (char_length(terms_and_conditions) <= 5000),
  notes text not null default '' check (char_length(notes) <= 1000),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_quotation_pricing_configs_single_active
  on public.quotation_pricing_configs (is_active)
  where is_active = true;

drop trigger if exists trg_quotation_pricing_configs_updated_at on public.quotation_pricing_configs;
create trigger trg_quotation_pricing_configs_updated_at
  before update on public.quotation_pricing_configs
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 7. Quotation sequence table & atomic number generator (service_role only)
-- ------------------------------------------------------------------------------
create table if not exists public.quotation_sequences (
  year integer primary key check (year between 2020 and 2100),
  last_number integer not null default 0 check (last_number >= 0)
);

create or replace function public.generate_quotation_number(p_prefix text default 'MS-QTN')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year integer;
  v_seq integer;
  v_safe_prefix text;
begin
  v_year := extract(year from timezone('Asia/Kolkata', now()))::integer;
  v_safe_prefix := upper(regexp_replace(coalesce(p_prefix, 'MS-QTN'), '[^A-Z0-9-]', '', 'g'));
  if char_length(v_safe_prefix) < 2 or char_length(v_safe_prefix) > 16 then
    v_safe_prefix := 'MS-QTN';
  end if;

  insert into public.quotation_sequences (year, last_number)
  values (v_year, 1)
  on conflict (year) do update
    set last_number = public.quotation_sequences.last_number + 1
  returning last_number into v_seq;

  return v_safe_prefix || '-' || v_year::text || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

revoke all on function public.generate_quotation_number(text) from public;
revoke execute on function public.generate_quotation_number(text) from anon;
revoke execute on function public.generate_quotation_number(text) from authenticated;
grant execute on function public.generate_quotation_number(text) to service_role;

-- ------------------------------------------------------------------------------
-- 8. Quotations (immutable calculated totals + controlled lifecycle)
-- ------------------------------------------------------------------------------
create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  quotation_number text not null unique check (quotation_number ~ '^[A-Z0-9-]+-[0-9]{4}-[0-9]{6,}$'),
  pricing_config_id uuid references public.quotation_pricing_configs(id) on delete restrict,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 120),
  customer_phone text not null check (customer_phone ~ '^\+?[0-9]{10,15}$'),
  customer_email text check (customer_email is null or (char_length(customer_email) <= 160 and position('@' in customer_email) > 1)),
  customer_address text not null default '' check (char_length(customer_address) <= 400),
  customer_city text not null default '' check (char_length(customer_city) <= 100),
  customer_state text not null default 'Uttar Pradesh' check (char_length(customer_state) <= 100),
  customer_pincode text not null default '' check (customer_pincode = '' or customer_pincode ~ '^\d{6}$'),
  system_type text not null default 'not-specified'
    check (system_type in ('on-grid', 'hybrid', 'off-grid', 'custom', 'not-specified')),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  installation_charges numeric(12, 2) not null default 0 check (installation_charges >= 0),
  transportation_charges numeric(12, 2) not null default 0 check (transportation_charges >= 0),
  extra_charges_total numeric(12, 2) not null default 0 check (extra_charges_total >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  taxable_amount numeric(12, 2) not null check (taxable_amount >= 0),
  tax_amount numeric(12, 2) not null default 0 check (tax_amount >= 0),
  grand_total numeric(12, 2) not null check (grand_total >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  pricing_snapshot jsonb not null default '{}'::jsonb,
  compatibility_snapshot jsonb not null default '{}'::jsonb,
  valid_until date not null,
  status text not null default 'submitted'
    check (status in ('draft', 'submitted', 'under_review', 'sent', 'accepted', 'rejected', 'expired', 'cancelled')),
  public_access_token_hash text not null check (char_length(public_access_token_hash) = 64),
  token_expires_at timestamptz not null,
  pdf_storage_path text check (pdf_storage_path is null or char_length(pdf_storage_path) between 3 and 300),
  pdf_version integer not null default 0 check (pdf_version >= 0),
  revision_number integer not null default 1 check (revision_number >= 1),
  customer_notes text not null default '' check (char_length(customer_notes) <= 2000),
  admin_notes text not null default '' check (char_length(admin_notes) <= 3000),
  source_page text not null default '/quote' check (char_length(source_page) <= 120),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quotations_status_created_at
  on public.quotations (status, created_at desc);

create index if not exists idx_quotations_created_at
  on public.quotations (created_at desc);

create index if not exists idx_quotations_phone_created_at
  on public.quotations (customer_phone, created_at desc);

create index if not exists idx_quotations_token_hash
  on public.quotations (public_access_token_hash);

drop trigger if exists trg_quotations_updated_at on public.quotations;
create trigger trg_quotations_updated_at
  before update on public.quotations
  for each row execute function public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 9. Quotation items (immutable product & price snapshots)
-- ------------------------------------------------------------------------------
create table if not exists public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  category_name_snapshot text not null default '' check (char_length(category_name_snapshot) <= 100),
  product_name_snapshot text not null check (char_length(trim(product_name_snapshot)) between 1 and 180),
  brand_snapshot text not null default '' check (char_length(brand_snapshot) <= 100),
  model_snapshot text not null default '' check (char_length(model_snapshot) <= 100),
  sku_snapshot text not null default '' check (char_length(sku_snapshot) <= 64),
  specifications_snapshot jsonb not null default '{}'::jsonb,
  image_path_snapshot text check (image_path_snapshot is null or char_length(image_path_snapshot) <= 300),
  unit_snapshot text not null default 'piece' check (char_length(unit_snapshot) between 1 and 32),
  warranty_snapshot text not null default '' check (char_length(warranty_snapshot) <= 1000),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price_snapshot numeric(12, 2) not null check (unit_price_snapshot >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_quotation_items_quotation
  on public.quotation_items (quotation_id);

create index if not exists idx_quotation_items_product
  on public.quotation_items (product_id);

create index if not exists idx_quotation_items_image_snapshot
  on public.quotation_items (image_path_snapshot)
  where image_path_snapshot is not null;

-- Prevent deleting a product image metadata record if referenced by a historical quotation
create or replace function public.prevent_referenced_image_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.quotation_items qi
    where qi.image_path_snapshot = old.storage_path
  ) then
    raise exception 'Cannot delete product image referenced by historical quotations.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

revoke all on function public.prevent_referenced_image_delete() from public;

drop trigger if exists trg_product_images_prevent_ref_delete on public.product_images;
create trigger trg_product_images_prevent_ref_delete
  before delete on public.product_images
  for each row execute function public.prevent_referenced_image_delete();

-- ------------------------------------------------------------------------------
-- 10. Quotation audit history (immutable append-only)
-- ------------------------------------------------------------------------------
create table if not exists public.quotation_audit_logs (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'created',
      'status_changed',
      'notes_updated',
      'revised',
      'pdf_generated',
      'pdf_downloaded'
    )
  ),
  old_status text,
  new_status text,
  actor_type text not null default 'system' check (actor_type in ('customer', 'admin', 'system')),
  actor_id uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_quotation_audit_logs_quotation
  on public.quotation_audit_logs (quotation_id, created_at desc);

-- ------------------------------------------------------------------------------
-- 11. Atomic transactional quotation creation RPC (service_role only)
-- ------------------------------------------------------------------------------
create or replace function public.create_quotation_atomic(
  p_quotation jsonb,
  p_items jsonb,
  p_audit_details jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number text;
  v_quotation_id uuid;
  v_created_at timestamptz;
  v_item jsonb;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one quotation item is required.' using errcode = '22023';
  end if;

  v_number := public.generate_quotation_number('MS-QTN');

  insert into public.quotations (
    quotation_number,
    pricing_config_id,
    customer_name,
    customer_phone,
    customer_email,
    customer_address,
    customer_city,
    customer_state,
    customer_pincode,
    system_type,
    subtotal,
    installation_charges,
    transportation_charges,
    extra_charges_total,
    discount_amount,
    taxable_amount,
    tax_amount,
    grand_total,
    currency,
    pricing_snapshot,
    compatibility_snapshot,
    valid_until,
    status,
    public_access_token_hash,
    token_expires_at,
    customer_notes,
    admin_notes,
    source_page,
    created_by
  ) values (
    v_number,
    nullif(p_quotation->>'pricing_config_id', '')::uuid,
    p_quotation->>'customer_name',
    p_quotation->>'customer_phone',
    nullif(p_quotation->>'customer_email', ''),
    coalesce(p_quotation->>'customer_address', ''),
    coalesce(p_quotation->>'customer_city', ''),
    coalesce(nullif(p_quotation->>'customer_state', ''), 'Uttar Pradesh'),
    coalesce(p_quotation->>'customer_pincode', ''),
    coalesce(nullif(p_quotation->>'system_type', ''), 'not-specified'),
    (p_quotation->>'subtotal')::numeric(12, 2),
    (p_quotation->>'installation_charges')::numeric(12, 2),
    (p_quotation->>'transportation_charges')::numeric(12, 2),
    coalesce((p_quotation->>'extra_charges_total')::numeric(12, 2), 0),
    (p_quotation->>'discount_amount')::numeric(12, 2),
    (p_quotation->>'taxable_amount')::numeric(12, 2),
    (p_quotation->>'tax_amount')::numeric(12, 2),
    (p_quotation->>'grand_total')::numeric(12, 2),
    'INR',
    coalesce(p_quotation->'pricing_snapshot', '{}'::jsonb),
    coalesce(p_quotation->'compatibility_snapshot', '{}'::jsonb),
    (p_quotation->>'valid_until')::date,
    coalesce(nullif(p_quotation->>'status', ''), 'submitted'),
    p_quotation->>'public_access_token_hash',
    (p_quotation->>'token_expires_at')::timestamptz,
    coalesce(p_quotation->>'customer_notes', ''),
    '',
    coalesce(nullif(p_quotation->>'source_page', ''), '/quote'),
    nullif(p_quotation->>'created_by', '')::uuid
  )
  returning id, created_at into v_quotation_id, v_created_at;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    insert into public.quotation_items (
      quotation_id,
      product_id,
      category_name_snapshot,
      product_name_snapshot,
      brand_snapshot,
      model_snapshot,
      sku_snapshot,
      specifications_snapshot,
      image_path_snapshot,
      unit_snapshot,
      warranty_snapshot,
      quantity,
      unit_price_snapshot,
      line_total
    ) values (
      v_quotation_id,
      (v_item->>'product_id')::uuid,
      coalesce(v_item->>'category_name_snapshot', ''),
      v_item->>'product_name_snapshot',
      coalesce(v_item->>'brand_snapshot', ''),
      coalesce(v_item->>'model_snapshot', ''),
      coalesce(v_item->>'sku_snapshot', ''),
      coalesce(v_item->'specifications_snapshot', '{}'::jsonb),
      nullif(v_item->>'image_path_snapshot', ''),
      coalesce(nullif(v_item->>'unit_snapshot', ''), 'piece'),
      coalesce(v_item->>'warranty_snapshot', ''),
      (v_item->>'quantity')::numeric(12, 3),
      (v_item->>'unit_price_snapshot')::numeric(12, 2),
      (v_item->>'line_total')::numeric(12, 2)
    );
  end loop;

  insert into public.quotation_audit_logs (
    quotation_id, event_type, old_status, new_status, actor_type, actor_id, details
  ) values (
    v_quotation_id,
    'created',
    null,
    coalesce(nullif(p_quotation->>'status', ''), 'submitted'),
    coalesce(nullif(p_audit_details->>'actor_type', ''), 'customer'),
    nullif(p_quotation->>'created_by', '')::uuid,
    coalesce(p_audit_details, '{}'::jsonb)
  );

  return jsonb_build_object(
    'id', v_quotation_id,
    'quotation_number', v_number,
    'created_at', v_created_at
  );
end;
$$;

revoke all on function public.create_quotation_atomic(jsonb, jsonb, jsonb) from public;
revoke execute on function public.create_quotation_atomic(jsonb, jsonb, jsonb) from anon;
revoke execute on function public.create_quotation_atomic(jsonb, jsonb, jsonb) from authenticated;
grant execute on function public.create_quotation_atomic(jsonb, jsonb, jsonb) to service_role;

-- ------------------------------------------------------------------------------
-- 12. Enable Row Level Security on ALL new tables
-- ------------------------------------------------------------------------------
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_price_history enable row level security;
alter table public.product_compatibility_rules enable row level security;
alter table public.product_compatibility_rule_products enable row level security;
alter table public.quotation_pricing_configs enable row level security;
alter table public.quotation_sequences enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.quotation_audit_logs enable row level security;

-- product_categories: public reads active; active admins insert/update; owner deletes
drop policy if exists "product_categories_select" on public.product_categories;
create policy "product_categories_select"
  on public.product_categories for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "product_categories_admin_insert" on public.product_categories;
create policy "product_categories_admin_insert"
  on public.product_categories for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "product_categories_admin_update" on public.product_categories;
create policy "product_categories_admin_update"
  on public.product_categories for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "product_categories_owner_delete" on public.product_categories;
create policy "product_categories_owner_delete"
  on public.product_categories for delete
  to authenticated
  using (public.is_admin_owner());

-- products: public reads active; active admins insert/update; owner deletes
drop policy if exists "products_select" on public.products;
create policy "products_select"
  on public.products for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "products_admin_insert" on public.products;
create policy "products_admin_insert"
  on public.products for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "products_admin_update" on public.products;
create policy "products_admin_update"
  on public.products for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "products_owner_delete" on public.products;
create policy "products_owner_delete"
  on public.products for delete
  to authenticated
  using (public.is_admin_owner());

-- product_images: public reads images of active products; active admins manage
drop policy if exists "product_images_select" on public.product_images;
create policy "product_images_select"
  on public.product_images for select
  to anon, authenticated
  using (
    public.is_active_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.is_active = true
    )
  );

drop policy if exists "product_images_admin_insert" on public.product_images;
create policy "product_images_admin_insert"
  on public.product_images for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "product_images_admin_update" on public.product_images;
create policy "product_images_admin_update"
  on public.product_images for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "product_images_admin_delete" on public.product_images;
create policy "product_images_admin_delete"
  on public.product_images for delete
  to authenticated
  using (public.is_active_admin());

-- product_price_history: active-admin read only; append-only (via trigger)
drop policy if exists "product_price_history_admin_select" on public.product_price_history;
create policy "product_price_history_admin_select"
  on public.product_price_history for select
  to authenticated
  using (public.is_active_admin());

-- product_compatibility_rules: admin read/insert/update; owner delete
drop policy if exists "compat_rules_admin_select" on public.product_compatibility_rules;
create policy "compat_rules_admin_select"
  on public.product_compatibility_rules for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "compat_rules_admin_insert" on public.product_compatibility_rules;
create policy "compat_rules_admin_insert"
  on public.product_compatibility_rules for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "compat_rules_admin_update" on public.product_compatibility_rules;
create policy "compat_rules_admin_update"
  on public.product_compatibility_rules for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "compat_rules_owner_delete" on public.product_compatibility_rules;
create policy "compat_rules_owner_delete"
  on public.product_compatibility_rules for delete
  to authenticated
  using (public.is_admin_owner());

drop policy if exists "compat_rule_products_admin_select" on public.product_compatibility_rule_products;
create policy "compat_rule_products_admin_select"
  on public.product_compatibility_rule_products for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "compat_rule_products_admin_insert" on public.product_compatibility_rule_products;
create policy "compat_rule_products_admin_insert"
  on public.product_compatibility_rule_products for insert
  to authenticated
  with check (public.is_active_admin());

drop policy if exists "compat_rule_products_admin_delete" on public.product_compatibility_rule_products;
create policy "compat_rule_products_admin_delete"
  on public.product_compatibility_rule_products for delete
  to authenticated
  using (public.is_active_admin());

-- quotation_pricing_configs: active admins read; strictly owner mutates
drop policy if exists "pricing_configs_admin_select" on public.quotation_pricing_configs;
create policy "pricing_configs_admin_select"
  on public.quotation_pricing_configs for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "pricing_configs_owner_insert" on public.quotation_pricing_configs;
create policy "pricing_configs_owner_insert"
  on public.quotation_pricing_configs for insert
  to authenticated
  with check (public.is_admin_owner());

drop policy if exists "pricing_configs_owner_update" on public.quotation_pricing_configs;
create policy "pricing_configs_owner_update"
  on public.quotation_pricing_configs for update
  to authenticated
  using (public.is_admin_owner())
  with check (public.is_admin_owner());

-- quotation_sequences: zero anon/authenticated policies (service_role RPC only)

-- quotations: zero anon access; active admins read/update; owner deletes
drop policy if exists "quotations_admin_select" on public.quotations;
create policy "quotations_admin_select"
  on public.quotations for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "quotations_admin_update" on public.quotations;
create policy "quotations_admin_update"
  on public.quotations for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "quotations_owner_delete" on public.quotations;
create policy "quotations_owner_delete"
  on public.quotations for delete
  to authenticated
  using (public.is_admin_owner());

-- quotation_items: zero anon access; active admins read only (immutable snapshots)
drop policy if exists "quotation_items_admin_select" on public.quotation_items;
create policy "quotation_items_admin_select"
  on public.quotation_items for select
  to authenticated
  using (public.is_active_admin());

-- quotation_audit_logs: zero anon access; active admins read & insert; immutable
drop policy if exists "quotation_audit_logs_admin_select" on public.quotation_audit_logs;
create policy "quotation_audit_logs_admin_select"
  on public.quotation_audit_logs for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "quotation_audit_logs_admin_insert" on public.quotation_audit_logs;
create policy "quotation_audit_logs_admin_insert"
  on public.quotation_audit_logs for insert
  to authenticated
  with check (public.is_active_admin());

-- ------------------------------------------------------------------------------
-- 13. Seed initial 9 database-driven categories & UNREVIEWED v1 pricing config
--     Zero fabricated products, zero fabricated specs, zero fabricated tax rates.
-- ------------------------------------------------------------------------------
insert into public.product_categories (name, slug, storage_folder, description, display_order, is_active) values
  ('Solar Panels', 'solar-panels', 'panels', 'Photovoltaic solar modules for residential and commercial rooftop installations.', 1, true),
  ('Inverters', 'inverters', 'inverters', 'On-grid, hybrid, and off-grid solar inverters.', 2, true),
  ('Batteries', 'batteries', 'batteries', 'Solar battery banks for hybrid and off-grid backup setups.', 3, true),
  ('Wires and Cables', 'wires-and-cables', 'wires', 'DC solar cables, AC wiring, and earthing conductors.', 4, true),
  ('ACDB', 'acdb', 'acdb', 'AC Distribution Boxes with isolation and surge protection.', 5, true),
  ('DCDB', 'dcdb', 'dcdb', 'DC Distribution Boxes / Array Junction Boxes with DC SPDs and fuses.', 6, true),
  ('Pipes and Conduits', 'pipes-and-conduits', 'pipes', 'UV-resistant conduits, raceways, and protective piping.', 7, true),
  ('Mounting Structures', 'mounting-structures', 'mounting-structures', 'Galvanized/aluminum rooftop and ground-mount structures.', 8, true),
  ('Accessories', 'accessories', 'accessories', 'MC4 connectors, earthing kits, lightning arresters, fasteners, and balance of system.', 9, true)
on conflict (slug) do nothing;

insert into public.quotation_pricing_configs (
  version,
  is_active,
  is_reviewed,
  currency,
  installation_charges,
  installation_charge_type,
  transportation_charges,
  discount_type,
  discount_value,
  tax_enabled,
  tax_name,
  tax_rate_percent,
  validity_days,
  extra_charges,
  terms_and_conditions,
  notes
) values (
  1,
  true,
  false,
  'INR',
  0.00,
  'flat',
  0.00,
  'none',
  0.00,
  false,
  'GST',
  0.00,
  15,
  '[]'::jsonb,
  E'1. This quotation is an indicative product-based estimate subject to physical site survey, roof suitability, and final engineering review.\n2. Installation, civil work, DISCOM net-metering fees, and transportation charges are finalized after site inspection unless explicitly itemized above.\n3. Tax rates and applicability must be confirmed on the final tax invoice as per prevailing law.\n4. Product warranties are provided strictly by the respective manufacturers as per OEM warranty terms.\n5. Any government subsidy eligibility and disbursement are governed solely by official government portals and the local DISCOM.',
  'UNREVIEWED DEFAULT: Tax is set to 0% (disabled) and installation/transportation charges are ₹0 until reviewed and updated by an authorized owner account.'
)
on conflict (version) do nothing;
