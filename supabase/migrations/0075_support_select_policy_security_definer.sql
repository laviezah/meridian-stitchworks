-- 0075_support_select_policy_security_definer.sql
-- Forward-only: fixes the support_case_assignments SELECT policy so its subquery
-- does not get filtered by RLS on staff_profiles / user_role_assignments / system_roles
-- (which have RLS enabled). Adds a SECURITY DEFINER helper that returns the current
-- user's active Support staff-profile ids, and rewrites the policy to use it.
-- Keeps RLS enabled, anon revoked, authenticated read-only. TEST project only.

-- ── 1. SECURITY DEFINER helper: current user's active Support staff-profile ids ──
create or replace function public.support_own_active_staff_profile_ids()
 returns uuid[]
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $$
  select coalesce(array_agg(distinct sp.id), array[]::uuid[])
  from public.staff_profiles sp
  join public.user_role_assignments ura on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr on sr.id = ura.role_id and sr.key = 'support'
  where sp.profile_id = auth.uid()
    and sp.status = 'active';
$$;

revoke execute on function public.support_own_active_staff_profile_ids() from public;
grant execute on function public.support_own_active_staff_profile_ids() to authenticated;
grant execute on function public.support_own_active_staff_profile_ids() to service_role;

comment on function public.support_own_active_staff_profile_ids() is
  'SECURITY DEFINER helper: returns staff_profiles.id for the authenticated user''s
   active Support staff profile(s). Used by the RLS SELECT policy on
   support_case_assignments to avoid RLS filtering on the lookup tables.';

-- ── 2. Replace the SELECT policy to use the SECURITY DEFINER helper ─────────
drop policy if exists support_case_assignments_select_own on public.support_case_assignments;

create policy support_case_assignments_select_own on public.support_case_assignments
  for select
  to authenticated
  using (
    staff_profile_id = any (public.support_own_active_staff_profile_ids())
    and status = 'active'
    and unassigned_at is null
  );

comment on policy support_case_assignments_select_own on public.support_case_assignments is
  'Authenticated SELECT: own active Support assignment only. Uses SECURITY DEFINER
   helper support_own_active_staff_profile_ids() to bypass RLS on staff_profiles/
   user_role_assignments/system_roles. Requires active Support role, active staff
   profile, assignment status=''active'', unassigned_at IS NULL. No write policies.';