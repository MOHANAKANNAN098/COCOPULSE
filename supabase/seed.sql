-- ============================================================================
-- COCOPULSE — Optional Demo Seed & First Super Admin Promotion Reference
-- Run ONLY AFTER migrations 001..004 have succeeded.
-- ============================================================================

-- 1. PROMOTE YOUR FIRST SUPER ADMIN (after signing up in Supabase Auth or the COCOPULSE UI):
-- Replace 'your-admin-email@example.com' with your verified Supabase Auth account email.
--
-- update public.profiles
-- set role = 'super_admin', account_status = 'active', updated_at = now()
-- where lower(email) = lower('your-admin-email@example.com');
--
-- Verify promotion:
-- select id, full_name, email, role, account_status from public.profiles where role = 'super_admin';

-- 2. OPTIONAL DEMO NOTIFICATION (runs safely only if a super_admin exists):
insert into public.notifications (user_id, title, message, notification_type)
select
  id,
  'COCOPULSE Database Ready',
  'PostgreSQL schema, RLS policies, atomic payment RPC, and private Storage buckets are active.',
  'success'
from public.profiles
where role = 'super_admin'
and not exists (
  select 1 from public.notifications n
  where n.user_id = public.profiles.id and n.title = 'COCOPULSE Database Ready'
);
