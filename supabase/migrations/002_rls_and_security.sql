-- ============================================================================
-- COCOPULSE — Migration 002: Non-Recursive Row Level Security (RLS) Policies
-- Enforces strict Broker isolation & trusted Super Admin platform visibility.
-- ============================================================================

-- Non-recursive SECURITY DEFINER helper to check trusted super_admin role
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'super_admin'
      and account_status = 'active'
  );
$$;

-- Prevent brokers from self-escalating their role or account_status via direct profile update
create or replace function public.guard_profile_privilege_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only a Super Admin may modify user roles';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Only a Super Admin may modify account status';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_privileges on public.profiles;
create trigger trg_guard_profile_privileges
before update on public.profiles
for each row execute function public.guard_profile_privilege_columns();

-- Enable RLS on every application table
alter table public.profiles enable row level security;
alter table public.brokers enable row level security;
alter table public.farmers enable row level security;
alter table public.farms enable row level security;
alter table public.harvesting_sessions enable row level security;
alter table public.harvest_records enable row level security;
alter table public.count_logs enable row level security;
alter table public.payments enable row level security;
alter table public.receipts enable row level security;
alter table public.media_files enable row level security;
alter table public.alerts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.device_events enable row level security;
alter table public.platform_settings enable row level security;

-- PROFILES
drop policy if exists "profiles_select_policy" on public.profiles;
create policy "profiles_select_policy" on public.profiles
  for select using (auth.uid() = id or public.is_super_admin());

drop policy if exists "profiles_update_policy" on public.profiles;
create policy "profiles_update_policy" on public.profiles
  for update using (auth.uid() = id or public.is_super_admin())
  with check (auth.uid() = id or public.is_super_admin());

-- BROKERS
drop policy if exists "brokers_select_policy" on public.brokers;
create policy "brokers_select_policy" on public.brokers
  for select using (auth.uid() = user_id or public.is_super_admin());

drop policy if exists "brokers_manage_admin_policy" on public.brokers;
create policy "brokers_manage_admin_policy" on public.brokers
  for all using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "brokers_update_self_policy" on public.brokers;
create policy "brokers_update_self_policy" on public.brokers
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- FARMERS
drop policy if exists "farmers_broker_and_admin_select" on public.farmers;
create policy "farmers_broker_and_admin_select" on public.farmers
  for select using (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "farmers_broker_and_admin_insert" on public.farmers;
create policy "farmers_broker_and_admin_insert" on public.farmers
  for insert with check (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "farmers_broker_and_admin_update" on public.farmers;
create policy "farmers_broker_and_admin_update" on public.farmers
  for update using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "farmers_broker_and_admin_delete" on public.farmers;
create policy "farmers_broker_and_admin_delete" on public.farmers
  for delete using (auth.uid() = broker_id or public.is_super_admin());

-- FARMS
drop policy if exists "farms_broker_and_admin_all" on public.farms;
create policy "farms_broker_and_admin_all" on public.farms
  for all using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

-- HARVESTING SESSIONS
drop policy if exists "sessions_broker_and_admin_all" on public.harvesting_sessions;
create policy "sessions_broker_and_admin_all" on public.harvesting_sessions
  for all using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

-- HARVEST RECORDS
drop policy if exists "harvest_records_broker_and_admin_all" on public.harvest_records;
create policy "harvest_records_broker_and_admin_all" on public.harvest_records
  for all using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

-- COUNT LOGS (Append-only for brokers, full read for owner & Super Admin)
drop policy if exists "count_logs_select_policy" on public.count_logs;
create policy "count_logs_select_policy" on public.count_logs
  for select using (
    public.is_super_admin()
    or exists (
      select 1 from public.harvesting_sessions s
      where s.id = count_logs.session_id and s.broker_id = auth.uid()
    )
  );

drop policy if exists "count_logs_insert_policy" on public.count_logs;
create policy "count_logs_insert_policy" on public.count_logs
  for insert with check (
    public.is_super_admin()
    or exists (
      select 1 from public.harvesting_sessions s
      where s.id = count_logs.session_id and s.broker_id = auth.uid()
    )
  );

-- PAYMENTS (No silent deletes or overwrites by brokers)
drop policy if exists "payments_select_policy" on public.payments;
create policy "payments_select_policy" on public.payments
  for select using (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "payments_insert_policy" on public.payments;
create policy "payments_insert_policy" on public.payments
  for insert with check (auth.uid() = broker_id or public.is_super_admin());

-- RECEIPTS
drop policy if exists "receipts_broker_and_admin_all" on public.receipts;
create policy "receipts_broker_and_admin_all" on public.receipts
  for all using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

-- MEDIA FILES
drop policy if exists "media_files_select_policy" on public.media_files;
create policy "media_files_select_policy" on public.media_files
  for select using (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "media_files_insert_policy" on public.media_files;
create policy "media_files_insert_policy" on public.media_files
  for insert with check (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "media_files_delete_policy" on public.media_files;
create policy "media_files_delete_policy" on public.media_files
  for delete using (auth.uid() = broker_id or public.is_super_admin());

-- ALERTS
drop policy if exists "alerts_select_policy" on public.alerts;
create policy "alerts_select_policy" on public.alerts
  for select using (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "alerts_insert_policy" on public.alerts;
create policy "alerts_insert_policy" on public.alerts
  for insert with check (auth.uid() = broker_id or public.is_super_admin());

drop policy if exists "alerts_admin_update_policy" on public.alerts;
create policy "alerts_admin_update_policy" on public.alerts
  for update using (public.is_super_admin())
  with check (public.is_super_admin());

-- AUDIT LOGS (Strictly immutable: insert allowed, select Super Admin or own broker, NO broker update/delete)
drop policy if exists "audit_logs_select_policy" on public.audit_logs;
create policy "audit_logs_select_policy" on public.audit_logs
  for select using (public.is_super_admin() or auth.uid() = broker_id);

drop policy if exists "audit_logs_insert_policy" on public.audit_logs;
create policy "audit_logs_insert_policy" on public.audit_logs
  for insert with check (auth.uid() is not null);

-- NOTIFICATIONS
drop policy if exists "notifications_owner_policy" on public.notifications;
create policy "notifications_owner_policy" on public.notifications
  for all using (auth.uid() = user_id or public.is_super_admin())
  with check (auth.uid() = user_id or public.is_super_admin());

-- DEVICE EVENTS
drop policy if exists "device_events_broker_and_admin_all" on public.device_events;
create policy "device_events_broker_and_admin_all" on public.device_events
  for all using (auth.uid() = broker_id or public.is_super_admin())
  with check (auth.uid() = broker_id or public.is_super_admin());

-- PLATFORM SETTINGS
drop policy if exists "platform_settings_read_all_auth" on public.platform_settings;
create policy "platform_settings_read_all_auth" on public.platform_settings
  for select using (auth.uid() is not null);

drop policy if exists "platform_settings_admin_write" on public.platform_settings;
create policy "platform_settings_admin_write" on public.platform_settings
  for update using (public.is_super_admin())
  with check (public.is_super_admin());
