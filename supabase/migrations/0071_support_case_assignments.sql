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

comment on table public.support_case_assignments is
  'Explicit Support case assignments: staff profiled assigned to production jobs.
   Separate from job_assignments (assignment_role leader/designer, production workflow).
   A Designer job assignment is NOT a Support case assignment.';

comment on column public.support_case_assignments.status is
  'active | inactive | revoked — tracks assignment lifecycle. unassigned_at/null
   means still active per this assignment.';