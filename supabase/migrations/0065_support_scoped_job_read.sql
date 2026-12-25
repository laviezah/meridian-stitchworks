-- 0065_support_scoped_job_read.sql
-- 0061 granted Support an UNRESTRICTED SELECT on production_jobs
-- (using has_role('support')), allowing every Support user to read all jobs via
-- the Data API. That violates the approved model: Support sees only (a) jobs
-- actively assigned to its own active staff profile and (b) jobs it personally
-- published/delivered via its own workflow events. Not other users' jobs.
--
-- This forward-only migration replaces the unrestricted policy with a scoped one
-- backed by a narrowly scoped helper. The helper is SECURITY DEFINER but has a
-- locked search_path, no grants to public/anon, and uses auth.uid() for identity.
-- It does not widen any other role's access.

create or replace function public.support_can_view_job(p_job_id uuid)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.unassigned_at is null
      and sp.status = 'active'
  )
  or exists (
    select 1
    from public.workflow_events we
    where we.entity_type = 'production_job'
      and we.entity_id = p_job_id
      and we.event_type in ('job.published', 'job.delivered')
      and we.actor_profile_id = auth.uid()
  );
$$;

revoke all on function public.support_can_view_job(uuid) from public, anon;
grant execute on function public.support_can_view_job(uuid) to authenticated;

drop policy if exists production_jobs_select_support on public.production_jobs;

create policy production_jobs_select_support on public.production_jobs
  for select to authenticated
  using (public.support_can_view_job(id));