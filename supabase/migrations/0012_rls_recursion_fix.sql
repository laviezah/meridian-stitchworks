-- ============================================================
-- Meridian Stitchworks — RLS recursion fix (Phase 1.3)
-- The scoped production_jobs / job_assignments policies referenced each
-- other (production_jobs -> job_assignments -> production_jobs), causing
-- "infinite recursion detected in policy". Resolve both relationships with
-- SECURITY DEFINER helpers (which bypass RLS on the underlying rows) so the
-- policies no longer call back into each other.
-- ============================================================

-- Does the current user have an active assignment on this job?
create or replace function public.job_assigned_to_me(p_job_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.unassigned_at is null
  );
$$;

-- The customer account a job belongs to (via its order item / order).
create or replace function public.job_order_account_id(p_job_id uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select o.account_id
  from public.production_jobs pj
  join public.order_items oi on oi.id = pj.order_item_id
  join public.orders o on o.id = oi.order_id
  where pj.id = p_job_id
  limit 1;
$$;

-- production_jobs read: assigned to me OR admin OR a managed account.
drop policy if exists production_jobs_select_scoped on public.production_jobs;
create policy production_jobs_select_scoped on public.production_jobs
  for select to authenticated
  using (
    public.job_assigned_to_me(production_jobs.id)
    or public.is_admin()
    or public.job_order_account_id(production_jobs.id) in (select managed_account_ids())
  );

-- job_assignments read: my own staff rows OR admin OR managed account's jobs.
drop policy if exists job_assignments_select_scoped on public.job_assignments;
create policy job_assignments_select_scoped on public.job_assignments
  for select to authenticated
  using (
    exists (select 1 from public.staff_profiles sp
            where sp.id = job_assignments.staff_profile_id
              and sp.profile_id = auth.uid())
    or public.is_admin()
    or public.job_order_account_id(job_assignments.job_id) in (select managed_account_ids())
  );

-- Also remove the mutual reference from the job_assignments write policies
-- (they probed production_jobs, which now resolves via the helper-free
-- production policies, but keep them on the helper for clarity/safety).
drop policy if exists job_assignments_insert_scoped on public.job_assignments;
drop policy if exists job_assignments_update_scoped on public.job_assignments;
create policy job_assignments_insert_scoped on public.job_assignments
  for insert to authenticated
  with check (
    public.is_admin()
    or public.job_order_account_id(job_assignments.job_id) in (select managed_account_ids())
  );
create policy job_assignments_update_scoped on public.job_assignments
  for update to authenticated
  using (public.is_admin()
         or public.job_order_account_id(job_assignments.job_id) in (select managed_account_ids()))
  with check (public.is_admin()
         or public.job_order_account_id(job_assignments.job_id) in (select managed_account_ids()));
