-- 0066_support_role_enforced_helper.sql
-- 0065's helper scoped *which jobs* Support may see, but the policy was
-- TO authenticated and the helper did not verify the caller actually holds the
-- Support role — so any authenticated role (e.g. a customer or designer) could
-- call support_can_view_job() and read assigned/published jobs it should not
-- see. This forward-only migration makes the Support role mandatory inside the
-- helper. SECURITY DEFINER remains locked to public/pg_temp, uses fully
-- qualified tables, and keeps execute to authenticated only.

create or replace function public.support_can_view_job(p_job_id uuid)
returns boolean
language sql
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_role_assignments ura
    join public.system_roles sr on sr.id = ura.role_id
    where ura.profile_id = auth.uid()
      and sr.key = 'support'
      and ura.revoked_at is null
  )
  and (
    exists (
      select 1
      from public.job_assignments ja
      join public.staff_profiles sp on sp.id = ja.staff_profile_id
      where ja.job_id = p_job_id
        and sp.profile_id = auth.uid()
        and ja.unassigned_at is null
        and sp.status = 'active'
    )
    or exists (
      select 1 from public.workflow_events we
      where we.entity_type = 'production_job'
        and we.entity_id = p_job_id
        and we.event_type in ('job.published', 'job.delivered')
        and we.actor_profile_id = auth.uid()
    )
  );
$$;

revoke all on function public.support_can_view_job(uuid) from public, anon;
grant execute on function public.support_can_view_job(uuid) to authenticated;