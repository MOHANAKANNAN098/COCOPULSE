-- ============================================================================
-- COCOPULSE — Migration 003: Private Supabase Storage Buckets & Policies
-- Path convention: <broker_uuid>/<entity_or_session>/<filename>
-- Brokers can only access their own folder prefix; Super Admin can access all.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('farmer-photos', 'farmer-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('farm-photos', 'farm-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('coconut-detection-images', 'coconut-detection-images', false, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
  ('harvest-verification', 'harvest-verification', false, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
  ('receipts', 'receipts', false, 10485760, array['application/pdf']),
  ('reports', 'reports', false, 20971520, array['application/pdf', 'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  ('documents', 'documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'text/csv'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS Policies (prefix = broker's auth.uid() or Super Admin)
drop policy if exists "cocopulse_storage_select" on storage.objects;
create policy "cocopulse_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id in (
      'farmer-photos', 'farm-photos', 'coconut-detection-images',
      'harvest-verification', 'receipts', 'reports', 'documents'
    )
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "cocopulse_storage_insert" on storage.objects;
create policy "cocopulse_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in (
      'farmer-photos', 'farm-photos', 'coconut-detection-images',
      'harvest-verification', 'receipts', 'reports', 'documents'
    )
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "cocopulse_storage_delete" on storage.objects;
create policy "cocopulse_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in (
      'farmer-photos', 'farm-photos', 'coconut-detection-images',
      'harvest-verification', 'receipts', 'reports', 'documents'
    )
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );
