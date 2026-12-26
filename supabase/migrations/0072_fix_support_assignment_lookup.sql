-- 0072_fix_support_assignment_lookup.sql
-- Forward-only fix: support_assigned_to_job() now joins through staff_profiles
-- to compare profile_id (auth UID) instead of directly comparing staff_profiles.id.
-- Also retains the active Support role requirement via user_role_assignments +
-- system_roles (key='support') so a revoked/inactive Support role still denies.
-- Introduced in 0071 which had a bug: it compared staff_profile_id directly to
-- auth.uid() without the join, and dropped the role check.
-- TEST project jzmfoirxibdlziiqsibt only.

create or replace function public.support_assigned_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.support_case_assignments sco
    join public.staff_profiles sp on sp.id = sco.staff_profile_id
    join public.user_role_assignments ura on ura.profile_id = sp.profile_id and ura.revoked_at is null
    join public.system_roles sr on sr.id = ura.role_id and sr.key = 'support'
    where sco.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and sco.unassigned_at is null
      and sco.status = 'active'
      and sp.status = 'active'
  );
$$;

revoke all on function public.support_assigned_to_job(uuid) from public, anon;
grant execute on function public.support_assigned_to_job(uuid) to authenticated, service_role;
