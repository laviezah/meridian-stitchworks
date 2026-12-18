-- ============================================================
-- Meridian Stitchworks — uploader file visibility (Phase 2)
-- A customer/staff uploader must be able to see and re-parent their
-- own uploaded files (e.g. attach artwork to a quote request) through
-- RLS. Object downloads remain app-authorized (see storage.ts).
-- ============================================================

create policy stored_files_select_uploader on public.stored_files
  for select to authenticated
  using (uploaded_by = auth.uid());
