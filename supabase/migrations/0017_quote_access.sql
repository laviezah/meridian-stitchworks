-- 0017: quote / order access helpers + RLS policies (Manager quote workflow).
--
-- Forward-only. Applies to the test/dev database (the same one the existing
-- suites use). No data changes.
--
-- Access model:
--   * Customer: sees the quote/order for requests they submitted (their account).
--   * Manager: sees/manages quotes for accounts they actively manage.
--   * Admin: everything.
-- Helpers are SECURITY DEFINER so policies do not recurse.

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.user_role_assignments ura
    join public.system_roles sr on sr.id = ura.role_id
    where ura.profile_id = auth.uid() and sr.key = 'admin' and ura.revoked_at is null
  )
$$;

create or replace function public.account_manageable(p_account uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or exists (
    select 1 from public.manager_client_assignments mca
    where mca.account_id = p_account and mca.status = 'active' and mca.ended_at is null
      and mca.manager_profile_id = auth.uid()
  )
$$;

create or replace function public.account_visible(p_account uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin()
    or public.account_manageable(p_account)
    or exists (
      select 1 from public.customer_account_memberships cam
      where cam.account_id = p_account and cam.profile_id = auth.uid()
    )
$$;

create or replace function public.quote_manageable(p_quote uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or exists (
    select 1 from public.quotes q
    join public.quote_requests qr on qr.id = q.quote_request_id
    where q.id = p_quote and public.account_manageable(qr.account_id)
  )
$$;

create or replace function public.quote_visible(p_quote uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or exists (
    select 1 from public.quotes q
    join public.quote_requests qr on qr.id = q.quote_request_id
    where q.id = p_quote and public.account_visible(qr.account_id)
  )
$$;

-- ------------------------------------------------------------------ quotes
alter table public.quotes enable row level security;

drop policy if exists quotes_select on public.quotes;
create policy quotes_select on public.quotes for select to authenticated
  using (public.quote_visible(id));

drop policy if exists quotes_insert on public.quotes;
create policy quotes_insert on public.quotes for insert to authenticated
  with check (exists (
    select 1 from public.quote_requests qr
    where qr.id = quote_request_id and public.account_manageable(qr.account_id)
  ));

drop policy if exists quotes_update on public.quotes;
create policy quotes_update on public.quotes for update to authenticated
  using (public.quote_manageable(id))
  with check (public.quote_manageable(id));

-- ------------------------------------------------------------- quote_versions
alter table public.quote_versions enable row level security;

drop policy if exists quote_versions_select on public.quote_versions;
create policy quote_versions_select on public.quote_versions for select to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_versions.quote_id and public.quote_visible(q.id)));

drop policy if exists quote_versions_insert on public.quote_versions;
create policy quote_versions_insert on public.quote_versions for insert to authenticated
  with check (exists (select 1 from public.quotes q where q.id = quote_id and public.quote_manageable(q.id)));

drop policy if exists quote_versions_update on public.quote_versions;
create policy quote_versions_update on public.quote_versions for update to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_id and public.quote_manageable(q.id)))
  with check (exists (select 1 from public.quotes q where q.id = quote_id and public.quote_manageable(q.id)));

-- -------------------------------------------------------- quote_version_items
alter table public.quote_version_items enable row level security;

drop policy if exists quote_version_items_select on public.quote_version_items;
create policy quote_version_items_select on public.quote_version_items for select to authenticated
  using (exists (
    select 1 from public.quote_versions v join public.quotes q on q.id = v.quote_id
    where v.id = quote_version_items.quote_version_id and public.quote_visible(q.id)
  ));

drop policy if exists quote_version_items_insert on public.quote_version_items;
create policy quote_version_items_insert on public.quote_version_items for insert to authenticated
  with check (exists (
    select 1 from public.quote_versions v join public.quotes q on q.id = v.quote_id
    where v.id = quote_version_id and public.quote_manageable(q.id)
  ));

drop policy if exists quote_version_items_update on public.quote_version_items;
create policy quote_version_items_update on public.quote_version_items for update to authenticated
  using (exists (select 1 from public.quote_versions v join public.quotes q on q.id = v.quote_id where v.id = quote_version_id and public.quote_manageable(q.id)))
  with check (exists (select 1 from public.quote_versions v join public.quotes q on q.id = v.quote_id where v.id = quote_version_id and public.quote_manageable(q.id)));

-- -------------------------------------------------------------------- orders
alter table public.orders enable row level security;

drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (public.account_visible(account_id));

drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders for insert to authenticated
  with check (public.account_manageable(account_id));

drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders for update to authenticated
  using (public.account_manageable(account_id))
  with check (public.account_manageable(account_id));

-- ---------------------------------------------------------------- order_items
alter table public.order_items enable row level security;

drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id and public.account_visible(o.account_id)));

drop policy if exists order_items_insert on public.order_items;
create policy order_items_insert on public.order_items for insert to authenticated
  with check (exists (select 1 from public.orders o where o.id = order_id and public.account_manageable(o.account_id)));

drop policy if exists order_items_update on public.order_items;
create policy order_items_update on public.order_items for update to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and public.account_manageable(o.account_id)))
  with check (exists (select 1 from public.orders o where o.id = order_id and public.account_manageable(o.account_id)));
