-- 0061_support_job_read.sql
-- Support needs to read the production queue for oversight (publish/deliver).
-- Without this policy the support queue returned an empty list and job detail
-- returned 403, so support could not discover work to publish or deliver.
drop policy if exists production_jobs_select_support on public.production_jobs;

create policy production_jobs_select_support on public.production_jobs
  for select to authenticated
  using (has_role('support'::text));