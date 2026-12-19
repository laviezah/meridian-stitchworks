-- ============================================================
-- Meridian Stitchworks — Security & identity hardening (Phase 1.1)
-- Fixes Manager client scoping in RLS, file metadata permissions,
-- staff/customer identity separation, and role reactivation.
-- ============================================================

-- A. Role reactivation: allow re-activating a revoked role (soft delete)
--    instead of a hard unique block on (profile_id, role_id).
alter table public.user_role_assignments
  drop constraint if exists user_role_assignments_profile_id_role_id_key;
create unique index if not exists user_role_assignments_active_unique
  on public.user_role_assignments (profile_id, role_id)
  where revoked_at is null;

-- B. Helpers: resolve a file's parent to its account (for RLS scoping).
create or replace function public.file_account_id(p_parent_type text, p_parent_id uuid)
returns uuid language sql stable set search_path = public, pg_temp as $$
  select case p_parent_type
    when 'quote_request' then
      (select account_id from public.quote_requests where id = p_parent_id)
    when 'quote_version' then
      (select qr.account_id
         from public.quote_versions qv
         join public.quotes q on q.id = qv.quote_id
         join public.quote_requests qr on qr.id = q.quote_request_id
        where qv.id = p_parent_id)
    when 'order' then
      (select account_id from public.orders where id = p_parent_id)
    when 'job' then
      (select o.account_id
         from public.production_jobs pj
         join public.order_items oi on oi.id = pj.order_item_id
         join public.orders o on o.id = oi.order_id
        where pj.id = p_parent_id)
    when 'partner_order' then
      (select o.account_id
         from public.partner_orders po
         join public.order_items oi on oi.id = po.order_item_id
         join public.orders o on o.id = oi.order_id
        where po.id = p_parent_id)
  end
$$;

-- C. Staff identity: granting a staff role sets the profile to a staff identity
--    and ensures a staff profile exists (server-derived; customers stay 'customer').
create or replace function public.on_staff_role_grant()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text; v_name text;
begin
  select key into v_role from public.system_roles where id = new.role_id;
  if v_role in ('admin', 'manager', 'support', 'production') then
    update public.profiles set identity_kind = 'staff' where id = new.profile_id;
    select coalesce(nullif(btrim(p.full_name), ''), p.email, 'Staff') into v_name
      from public.profiles p where p.id = new.profile_id;
    insert into public.staff_profiles(profile_id, display_name)
      values (new.profile_id, v_name)
      on conflict (profile_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists user_role_assignments_staff_identity on public.user_role_assignments;
create trigger user_role_assignments_staff_identity
  after insert on public.user_role_assignments
  for each row execute function public.on_staff_role_grant();

-- D. File metadata: uploaders may only re-parent their OWN files to a quote
--    request via a server-checked function — not arbitrary metadata updates.
create or replace function public.attach_artwork(p_file_ids uuid[], p_quote_request_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_account uuid; v_fid uuid; v_cnt int := 0;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select account_id into v_account from public.quote_requests where id = p_quote_request_id;
  if v_account is null then raise exception 'quote request not found'; end if;
  if not exists (
    select 1 from public.customer_account_memberships m
    where m.account_id = v_account and m.profile_id = v_uid) then
    raise exception 'not a member of the request account';
  end if;
  foreach v_fid in array p_file_ids loop
    update public.stored_files
      set parent_type = 'quote_request', parent_id = p_quote_request_id
      where id = v_fid and uploaded_by = v_uid;
    if found then v_cnt := v_cnt + 1; end if;
  end loop;
  return v_cnt;
end $$;
revoke all on function public.attach_artwork(uuid[], uuid) from public;
grant execute on function public.attach_artwork(uuid[], uuid) to authenticated;

drop policy if exists stored_files_update_uploader on public.stored_files;

-- E. Quote versions: manager write scoped to managed accounts.
drop policy if exists quote_versions_insert_manager_admin on public.quote_versions;
drop policy if exists quote_versions_update_manager_admin on public.quote_versions;
create policy quote_versions_insert_scoped on public.quote_versions
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.quotes q
      join public.quote_requests qr on qr.id = q.quote_request_id
      where q.id = quote_versions.quote_id
        and qr.account_id in (select managed_account_ids()))
  );
create policy quote_versions_update_scoped on public.quote_versions
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.quotes q
      join public.quote_requests qr on qr.id = q.quote_request_id
      where q.id = quote_versions.quote_id
        and qr.account_id in (select managed_account_ids()))
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.quotes q
      join public.quote_requests qr on qr.id = q.quote_request_id
      where q.id = quote_versions.quote_id
        and qr.account_id in (select managed_account_ids()))
  );

-- F. Production jobs: read limited to assigned staff + managed accounts; writes scoped.
drop policy if exists production_jobs_select_staff on public.production_jobs;
drop policy if exists production_jobs_insert_manager_admin on public.production_jobs;
drop policy if exists production_jobs_update_manager_admin on public.production_jobs;
create policy production_jobs_select_scoped on public.production_jobs
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = production_jobs.id
              and sp.profile_id = auth.uid() and ja.unassigned_at is null)
    or public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = production_jobs.order_item_id
        and o.account_id in (select managed_account_ids()))
  );
create policy production_jobs_insert_scoped on public.production_jobs
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = production_jobs.order_item_id
        and o.account_id in (select managed_account_ids()))
  );
create policy production_jobs_update_scoped on public.production_jobs
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = production_jobs.order_item_id
        and o.account_id in (select managed_account_ids()))
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = production_jobs.order_item_id
        and o.account_id in (select managed_account_ids()))
  );

-- G. Job assignments: select/writes scoped (assigned staff + managed accounts).
drop policy if exists job_assignments_select on public.job_assignments;
drop policy if exists job_assignments_insert_manager_admin on public.job_assignments;
drop policy if exists job_assignments_update_manager_admin on public.job_assignments;
create policy job_assignments_select_scoped on public.job_assignments
  for select to authenticated
  using (
    exists (select 1 from public.staff_profiles sp
            where sp.id = job_assignments.staff_profile_id and sp.profile_id = auth.uid())
    or public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_assignments.job_id
        and o.account_id in (select managed_account_ids()))
  );
create policy job_assignments_insert_scoped on public.job_assignments
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_assignments.job_id
        and o.account_id in (select managed_account_ids()))
  );
create policy job_assignments_update_scoped on public.job_assignments
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_assignments.job_id
        and o.account_id in (select managed_account_ids()))
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_assignments.job_id
        and o.account_id in (select managed_account_ids()))
  );

-- H. Job clarifications / revision requests / comments: manager read/write scoped.
drop policy if exists job_clarifications_update_manager_admin on public.job_clarifications;
drop policy if exists job_revision_requests_select on public.job_revision_requests;
drop policy if exists job_comments_select on public.job_comments;

create policy job_clarifications_update_scoped on public.job_clarifications
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_clarifications.job_id
        and o.account_id in (select managed_account_ids()))
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_clarifications.job_id
        and o.account_id in (select managed_account_ids()))
  );

create policy job_revision_requests_select_scoped on public.job_revision_requests
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = job_revision_requests.job_id
              and sp.profile_id = auth.uid() and ja.unassigned_at is null)
    or public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_revision_requests.job_id
        and o.account_id in (select managed_account_ids()))
  );

create policy job_comments_select_scoped on public.job_comments
  for select to authenticated
  using (
    exists (select 1 from public.job_assignments ja
            join public.staff_profiles sp on sp.id = ja.staff_profile_id
            where ja.job_id = job_comments.job_id
              and sp.profile_id = auth.uid() and ja.unassigned_at is null)
    or public.is_admin()
    or exists (
      select 1 from public.production_jobs pj
      join public.order_items oi on oi.id = pj.order_item_id
      join public.orders o on o.id = oi.order_id
      where pj.id = job_comments.job_id
        and o.account_id in (select managed_account_ids()))
  );

-- I. Partner orders: insert/update scoped to managed accounts (select already scoped).
drop policy if exists partner_orders_insert_manager_admin on public.partner_orders;
drop policy if exists partner_orders_update_manager_admin on public.partner_orders;
create policy partner_orders_insert_scoped on public.partner_orders
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = partner_orders.order_item_id
        and o.account_id in (select managed_account_ids()))
  );
create policy partner_orders_update_scoped on public.partner_orders
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = partner_orders.order_item_id
        and o.account_id in (select managed_account_ids()))
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = partner_orders.order_item_id
        and o.account_id in (select managed_account_ids()))
  );

-- J. Stored files: replace the broad manager/production read with scoped access.
drop policy if exists stored_files_select on public.stored_files;
create policy stored_files_select_scoped on public.stored_files
  for select to authenticated
  using (
    public.is_admin()
    or uploaded_by = auth.uid()
    or (visibility = 'customer'
        and file_account_id(parent_type, parent_id) in (
          select account_id from public.customer_account_memberships where profile_id = auth.uid()))
    or (public.has_role('manager')
        and file_account_id(parent_type, parent_id) in (select managed_account_ids()))
    or (public.has_role('production')
        and exists (
          select 1 from public.job_assignments ja
          join public.staff_profiles sp on sp.id = ja.staff_profile_id
          where ja.job_id = parent_id
            and sp.profile_id = auth.uid()
            and ja.unassigned_at is null
            and parent_type = 'job'))
  );

-- K. Trial grants: manager select scoped; manager discretionary insert on managed accounts.
drop policy if exists trial_grants_select_admin_manager on public.trial_grants;
drop policy if exists trial_grants_insert_admin on public.trial_grants;
create policy trial_grants_select_scoped on public.trial_grants
  for select to authenticated
  using (public.is_admin() or account_id in (select managed_account_ids()));
create policy trial_grants_insert_manager_admin on public.trial_grants
  for insert to authenticated
  with check (
    public.is_admin()
    or (public.has_role('manager')
        and grant_type = 'discretionary'
        and account_id in (select managed_account_ids()))
  );
