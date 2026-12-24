-- 0049_production_file_and_support_visibility.sql
-- Staff assigned to a job can read its submission working files; Support can
-- work the approved/published queue. Customer visibility remains limited to
-- files explicitly published with visibility='customer'.

drop policy if exists stored_files_select_job_submission_staff on public.stored_files;
create policy stored_files_select_job_submission_staff on public.stored_files
  for select to authenticated
  using (
    (
      public.has_role('production') or public.has_role('leader')
    )
    and stored_files.parent_type = 'job_submission'
    and exists (
      select 1
      from public.job_submission_versions v
      join public.job_assignments ja
        on ja.job_id = v.job_id and ja.unassigned_at is null
      join public.staff_profiles sp
        on sp.id = ja.staff_profile_id
      where v.id = stored_files.parent_id
        and sp.profile_id = auth.uid()
    )
  );

drop policy if exists production_jobs_select_support on public.production_jobs;
create policy production_jobs_select_support on public.production_jobs
  for select to authenticated
  using (
    public.has_role('support')
    and status in ('manager_approved','published','delivered','completed')
  );

drop policy if exists job_submission_versions_select_support on public.job_submission_versions;
create policy job_submission_versions_select_support on public.job_submission_versions
  for select to authenticated
  using (
    public.has_role('support')
    and exists (
      select 1 from public.production_jobs pj
      where pj.id = job_submission_versions.job_id
        and pj.status in ('manager_approved','published','delivered','completed')
    )
  );