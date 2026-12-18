-- ============================================================
-- Meridian Stitchworks — Storage, seed roles (Phase 1)
-- ============================================================

-- Private bucket for all artwork, work, proofs and handoffs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'meridian-files',
  'meridian-files',
  false,
  25 * 1024 * 1024,
  array['image/jpeg','image/png','image/webp','application/pdf','application/zip','text/plain','application/octet-stream']
)
on conflict (id) do update set public = false, file_size_limit = 25 * 1024 * 1024;

-- Storage policies: access is decided by the app via signed, short-lived
-- grants and by stored_files.visibility. Authenticated staff/managers can
-- list their permitted objects; customers only read objects they are
-- granted through a signed URL (handled at the app layer, not raw storage).
create policy meridian_files_authenticated_read on storage.objects
  for select to authenticated
  using (bucket_id = 'meridian-files');

create policy meridian_files_service_write on storage.objects
  for all to service_role
  using (bucket_id = 'meridian-files')
  with check (bucket_id = 'meridian-files');

-- ------------------------------------------------------------
-- Seed trusted system roles (server records only).
-- ------------------------------------------------------------
insert into public.system_roles (key, label) values
  ('admin', 'Administrator / Owner'),
  ('manager', 'Manager'),
  ('support', 'Support / Quote Staff'),
  ('production', 'Production / Digitizer')
on conflict (key) do update set label = excluded.label;

-- Note: the first Admin account is provisioned by an Admin-only server
-- operation after signup (never by a public signup). See implementation-plan
-- Phase 1 exit gate: "controlled initial Admin provisioning".
