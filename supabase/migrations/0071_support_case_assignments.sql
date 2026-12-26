-- 0071_support_case_assignments.sql
-- Forward-only: introduces explicit Support case assignment mechanism.
-- Does not modify 0070 or earlier migrations; adds new table and updates
-- support_assigned_to_job() to use the explicit model.
-- TEST project jzmfoirxibdlziiqsibt only.

-- ── 1. Explicit Support case assignments table ──────────────────────────--
-- Stores which staff profiles are explicitly assigned as Support to which
-- production jobs. Separate from job_assignments (assignment_role CHECK:
-- leader/designer only, for production workflow) so that a Designer assignment
-- is never treated as a Support case assignment.
create table if not exists public.support_case_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.production_jobs(id) on delete cascade,
  staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  unassigned_at timestamptz,
  unassigned_reason text,
  status text not null default 'active'
  check (status in ('active','inactive','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index for fast lookup by job and staff
create index if not exists idx_support_case_job_staff
  on public.support_case_assignments (job_id, staff_profile_id);
create index if not exists idx_support_case_status
  on public.support_case_assignments (status);

-- ── 2. Revoke old support auth from public/anon; grant to authenticated ────
revoke all on function public.support_assigned_to_job(uuid) from public, anon;
grant execute on function public.support_assigned_to_job(uuid) to authenticated, service_role;

-- ── 3. Update support_assigned_to_job() to use explicit Support assignment ─
-- Now checks the dedicated support_case_assignments table rather than
-- inferring Support role from system_roles.key via user_role_assignments.
-- job_assignments (assignment_role leader/designer) are unaffected.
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
    where sco.job_id = p_job_id
      and sco.staff_profile_id = auth.uid()
      and sco.unassigned_at is null
      and sco.status = 'active'
  );
$$;

-- ── 4. Grant execution on the updated function ───────────────────────────
revoke all on function public.support_assigned_to_job(uuid) from public, anon;
grant execute on function public.support_assigned_to_job(uuid) to authenticated, service_role;

-- ── 4. Strengthen is_assigned_manager_for_account() to require active Manager role ─
-- Requires: (a) active Manager role assignment via user_role_assignments + system_roles key='manager',
--          (b) a valid active manager-client assignment for the relevant account,
--          and the authenticated user must match both.
create or replace function public.is_assigned_manager_for_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.manager_client_assignments mca
    join public.user_role_assignments ura
      on ura.profile_id = mca.manager_profile_id
      and ura.revoked_at is null
    join public.system_roles sr
      on sr.id = ura.role_id
      and sr.key = 'manager'
    where mca.account_id = p_account_id
      and mca.manager_profile_id = auth.uid()
      and mca.status = 'active'
  );
$$;

revoke all on function public.is_assigned_manager_for_account(uuid) from public, anon;
grant execute on function public.is_assigned_manager_for_account(uuid) to authenticated, service_role;

comment on function public.is_assigned_manager_for_account(uuid) is
  'True only when the authenticated user holds an active Manager role AND has an active manager-client assignment for the specified account.';

-- ── 5. Grant execution on the updated helper ───────────────────────────────
revoke all on function public.is_assigned_manager_for_account(uuid) from public, anon;
grant execute on function public.is_assigned_manager_for_account(uuid) to authenticated, service_role;