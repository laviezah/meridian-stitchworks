-- 0073_support_case_assignments_rls.sql
-- Forward-only: enables RLS on support_case_assignments and restricts access.
-- The table previously had RLS disabled and full privileges for anon/authenticated,
-- which allowed any authenticated user to create/alter/revoke Support assignments
-- and thereby satisfy the publication authorization check. This is a release
-- blocker. Fix: enable RLS, revoke anon entirely, restrict authenticated to
-- read-only access to their own assignments. Assignment mutations (create/revoke)
-- remain unavailable until the authorized assigner is settled (Owner decision).
-- TEST project jzmfoirxibdlziiqsibt only.

-- ── 1. Enable RLS on support_case_assignments ────────────────────────────
alter table public.support_case_assignments enable row level security;

-- ── 2. Revoke all privileges from anon (no anonymous access whatsoever) ────
revoke all on public.support_case_assignments from anon;

-- ── 3. Revoke all from authenticated, then grant explicit read-only own ────
-- First revoke the blanket grants that existed before RLS was enabled
revoke all on public.support_case_assignments from authenticated;

-- Grant SELECT to authenticated so users can read their own assignments.
-- (Row-level filtering via the policy below.)
grant select on public.support_case_assignments to authenticated;

-- Grant SELECT to service_role (trusted server-side access for admin/back-office)
grant select on public.support_case_assignments to service_role;

-- ── 4. Policies: authenticated can only read their own active assignments ──
create policy support_case_assignments_select_own on public.support_case_assignments
  for select
  to authenticated
  using (
    staff_profile_id in (
      select sp.id
      from public.staff_profiles sp
      where sp.profile_id = auth.uid()
        and sp.status = 'active'
    )
  );

-- service_role has full access via grant (server-side trusted)
-- No INSERT/UPDATE/DELETE policies for authenticated — mutations are unavailable
-- until the authorized assigner is settled (Owner decision required).

-- ── 5. Verify: no write policies should exist for authenticated ────────────
-- (By design: authenticated has SELECT only. Any INSERT/UPDATE/DELETE attempt
--  through the API/RLS will be denied. The SECURITY DEFINER RPCs that read
--  this table run as postgres/owner and bypass RLS, which is correct.)

comment on table public.support_case_assignments is
  'Explicit Support case assignments. RLS enabled: authenticated users can SELECT
   only their own active assignments. No INSERT/UPDATE/DELETE for authenticated
   (assignment management requires an authorized assigner — Owner decision pending).
   service_role retains full access for trusted server-side operations.';