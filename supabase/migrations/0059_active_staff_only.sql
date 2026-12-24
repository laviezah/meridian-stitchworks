-- 0059_active_staff_only.sql
-- Inactive/revoked staff must not be able to submit or lead reviews, even if
-- an assignment row still exists.
create or replace function public.job_is_designer(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.assignment_role = 'designer'
      and ja.unassigned_at is null
      and sp.status = 'active'
  );
$$;

create or replace function public.job_is_leader(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.assignment_role = 'leader'
      and ja.unassigned_at is null
      and sp.status = 'active'
  );
$$;

revoke all on function public.job_is_designer(uuid) from public, anon;
grant execute on function public.job_is_designer(uuid) to authenticated, service_role;
revoke all on function public.job_is_leader(uuid) from public, anon;
grant execute on function public.job_is_leader(uuid) to authenticated, service_role;
