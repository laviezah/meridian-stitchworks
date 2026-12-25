-- 0067_support_rls_hardening.sql
-- Forward-only hardening (TEST project jzmfoirxibdlziiqsibt only). Does not modify 0065/0066.
--
-- Fixes:
--  1. job_assigned_to_me: requires ACTIVE staff profile + non-revoked operational role
--     (production/leader/manager). Support uses support_can_view_job; Admin via is_admin.
--     Rejects revoked Support and inactive staff (the generic bypass).
--  2. job_submission_versions_select_support: restricted to support role AND
--     support_can_view_job(job) AND terminal job status (was: bare has_role + terminal).
--  3. job_assignments_select_scoped: uses a definer helper so the staff_profiles RLS
--     subquery no longer blocks legitimate owners (fixes under-permission) while still
--     denying revoked/inactive.
-- production_jobs_select_scoped / workflow_events_select_scoped already call
-- job_assigned_to_me, so replacing that function updates them (no rewrite needed).

-- 1. Correct generic assignment helper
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
      AND sr.key IN ('production','leader','manager')
  );
$$;

REVOKE ALL ON FUNCTION public.job_assigned_to_me(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.job_assigned_to_me(uuid) TO authenticated, service_role;

-- 2. Support submission-version helper (definer; no production_jobs RLS gating)
CREATE OR REPLACE FUNCTION public.support_can_view_submission_version_job(p_job_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT EXISTS (
      SELECT 1 FROM public.user_role_assignments ura
      JOIN public.system_roles sr ON sr.id = ura.role_id
      WHERE ura.profile_id = auth.uid() AND sr.key = 'support' AND ura.revoked_at IS NULL
    )
    AND public.support_can_view_job(p_job_id)
    AND EXISTS (
      SELECT 1 FROM public.production_jobs pj
      WHERE pj.id = p_job_id
        AND pj.status IN ('manager_approved','published','delivered','completed')
    );
$$;

REVOKE ALL ON FUNCTION public.support_can_view_submission_version_job(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.support_can_view_submission_version_job(uuid) TO authenticated, service_role;

-- 3. Job-assignment visibility helper (active staff + non-revoked role; any role incl support)
CREATE OR REPLACE FUNCTION public.job_assignment_visible_to_me(p_job_id uuid)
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
    WHERE ja.job_id = p_job_id
      AND sp.profile_id = auth.uid()
      AND sp.status = 'active'
  );
$$;

REVOKE ALL ON FUNCTION public.job_assignment_visible_to_me(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.job_assignment_visible_to_me(uuid) TO authenticated, service_role;

-- 4. Repoint job_assignments_select_scoped to the definer helper
DROP POLICY IF EXISTS job_assignments_select_scoped ON public.job_assignments;
CREATE POLICY job_assignments_select_scoped ON public.job_assignments
  FOR SELECT TO authenticated
  USING (
    public.job_assignment_visible_to_me(job_assignments.job_id)
    OR is_admin()
    OR (job_order_account_id(job_assignments.job_id) IN (SELECT managed_account_ids()))
  );

-- 5. Restrict job_submission_versions_select_support to helper + terminal status
DROP POLICY IF EXISTS job_submission_versions_select_support ON public.job_submission_versions;
CREATE POLICY job_submission_versions_select_support ON public.job_submission_versions
  FOR SELECT TO authenticated
  USING (public.support_can_view_submission_version_job(job_submission_versions.job_id));