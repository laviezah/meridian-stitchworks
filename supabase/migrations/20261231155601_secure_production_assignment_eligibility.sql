-- 20261231155601_secure_production_assignment_eligibility.sql
-- Enforce trusted operational roles and job-specific skills at the canonical
-- assignment boundary. The roster is scoped to one job and assignment role.
-- Existing job_assignments, staff_profiles, system_roles, staff_skills and RPC
-- remain the single source of truth.

create or replace function public.job_is_leader(p_job_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    join public.user_role_assignments ura on ura.profile_id = sp.profile_id
    join public.system_roles sr on sr.id = ura.role_id and sr.key = 'leader'
    where ja.job_id = p_job_id and sp.profile_id = auth.uid()
      and sp.status = 'active' and ura.revoked_at is null
      and ja.assignment_role = 'leader' and ja.unassigned_at is null
  );
$$;

create or replace function public.job_is_designer(p_job_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    join public.user_role_assignments ura on ura.profile_id = sp.profile_id
    join public.system_roles sr on sr.id = ura.role_id and sr.key = 'production'
    where ja.job_id = p_job_id and sp.profile_id = auth.uid()
      and sp.status = 'active' and ura.revoked_at is null
      and ja.assignment_role = 'designer' and ja.unassigned_at is null
  );
$$;

revoke all on function public.job_is_designer(uuid) from public, anon;
grant execute on function public.job_is_designer(uuid) to authenticated, service_role;
revoke all on function public.job_is_leader(uuid) from public, anon;
grant execute on function public.job_is_leader(uuid) to authenticated, service_role;

create or replace function public.assign_production_job(
  p_job_id uuid, p_staff_profile_id uuid, p_assignment_role text
)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
  v_job public.production_jobs;
  v_account uuid;
  v_existing public.job_assignments;
  v_required_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_assignment_role is null or p_assignment_role not in ('leader','designer') then
    raise exception 'Invalid assignment role.' using errcode = '22023';
  end if;
  if p_staff_profile_id is null then
    raise exception 'Choose a staff member.' using errcode = '22023';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  v_account := public.job_order_account_id(p_job_id);

  -- Preserve the responsibility chain: Manager -> Leader -> Designer.
  if not (
    public.is_admin()
    or (p_assignment_role = 'leader' and public.is_manager_for_account(v_account))
    or (p_assignment_role = 'designer' and public.job_is_leader(p_job_id))
  ) then
    raise exception 'You are not permitted to make this assignment.' using errcode = '42501';
  end if;
  if p_assignment_role = 'designer' and not public.job_is_leader(p_job_id) then
    raise exception 'Assign a Leader to the job before assigning a Designer.' using errcode = '22023';
  end if;

  v_required_role := case p_assignment_role
    when 'leader' then 'leader'
    when 'designer' then 'production'
  end;

  -- Validate the target against active staff state and trusted, non-revoked role.
  if not exists (
    select 1 from public.staff_profiles sp
    join public.user_role_assignments ura on ura.profile_id = sp.profile_id
    join public.system_roles sr on sr.id = ura.role_id
    where sp.id = p_staff_profile_id and sp.status = 'active'
      and sp.profile_id is not null and sr.key = v_required_role
      and ura.revoked_at is null
  ) then
    raise exception 'The selected staff member is not active or does not hold the required operational role.' using errcode = '22023';
  end if;

  -- The selected Designer must have the active skill matching this job type.
  if p_assignment_role = 'designer' and not exists (
    select 1 from public.staff_skills ss
    where ss.staff_profile_id = p_staff_profile_id
      and ss.skill = v_job.job_type and ss.is_active
  ) then
    raise exception 'The selected Designer does not have the required active skill for this job.' using errcode = '22023';
  end if;

  select * into v_existing from public.job_assignments
  where job_id = p_job_id and staff_profile_id = p_staff_profile_id
    and assignment_role = p_assignment_role and unassigned_at is null
  limit 1;
  if found then
    return jsonb_build_object('assignment_id', v_existing.id, 'status', 'existing',
      'job_status', v_job.status);
  end if;

  insert into public.job_assignments (job_id, staff_profile_id, assigned_by, assignment_role)
  values (p_job_id, p_staff_profile_id, auth.uid(), p_assignment_role)
  returning * into v_existing;

  update public.production_jobs
     set status = case when status = 'queued' then 'assigned' else status end,
         updated_at = now()
   where id = p_job_id;

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.assigned', 'assign', auth.uid(), 'staff',
     'job.assigned:' || p_job_id::text || ':' || p_staff_profile_id::text || ':' || p_assignment_role,
     jsonb_build_object('assignment_role', p_assignment_role, 'staff_profile_id', p_staff_profile_id))
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('assignment_id', v_existing.id, 'status', 'assigned',
    'job_status', (select status from public.production_jobs where id = p_job_id));
end;
$$;

-- Replace the unscoped no-argument roster with a job/role-scoped roster.
drop function if exists public.production_roster();
create function public.production_roster(p_job_id uuid, p_assignment_role text)
returns table (staff_profile_id uuid, display_name text, profile_id uuid)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_job public.production_jobs;
  v_account uuid;
  v_required_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_assignment_role is null or p_assignment_role not in ('leader','designer') then
    raise exception 'Invalid assignment role.' using errcode = '22023';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  v_account := public.job_order_account_id(p_job_id);

  if not (
    public.is_admin()
    or (p_assignment_role = 'leader' and public.is_manager_for_account(v_account))
    or (p_assignment_role = 'designer' and public.job_is_leader(p_job_id))
  ) then
    raise exception 'You are not permitted to view eligible assignees for this job.' using errcode = '42501';
  end if;
  if p_assignment_role = 'designer' and not public.job_is_leader(p_job_id) then
    raise exception 'Only the assigned Leader can select a Designer.' using errcode = '42501';
  end if;

  v_required_role := case p_assignment_role
    when 'leader' then 'leader'
    when 'designer' then 'production'
  end;

  return query
  select sp.id, sp.display_name, sp.profile_id
  from public.staff_profiles sp
  where sp.status = 'active'
    and exists (
      select 1 from public.user_role_assignments ura
      join public.system_roles sr on sr.id = ura.role_id
      where ura.profile_id = sp.profile_id and sr.key = v_required_role
        and ura.revoked_at is null
    )
    and (
      p_assignment_role = 'leader'
      or exists (
        select 1 from public.staff_skills ss
        where ss.staff_profile_id = sp.id
          and ss.skill = v_job.job_type and ss.is_active
      )
    )
  order by sp.display_name;
end;
$$;

revoke all on function public.production_roster(uuid,text) from public, anon;
grant execute on function public.production_roster(uuid,text) to authenticated, service_role;

comment on function public.assign_production_job(uuid,uuid,text) is
  'Canonical Manager-to-Leader / Leader-to-Designer assignment. Validates active staff, trusted operational role, and the Designer skill required by the job type.';
comment on function public.production_roster(uuid,text) is
  'Returns only active, trusted-role assignees eligible for the given job and assignment role.';
