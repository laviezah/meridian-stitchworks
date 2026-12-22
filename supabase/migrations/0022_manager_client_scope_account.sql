-- Forward-only: let Managers read the customer accounts they are actively
-- assigned to (primary or cover), so the Manager workspace can list assigned
-- clients. Customers still see only their own memberships; admins see all.
-- managed_account_ids() returns only accounts with an ACTIVE assignment for
-- auth.uid(), so this does not over-permit (unassigned accounts stay hidden,
-- and non-manager customers get an empty list).
--
-- Relates to: implementation-plan.md Phase 1 ("Manager RLS checks an active
-- assignment on every customer-owned table"); security.md:99; platform-spec G3/M1.

drop policy if exists customer_accounts_select_member on public.customer_accounts;
create policy customer_accounts_select_member on public.customer_accounts
  for select to authenticated
  using (
    exists (
      select 1 from public.customer_account_memberships m
      where m.account_id = customer_accounts.id and m.profile_id = auth.uid()
    )
    or id in (select managed_account_ids())
    or public.is_admin()
  );
