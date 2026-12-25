-- 0060_leader_staff_profile_read.sql
-- Leaders must be able to resolve their own staff profile (queue scoping and
-- their assignment rows). The existing staff_profiles SELECT policy covered
-- production/admin/manager but not leader, which returned an empty Leader
-- queue and made the production workspace redirect back to login.
drop policy if exists staff_profiles_select_self_leader on public.staff_profiles;

create policy staff_profiles_select_self_leader on public.staff_profiles
  for select to authenticated
  using (
    has_role('leader'::text)
    and profile_id = auth.uid()
  );