-- ============================================================
-- Meridian Stitchworks — Storage hardening (Phase 1)
-- Private bucket: no direct authenticated/anonymous object access.
-- All object access goes through the app layer: authorize the
-- caller against stored_files visibility + parent, then return a
-- short-lived signed URL (service-role). See security.md and the
-- supabase-app-integration procedure step 6.
-- ============================================================

-- Remove the coarse "any authenticated user can read the bucket" policy.
drop policy if exists meridian_files_authenticated_read on storage.objects;

-- Ensure writes are service-role only (uploads validated server-side).
-- (Existing service write policy from 0002 is retained; re-assert here.)
drop policy if exists meridian_files_service_write on storage.objects;
create policy meridian_files_service_write on storage.objects
  for all to service_role
  using (bucket_id = 'meridian-files')
  with check (bucket_id = 'meridian-files');

-- There is deliberately no policy for anon or authenticated on storage.objects:
-- they cannot read or write objects directly. The app issues signed URLs.
