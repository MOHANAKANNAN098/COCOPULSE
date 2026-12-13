-- ============================================================================
-- COCOPULSE — Migration 001: Core Schema & Non-Destructive Upgrades
-- Target Project: https://blkchxzzvqbvoiaspvhm.supabase.co
-- Safe, idempotent migration preserving any existing data & tables.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper: auto-update updated_at column
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. PROFILES (Trusted RBAC identity linked 1:1 to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text not null default '',
  role text not null default 'broker' check (role in ('super_admin', 'broker')),
  account_status text not null default 'active' check (account_status in ('active', 'suspended', 'archived')),
  business_name text not null default 'COCOPULSE Trading Co.',
  address text not null default '',
  currency text not null default 'INR',
  default_rate numeric(10, 2) not null default 15.00 check (default_rate > 0),
  language text not null default 'en' check (language in ('en', 'ta')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  device_api_key_hash text,
  device_api_key_prefix text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. BROKERS (Broker business registry synced with profiles)
create table if not exists public.brokers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  broker_code text not null unique,
  broker_name text not null,
  business_name text not null default 'COCOPULSE Trading Co.',
  email text not null unique,
  phone text not null default '',
  address text not null default '',
  account_status text not null default 'active' check (account_status in ('active', 'suspended', 'archived')),
  registration_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. FARMERS (Preserves existing farmers table if present, adds missing columns)
create table if not exists public.farmers (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_code text not null,
  farmer_name text not null,
  mobile text not null,
  address text not null default '',
  village text not null,
  district text not null,
  state text not null default 'Tamil Nadu',
  pin_code text not null default '',
  farm_name text not null default '',
  profile_photo_path text,
  rate_per_coconut numeric(10, 2) not null check (rate_per_coconut > 0),
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'archived')),
  is_demo boolean not null default false,
  registration_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (broker_id, farmer_code)
);

alter table public.farmers add column if not exists state text not null default 'Tamil Nadu';
alter table public.farmers add column if not exists pin_code text not null default '';
alter table public.farmers add column if not exists profile_photo_path text;
alter table public.farmers add column if not exists status text not null default 'active';

-- 4. FARMS (Multiple farms per farmer with GPS coordinates & photo)
create table if not exists public.farms (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  farm_code text not null,
  farm_name text not null,
  gps_latitude numeric(9, 6),
  gps_longitude numeric(9, 6),
  address text not null default '',
  village text not null default '',
  district text not null default '',
  farm_photo_path text,
  status text not null default 'active' check (status in ('active', 'archived')),
  registration_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (broker_id, farm_code)
);

-- 5. HARVESTING SESSIONS (Preserves existing harvesting_sessions & links farm_id)
create table if not exists public.harvesting_sessions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  farm_id uuid references public.farms(id) on delete set null,
  session_code text not null unique,
  receipt_number text unique,
  collection_date date not null default current_date,
  start_time timestamptz not null default now(),
  end_time timestamptz,
  coconut_count integer not null default 0 check (coconut_count >= 0),
  ai_estimated_count integer not null default 0 check (ai_estimated_count >= 0),
  confirmed_count integer not null default 0 check (confirmed_count >= 0),
  manually_corrected boolean not null default false,
  rate_per_coconut numeric(10, 2) not null check (rate_per_coconut > 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  outstanding_amount numeric(12, 2) not null default 0,
  payment_status text not null default 'Pending' check (payment_status in ('Pending', 'Partially Paid', 'Paid')),
  session_status text not null default 'In Progress' check (session_status in ('In Progress', 'Completed', 'Cancelled')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.harvesting_sessions add column if not exists farm_id uuid references public.farms(id) on delete set null;
alter table public.harvesting_sessions add column if not exists start_time timestamptz not null default now();
alter table public.harvesting_sessions add column if not exists end_time timestamptz;
alter table public.harvesting_sessions add column if not exists confirmed_count integer not null default 0;
alter table public.harvesting_sessions add column if not exists updated_at timestamptz not null default now();

-- 6. HARVEST RECORDS (Granular counting entries per session)
create table if not exists public.harvest_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.harvesting_sessions(id) on delete cascade,
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  farm_id uuid references public.farms(id) on delete set null,
  coconut_count integer not null check (coconut_count >= 0),
  counting_method text not null check (counting_method in ('gemini_vision', 'browser_vision', 'camera_capture', 'manual', 'demo_counter', 'iot_device', 'custom_yolo')),
  verification_status text not null default 'verified' check (verification_status in ('pending', 'verified', 'corrected', 'flagged')),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 7. COUNT LOGS (Immutable count & correction audit trail)
create table if not exists public.count_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.harvesting_sessions(id) on delete cascade,
  detection_source text not null check (detection_source in ('gemini_vision', 'browser_vision', 'camera_capture', 'manual', 'demo_counter', 'iot_device', 'custom_yolo', 'post_completion_correction')),
  previous_count integer not null default 0,
  detected_count integer not null default 0,
  confirmed_count integer not null default 0,
  confidence text not null default '',
  correction_reason text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.count_logs add column if not exists previous_count integer not null default 0;
alter table public.count_logs add column if not exists updated_by uuid references public.profiles(id) on delete set null;

-- 8. PAYMENTS (Immutable payment ledger with duplicate guard support)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  farm_id uuid references public.farms(id) on delete set null,
  session_id uuid not null references public.harvesting_sessions(id) on delete restrict,
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  amount numeric(12, 2) not null check (amount > 0),
  outstanding_after numeric(12, 2) not null default 0,
  payment_method text not null check (payment_method in ('Cash', 'UPI', 'Bank Transfer', 'Other')),
  payment_date date not null default current_date,
  reference_number text not null default '',
  notes text not null default '',
  payment_status text not null default 'Paid' check (payment_status in ('Pending', 'Partially Paid', 'Paid')),
  is_adjustment boolean not null default false,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payments add column if not exists farm_id uuid references public.farms(id) on delete set null;
alter table public.payments add column if not exists total_amount numeric(12, 2) not null default 0;
alter table public.payments add column if not exists outstanding_after numeric(12, 2) not null default 0;
alter table public.payments add column if not exists payment_status text not null default 'Paid';
alter table public.payments add column if not exists idempotency_key text;
alter table public.payments add column if not exists updated_at timestamptz not null default now();

-- 9. RECEIPTS (Digital Harvest Receipts linked to Storage PDF)
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  session_id uuid not null unique references public.harvesting_sessions(id) on delete restrict,
  total_amount numeric(12, 2) not null default 0,
  paid_amount numeric(12, 2) not null default 0,
  outstanding_amount numeric(12, 2) not null default 0,
  pdf_storage_bucket text not null default 'receipts',
  pdf_storage_path text,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. MEDIA FILES (Centralized metadata for all Supabase Storage objects)
create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete restrict,
  farmer_id uuid references public.farmers(id) on delete set null,
  farm_id uuid references public.farms(id) on delete set null,
  session_id uuid references public.harvesting_sessions(id) on delete set null,
  file_name text not null,
  file_type text not null,
  category text not null check (category in ('coconut_detection', 'harvest_verification', 'farmer_photo', 'farm_photo', 'receipt', 'report', 'document')),
  storage_bucket text not null,
  storage_path text not null unique,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  file_size bigint not null default 0 check (file_size >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. ALERTS (System, count mismatch, duplicate payment & AI alerts)
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid references public.profiles(id) on delete set null,
  alert_type text not null check (alert_type in ('count_mismatch', 'duplicate_entry', 'duplicate_payment', 'ai_error', 'failed_upload', 'missing_info', 'unusual_correction', 'system')),
  title text not null,
  description text not null,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  farmer_id uuid references public.farmers(id) on delete set null,
  farm_id uuid references public.farms(id) on delete set null,
  session_id uuid references public.harvesting_sessions(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. AUDIT LOGS (Immutable platform activity log; brokers cannot edit)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  user_role text not null default 'broker',
  broker_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 13. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  notification_type text not null default 'info' check (notification_type in ('info', 'success', 'warning', 'alert')),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 14. DEVICE EVENTS (Existing IoT Smart Basket integration preserved)
create table if not exists public.device_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  event_id text not null unique,
  farmer_id uuid references public.farmers(id) on delete set null,
  session_id uuid references public.harvesting_sessions(id) on delete set null,
  detected_count integer not null check (detected_count >= 0),
  event_timestamp timestamptz not null,
  device_status text not null default 'online',
  created_at timestamptz not null default now()
);

-- 15. PLATFORM SETTINGS (Single-row Super Admin global configuration)
create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  project_name text not null default 'COCOPULSE',
  default_coconut_rate numeric(10, 2) not null default 15.00 check (default_coconut_rate > 0),
  currency text not null default 'INR',
  alerts_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id, project_name, default_coconut_rate, currency, alerts_enabled)
values (1, 'COCOPULSE', 15.00, 'INR', true)
on conflict (id) do nothing;

-- Integrity Triggers: enforce farm belongs to farmer, session belongs to farmer+farm+broker
create or replace function public.validate_farm_ownership()
returns trigger
language plpgsql
as $$
declare
  v_farmer_broker uuid;
begin
  select broker_id into v_farmer_broker from public.farmers where id = new.farmer_id;
  if v_farmer_broker is null then
    raise exception 'Referenced farmer does not exist';
  end if;
  if v_farmer_broker <> new.broker_id then
    raise exception 'Farm broker_id must match farmer broker_id';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_farm_ownership on public.farms;
create trigger trg_validate_farm_ownership
before insert or update on public.farms
for each row execute function public.validate_farm_ownership();

create or replace function public.validate_session_ownership()
returns trigger
language plpgsql
as $$
declare
  v_farmer_broker uuid;
  v_farm_farmer uuid;
  v_farm_broker uuid;
begin
  select broker_id into v_farmer_broker from public.farmers where id = new.farmer_id;
  if v_farmer_broker is null or v_farmer_broker <> new.broker_id then
    raise exception 'Harvest session farmer does not belong to broker';
  end if;

  if new.farm_id is not null then
    select farmer_id, broker_id into v_farm_farmer, v_farm_broker from public.farms where id = new.farm_id;
    if v_farm_farmer is null or v_farm_farmer <> new.farmer_id or v_farm_broker <> new.broker_id then
      raise exception 'Harvest session farm must belong to the selected farmer and broker';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_session_ownership on public.harvesting_sessions;
create trigger trg_validate_session_ownership
before insert or update on public.harvesting_sessions
for each row execute function public.validate_session_ownership();

-- Auto-create profile & broker row when a new auth.users account signs up
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_biz text;
  v_phone text;
  v_code text;
begin
  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  v_biz := coalesce(nullif(trim(new.raw_user_meta_data->>'business_name'), ''), v_name || ' Coconut Traders');
  v_phone := coalesce(trim(new.raw_user_meta_data->>'phone'), '');
  v_code := 'BRK-' || upper(substr(replace(new.id::text, '-', ''), 1, 6));

  insert into public.profiles (id, full_name, email, phone, role, account_status, business_name)
  values (new.id, v_name, lower(new.email), v_phone, 'broker', 'active', v_biz)
  on conflict (id) do nothing;

  insert into public.brokers (user_id, broker_code, broker_name, business_name, email, phone, account_status)
  values (new.id, v_code, v_name, v_biz, lower(new.email), v_phone, 'active')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- updated_at triggers
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','brokers','farmers','farms','harvesting_sessions',
    'payments','receipts','media_files','alerts','platform_settings'
  ] loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%I', tbl, tbl);
    execute format('create trigger trg_%s_updated_at before update on public.%I for each row execute function public.set_updated_at()', tbl, tbl);
  end loop;
end $$;

-- Performance Indexes
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_brokers_status on public.brokers(account_status);
create index if not exists idx_farmers_broker on public.farmers(broker_id);
create index if not exists idx_farmers_village_district on public.farmers(village, district);
create index if not exists idx_farms_farmer on public.farms(farmer_id);
create index if not exists idx_farms_broker on public.farms(broker_id);
create index if not exists idx_sessions_broker_date on public.harvesting_sessions(broker_id, collection_date desc);
create index if not exists idx_sessions_farmer on public.harvesting_sessions(farmer_id);
create index if not exists idx_sessions_farm on public.harvesting_sessions(farm_id);
create index if not exists idx_sessions_status on public.harvesting_sessions(session_status, payment_status);
create index if not exists idx_harvest_records_session on public.harvest_records(session_id);
create index if not exists idx_count_logs_session on public.count_logs(session_id);
create index if not exists idx_payments_broker_date on public.payments(broker_id, payment_date desc);
create index if not exists idx_payments_session on public.payments(session_id);
create index if not exists idx_receipts_broker on public.receipts(broker_id);
create index if not exists idx_media_broker_cat on public.media_files(broker_id, category);
create index if not exists idx_media_session on public.media_files(session_id);
create index if not exists idx_alerts_status_severity on public.alerts(status, severity);
create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_broker on public.audit_logs(broker_id);
create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read);
