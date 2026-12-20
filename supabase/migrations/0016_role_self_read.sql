-- 0016: self-read policy for role assignments.
--
-- getSession() resolves the caller's roles by reading user_role_assignments
-- with the user's own (RLS-restricted) client. Previously only an admin-all
-- select policy existed, so a staff user could not read their own roles and
-- staff routes (Manager queue / review) returned 403 over HTTP even though the
-- data was correct. Add the least-privilege self-read policy so roles resolve
-- under RLS. No data changes.
--
-- Forward-only correction. Apply to the test/dev database (the same one the
-- existing suites use); do not apply to production without explicit authorization.

drop policy if exists user_role_assignments_self_select on public.user_role_assignments;
create policy user_role_assignments_self_select on public.user_role_assignments
  for select to authenticated
  using (profile_id = auth.uid());
