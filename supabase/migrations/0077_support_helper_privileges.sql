-- 0077_support_helper_privileges.sql
-- Forward-only: hardens support_own_active_staff_profile_ids() execute privileges.
-- 0075 granted EXECUTE to anon via the default ACL. Revoke from PUBLIC and anon
-- explicitly; grant only to authenticated and service_role. Verify with
-- has_function_privilege(). Keeps RLS on support_case_assignments intact.
-- TEST project jzmfoirxibdlziiqsibt only.

-- Revoke from PUBLIC and anon (the default ACL had anon=X/postgres).
revoke execute on function public.support_own_active_staff_profile_ids() from public;
revoke execute on function public.support_own_active_staff_profile_ids() from anon;

-- Grant only the required roles.
revoke execute on function public.support_own_active_staff_profile_ids() from authenticated;
grant execute on function public.support_own_active_staff_profile_ids() to authenticated;
revoke execute on function public.support_own_active_staff_profile_ids() from service_role;
grant execute on function public.support_own_active_staff_profile_ids() to service_role;

comment on function public.support_own_active_staff_profile_ids() is
  'SECURITY DEFINER helper: returns staff_profiles.id for the authenticated user''s
   active Support staff profile(s). EXECUTE granted only to authenticated and
   service_role (not anon/PUBLIC). Used by the RLS SELECT policy on
   support_case_assignments to bypass RLS on the lookup tables.';