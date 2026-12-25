-- 0068_support_rls_hardening_gaps.sql
-- Forward-only hardening gaps from 0067 (TEST project jzmfoirxibdlziiqsibt only).
-- Does not modify 0067 source. Does not use db push / ledger repair.
--
-- Fixes:
--  1. job_assigned_to_me: restore ja.unassigned_at IS NULL so a previously-assigned but
--     now-unassigned Production/Leader/Manager cannot access the job via the helper
--     (production_jobs / workflow_events / job_submission_versions scoped policies).
--  2. Replace the broad job_assignment_visible_to_me(job_id) (which authorized EVERY row
--     for a job once the caller had any assignment) with a row-specific helper
--     job_assignment_row_visible_to_me(staff_profile_id, job_id) that evaluates the ACTUAL
--     row's staff_profile_id and requires it to be the caller's own active staff profile
--     with a non-revoked role. Never exposes another employee's row.
--     (Own historical assignment visibility is preserved per review #3; revoked/inactive
--     are denied via active-status + non-revoked checks.)

-- 1. Restore unassigned_at in the job helper
CREATE OR REPLACE FUNCTION public.job_assigned_to_me(p_job_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.job_assignments ja
    JOIN public.staff_profiles sp ON sp.id = ja.staff_profile_id
    JOIN public.user_role_assignments ura ON ura.profile_id = sp.profile_id AND ura.revoked_at IS NULL
    JOIN public.system_roles sr ON sr.id = ura.role_id
    WHERE ja.job_id = p_job_id
      AND sp.profile_id = auth.uid()
      AND sp.status = 'active'
      AND ja.unassigned_at IS NULL
      AND sr.key IN ('production','leader','manager')
  );
$$;

REVOKE ALL ON FUNCTION public.job_assigned_to_me(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.job_assigned_to_me(uuid) TO authenticated, service_role;

-- 2. Row-specific assignment visibility (replaces broad job_id-based helper)
CREATE OR REPLACE FUNCTION public.job_assignment_row_visible_to_me(p_staff_profile_id uuid, p_job_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.job_assignments ja
    JOIN public.staff_profiles sp ON sp.id = ja.staff_profile_id
    JOIN public.user_role_assignments ura ON ura.profile_id = sp.profile_id AND ura.revoked_at IS NULL
    WHERE ja.staff_profile_id = p_staff_profile_id
      AND ja.job_id = p_job_id
      AND sp.profile_id = auth.uid()
      AND sp.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.job_assignment_row_visible_to_me(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.job_assignment_row_visible_to_me(uuid, uuid) TO authenticated, service_role;

-- 3. Repoint job_assignments_select_scoped to the row-specific helper (evaluates actual row)
DROP POLICY IF EXISTS job_assignments_select_scoped ON public.job_assignments;
CREATE POLICY job_assignments_select_scoped ON public.job_assignments
  FOR SELECT TO authenticated
  USING (
    public.job_assignment_row_visible_to_me(job_assignments.staff_profile_id, job_assignments.job_id)
    OR is_admin()
    OR (job_order_account_id(job_assignments.job_id) IN (SELECT managed_account_ids()))
  );

-- 4. Drop the now-unused broad helper (no longer referenced; avoids lingering broad helper)
DROP FUNCTION IF EXISTS public.job_assignment_visible_to_me(uuid);