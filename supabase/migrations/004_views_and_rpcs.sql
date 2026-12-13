-- ============================================================================
-- COCOPULSE — Migration 004: Atomic Financial RPCs & Analytics Views
-- ============================================================================

-- Atomic Payment Recording RPC (prevents race conditions & duplicate submissions)
create or replace function public.record_payment_atomic(
  p_broker_id uuid,
  p_session_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_payment_date date,
  p_reference_number text default '',
  p_notes text default '',
  p_allow_adjustment boolean default false,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.harvesting_sessions%rowtype;
  v_new_paid numeric(12, 2);
  v_new_outstanding numeric(12, 2);
  v_new_status text;
  v_payment_id uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.payments where idempotency_key = p_idempotency_key
  ) then
    raise exception 'Duplicate payment submission blocked';
  end if;

  select * into v_session
  from public.harvesting_sessions
  where id = p_session_id and broker_id = p_broker_id
  for update;

  if not found then
    raise exception 'Harvesting session not found for this broker';
  end if;

  if v_session.session_status <> 'Completed' then
    raise exception 'Payments can only be recorded for completed harvesting sessions';
  end if;

  if not p_allow_adjustment and p_amount > (v_session.outstanding_amount + 0.01) then
    raise exception 'Payment exceeds outstanding balance of %', v_session.outstanding_amount;
  end if;

  v_new_paid := round(v_session.paid_amount + p_amount, 2);
  v_new_outstanding := round(greatest(v_session.total_amount - v_new_paid, 0), 2);
  v_new_status := case
    when v_new_paid >= v_session.total_amount - 0.01 then 'Paid'
    when v_new_paid > 0 then 'Partially Paid'
    else 'Pending'
  end;

  insert into public.payments (
    broker_id, farmer_id, farm_id, session_id,
    total_amount, amount, outstanding_after,
    payment_method, payment_date, reference_number, notes,
    payment_status, is_adjustment, idempotency_key
  )
  values (
    p_broker_id, v_session.farmer_id, v_session.farm_id, v_session.id,
    v_session.total_amount, round(p_amount, 2), v_new_outstanding,
    p_payment_method, coalesce(p_payment_date, current_date),
    coalesce(p_reference_number, ''), coalesce(p_notes, ''),
    v_new_status, p_allow_adjustment, p_idempotency_key
  )
  returning id into v_payment_id;

  update public.harvesting_sessions
  set
    paid_amount = v_new_paid,
    outstanding_amount = v_new_outstanding,
    payment_status = v_new_status,
    updated_at = now()
  where id = v_session.id;

  update public.receipts
  set
    paid_amount = v_new_paid,
    outstanding_amount = v_new_outstanding,
    updated_at = now()
  where session_id = v_session.id;

  return jsonb_build_object(
    'payment_id', v_payment_id,
    'session_id', v_session.id,
    'total_amount', v_session.total_amount,
    'paid_amount', v_new_paid,
    'outstanding_amount', v_new_outstanding,
    'payment_status', v_new_status
  );
end;
$$;

-- Super Admin Dashboard Summary View (live database aggregates, zero hardcoded values)
create or replace view public.admin_dashboard_summary as
select
  (select count(*) from public.brokers) as total_brokers,
  (select count(*) from public.brokers where account_status = 'active') as active_brokers,
  (select count(*) from public.farmers) as total_farmers,
  (select count(*) from public.farms) as total_farms,
  (select count(*) from public.harvesting_sessions where session_status = 'Completed') as total_completed_sessions,
  (select coalesce(sum(coconut_count), 0) from public.harvesting_sessions where session_status = 'Completed') as total_coconuts_collected,
  (select coalesce(sum(total_amount), 0) from public.harvesting_sessions where session_status = 'Completed') as total_harvest_value,
  (select count(*) from public.payments) as total_payments_count,
  (select coalesce(sum(paid_amount), 0) from public.harvesting_sessions where session_status = 'Completed') as total_amount_paid,
  (select coalesce(sum(outstanding_amount), 0) from public.harvesting_sessions where session_status = 'Completed') as total_pending_payments,
  (select count(*) from public.media_files) as total_media_files,
  (select count(*) from public.receipts) as total_receipts,
  (select count(*) from public.alerts where status <> 'resolved') as active_alerts;

-- Broker Performance Summary View
create or replace view public.broker_performance_summary as
select
  b.id as broker_record_id,
  b.user_id as broker_id,
  b.broker_code,
  b.broker_name,
  b.business_name,
  b.email,
  b.phone,
  b.account_status,
  b.registration_date,
  coalesce((select count(*) from public.farmers f where f.broker_id = b.user_id), 0) as total_farmers,
  coalesce((select count(*) from public.farms fm where fm.broker_id = b.user_id), 0) as total_farms,
  coalesce((select count(*) from public.harvesting_sessions s where s.broker_id = b.user_id and s.session_status = 'Completed'), 0) as total_sessions,
  coalesce((select sum(s.coconut_count) from public.harvesting_sessions s where s.broker_id = b.user_id and s.session_status = 'Completed'), 0) as total_coconuts,
  coalesce((select sum(s.total_amount) from public.harvesting_sessions s where s.broker_id = b.user_id and s.session_status = 'Completed'), 0) as total_harvest_value,
  coalesce((select sum(s.paid_amount) from public.harvesting_sessions s where s.broker_id = b.user_id and s.session_status = 'Completed'), 0) as total_paid,
  coalesce((select sum(s.outstanding_amount) from public.harvesting_sessions s where s.broker_id = b.user_id and s.session_status = 'Completed'), 0) as total_outstanding
from public.brokers b;

-- Farmer Ledger Summary View
create or replace view public.farmer_ledger_summary as
select
  f.id as farmer_id,
  f.broker_id,
  b.broker_name,
  b.business_name as broker_business_name,
  f.farmer_code,
  f.farmer_name,
  f.mobile,
  f.village,
  f.district,
  f.state,
  f.pin_code,
  f.rate_per_coconut,
  f.status,
  f.registration_date,
  coalesce((select count(*) from public.farms fm where fm.farmer_id = f.id), 0) as total_farms,
  coalesce((select count(*) from public.harvesting_sessions s where s.farmer_id = f.id and s.session_status = 'Completed'), 0) as total_sessions,
  coalesce((select sum(s.coconut_count) from public.harvesting_sessions s where s.farmer_id = f.id and s.session_status = 'Completed'), 0) as total_coconuts,
  coalesce((select sum(s.total_amount) from public.harvesting_sessions s where s.farmer_id = f.id and s.session_status = 'Completed'), 0) as harvest_value,
  coalesce((select sum(s.paid_amount) from public.harvesting_sessions s where s.farmer_id = f.id and s.session_status = 'Completed'), 0) as total_paid,
  coalesce((select sum(s.outstanding_amount) from public.harvesting_sessions s where s.farmer_id = f.id and s.session_status = 'Completed'), 0) as outstanding_balance
from public.farmers f
left join public.brokers b on b.user_id = f.broker_id;

grant select on public.admin_dashboard_summary to authenticated;
grant select on public.broker_performance_summary to authenticated;
grant select on public.farmer_ledger_summary to authenticated;
grant execute on function public.record_payment_atomic(uuid, uuid, numeric, text, date, text, text, boolean, text) to authenticated;

-- Validation Query (Optional read-only check after executing migrations)
-- select table_name from information_schema.tables where table_schema = 'public' order by table_name;
