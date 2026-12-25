-- 0062_job_revision_requests_rls_fix.sql
-- The previous job_revision_requests_select_scoped policy compared
-- job_revision_requests.order_id directly with customer_account_memberships.account_id
-- (and manager_client_assignments.account_id). That compares an Order id with an
-- Account id, so it granted/restricted the wrong rows.
--
-- Correct path: job_revision_requests.order_id -> orders.id -> orders.account_id,
-- then match that account to the customer's memberships or the manager's active
-- client assignments. This preserves the intended customer/manager visibility
-- without cross-type id comparisons.
drop policy if exists job_revision_requests_select_scoped on public.job_revision_requests;

create policy job_revision_requests_select_scoped on public.job_revision_requests
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.orders o
      join public.customer_account_memberships cam
        on cam.account_id = o.account_id
      where o.id = job_revision_requests.order_id
        and cam.profile_id = auth.uid()
    )
    or exists (
      select 1
      from public.orders o
      join public.manager_client_assignments mca
        on mca.account_id = o.account_id
       and mca.status = 'active'
      where o.id = job_revision_requests.order_id
        and mca.manager_profile_id = auth.uid()
    )
  );

revoke insert, update, delete on public.job_revision_requests from authenticated, anon;
grant select on public.job_revision_requests to authenticated;