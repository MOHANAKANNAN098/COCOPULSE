-- COCOCOUNT PostgreSQL / Supabase Production Schema with Row Level Security (RLS)
-- Tables: users, farmers, harvesting_sessions, payments, count_logs, device_events

create extension if not exists "pgcrypto";

-- TABLE 1: users (linked to Supabase auth.users.id)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  business_name text default 'COCOCOUNT Trading Co.',
  mobile text default '',
  currency text not null default 'INR',
  default_rate numeric(10, 2) not null default 15.00 check (default_rate > 0),
  language text not null default 'en' check (language in ('en', 'ta')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  device_api_key_hash text,
  created_at timestamptz not null default now()
);

-- TABLE 2: farmers
create table if not exists public.farmers (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.users(id) on delete cascade,
  farmer_code text not null,
  farmer_name text not null,
  mobile text not null,
  village text not null,
  district text not null,
  address text default '',
  farm_name text default '',
  rate_per_coconut numeric(10, 2) not null check (rate_per_coconut > 0),
  notes text default '',
  is_demo boolean not null default false,
  registration_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (broker_id, farmer_code)
);

-- TABLE 3: harvesting_sessions
create table if not exists public.harvesting_sessions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.users(id) on delete cascade,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  session_code text not null unique,
  receipt_number text unique,
  collection_date date not null default current_date,
  coconut_count integer not null default 0 check (coconut_count >= 0),
  ai_estimated_count integer not null default 0 check (ai_estimated_count >= 0),
  manually_corrected boolean not null default false,
  rate_per_coconut numeric(10, 2) not null check (rate_per_coconut > 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  outstanding_amount numeric(12, 2) not null default 0,
  payment_status text not null default 'Pending' check (payment_status in ('Pending', 'Partially Paid', 'Paid')),
  session_status text not null default 'In Progress' check (session_status in ('In Progress', 'Completed', 'Cancelled')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- TABLE 4: payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.users(id) on delete cascade,
  farmer_id uuid not null references public.farmers(id) on delete restrict,
  session_id uuid not null references public.harvesting_sessions(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('Cash', 'UPI', 'Bank Transfer', 'Other')),
  payment_date date not null default current_date,
  reference_number text default '',
  notes text default '',
  is_adjustment boolean not null default false,
  created_at timestamptz not null default now()
);

-- TABLE 5: count_logs (immutable audit trail)
create table if not exists public.count_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.harvesting_sessions(id) on delete cascade,
  detection_source text not null check (detection_source in ('gemini_vision', 'camera_capture', 'manual', 'demo_counter', 'iot_device', 'custom_yolo', 'post_completion_correction')),
  detected_count integer not null default 0,
  confirmed_count integer not null default 0,
  confidence text default '',
  correction_reason text default '',
  created_at timestamptz not null default now()
);

-- TABLE 6: device_events (IoT Smart Basket idempotent event ingestion)
create table if not exists public.device_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.users(id) on delete cascade,
  device_id text not null,
  event_id text not null unique,
  farmer_id uuid references public.farmers(id) on delete set null,
  session_id uuid references public.harvesting_sessions(id) on delete set null,
  detected_count integer not null check (detected_count >= 0),
  event_timestamp timestamptz not null,
  device_status text not null default 'online',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.farmers enable row level security;
alter table public.harvesting_sessions enable row level security;
alter table public.payments enable row level security;
alter table public.count_logs enable row level security;
alter table public.device_events enable row level security;

-- Broker isolation policies
create policy "Users manage own profile" on public.users
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Brokers manage own farmers" on public.farmers
  for all using (auth.uid() = broker_id) with check (auth.uid() = broker_id);

create policy "Brokers manage own sessions" on public.harvesting_sessions
  for all using (auth.uid() = broker_id) with check (auth.uid() = broker_id);

create policy "Brokers manage own payments" on public.payments
  for all using (auth.uid() = broker_id) with check (auth.uid() = broker_id);

create policy "Brokers view own count logs" on public.count_logs
  for all using (
    exists (
      select 1 from public.harvesting_sessions s
      where s.id = count_logs.session_id and s.broker_id = auth.uid()
    )
  );

create policy "Brokers view own device events" on public.device_events
  for all using (auth.uid() = broker_id) with check (auth.uid() = broker_id);
