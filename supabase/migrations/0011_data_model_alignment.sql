-- ============================================================
-- Meridian Stitchworks — Data-model alignment (Phase 1.2)
-- Aligns the schema with platform-spec:
--   M14 / V2 — one partner order per confirmed Patch ORDER (not per
--              order item); one partner covering ALL approved items;
--              cannot reach `sent` until every item has an approved
--              patch_prep job and approved proof.
--   Q11      — shipping is a header line with an explicit
--              chargeable / On-us mode; On-us is $0.00; shipping is
--              never a service line (no duplicate later).
--   M19      — one automatic welcome trial per verified business
--              identity; duplicates linked to the existing identity
--              group and flagged for Admin review; every free-trial
--              line backed by a grant (automatic or discretionary).
-- Dev/test data is empty, so the partner-order restructure is clean.
-- ============================================================

-- ------------------------------------------------------------
-- A. One partner order per confirmed Patch ORDER (M14, V2)
-- ------------------------------------------------------------
-- 1) New order-level key + bridge (created before dropping the old
--    order_item_id column, whose RLS policies must be repointed first).
alter table public.partner_orders
  add column if not exists order_id uuid
    references public.orders(id) on delete cascade;
create unique index if not exists partner_orders_order_id_key
  on public.partner_orders (order_id) where order_id is not null;

create table if not exists public.partner_order_items (
  partner_order_id uuid not null references public.partner_orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  primary key (partner_order_id, order_item_id)
);
create index if not exists partner_order_items_order_item_idx
  on public.partner_order_items (order_item_id);

-- 2) A bridge item must belong to the partner order's order.
create or replace function public.partner_order_items_match_order()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_po uuid := coalesce(new.partner_order_id, old.partner_order_id);
  v_oi uuid := coalesce(new.order_item_id, old.order_item_id);
  v_po_order uuid;
  v_item_order uuid;
begin
  select order_id into v_po_order from public.partner_orders where id = v_po;
  select order_id into v_item_order from public.order_items where id = v_oi;
  if v_po_order is distinct from v_item_order then
    raise exception 'partner order item does not belong to the partner order''s order';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists partner_order_items_match_order on public.partner_order_items;
create trigger partner_order_items_match_order
  before insert or update on public.partner_order_items
  for each row execute function public.partner_order_items_match_order();

-- 3) Cannot reach `sent` (or beyond) until every design item of the order
--    is covered by this partner order AND has an approved patch_prep job
--    AND an approved proof (M14 / V2).
create or replace function public.partner_order_sent_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_missing int;
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    select count(*) into v_missing
    from public.order_items oi
    where oi.order_id = new.order_id
      and (
        not exists (
          select 1 from public.partner_order_items poi
          where poi.partner_order_id = new.id and poi.order_item_id = oi.id)
        or not exists (
          select 1 from public.production_jobs pj
          where pj.order_item_id = oi.id
            and pj.job_type = 'patch_prep' and pj.status = 'approved')
        or not exists (
          select 1 from public.proofs p
          where p.order_item_id = oi.id
            and (p.status = 'approved'
                 or exists (select 1 from public.proof_decisions d
                           where d.proof_id = p.id and d.decision = 'approved')))
      );
    if v_missing > 0 then
      raise exception
        'cannot send partner order: % design item(s) lack an approved patch_prep job and approved proof, or are not covered by this partner order', v_missing;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists partner_order_sent_guard on public.partner_orders;
create trigger partner_order_sent_guard
  before update on public.partner_orders
  for each row execute function public.partner_order_sent_guard();

-- 4) Repoint RLS from order_item_id to the order/bridge, then drop the
--    old column (and its unique constraint) last.
drop policy if exists partner_orders_select_manager_admin on public.partner_orders;
drop policy if exists partner_orders_insert_scoped on public.partner_orders;
drop policy if exists partner_orders_update_scoped on public.partner_orders;
drop policy if exists partner_handoffs_select_manager_admin on public.partner_handoffs;
drop policy if exists receiving_checks_select_manager_admin on public.receiving_checks;
drop policy if exists shipments_select_manager_admin on public.shipments;

create policy partner_orders_select_manager_admin on public.partner_orders
  for select to authenticated
  using (
    exists (select 1 from public.orders o
            where o.id = partner_orders.order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );
create policy partner_orders_insert_scoped on public.partner_orders
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (select 1 from public.orders o
               where o.id = partner_orders.order_id
                 and o.account_id in (select managed_account_ids()))
  );
create policy partner_orders_update_scoped on public.partner_orders
  for update to authenticated
  using (public.is_admin()
         or exists (select 1 from public.orders o
                    where o.id = partner_orders.order_id
                      and o.account_id in (select managed_account_ids())))
  with check (public.is_admin()
         or exists (select 1 from public.orders o
                    where o.id = partner_orders.order_id
                      and o.account_id in (select managed_account_ids())));

create policy partner_handoffs_select_manager_admin on public.partner_handoffs
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.partner_order_items poi on poi.partner_order_id = po.id
            join public.order_items oi on oi.id = poi.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = partner_handoffs.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );
create policy receiving_checks_select_manager_admin on public.receiving_checks
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.partner_order_items poi on poi.partner_order_id = po.id
            join public.order_items oi on oi.id = poi.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = receiving_checks.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );
create policy shipments_select_manager_admin on public.shipments
  for select to authenticated
  using (
    exists (select 1 from public.partner_orders po
            join public.partner_order_items poi on poi.partner_order_id = po.id
            join public.order_items oi on oi.id = poi.order_item_id
            join public.orders o on o.id = oi.order_id
            where po.id = shipments.partner_order_id
              and (o.account_id in (select managed_account_ids()) or public.is_admin()))
  );

-- Repoint the file-account resolver for partner_order parents to the bridge.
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
         join public.partner_order_items poi on poi.partner_order_id = po.id
         join public.order_items oi on oi.id = poi.order_item_id
         join public.orders o on o.id = oi.order_id
        where po.id = p_parent_id
        limit 1)
  end
$$;

-- 5) Now drop the old per-item key/column (its unique constraint goes
--    with the column). Backfill order_id from the old item before dropping
--    if any rows existed (dev/test is empty; guard for safety).
do $$
declare r record;
begin
  if exists (select 1 from information_schema.columns
             where table_schema='public' and table_name='partner_orders'
               and column_name='order_item_id') then
    for r in select po.id, oi.order_id
             from public.partner_orders po
             join public.order_items oi on oi.id = po.order_item_id
             where po.order_id is null loop
      update public.partner_orders set order_id = r.order_id where id = r.id;
    end loop;
    alter table public.partner_orders alter column order_id set not null;
    alter table public.partner_orders drop column order_item_id;
  end if;
end $$;

-- ------------------------------------------------------------
-- B. Shipping representation on quote versions (Q11)
-- ------------------------------------------------------------
alter table public.quote_versions
  add column if not exists shipping_mode text not null default 'chargeable'
  check (shipping_mode in ('chargeable', 'on_us'));
alter table public.quote_versions
  drop constraint if exists quote_versions_on_us_zero;
alter table public.quote_versions
  add constraint quote_versions_on_us_zero
  check (shipping_mode <> 'on_us' or shipping = 0);

-- ------------------------------------------------------------
-- C. Trial identity signals + duplicate protection (M19)
-- ------------------------------------------------------------
create table if not exists public.customer_identity_signals (
  account_id uuid primary key references public.customer_accounts(id) on delete cascade,
  business_name text,
  email_domain text,
  phone text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists customer_identity_signals_set_updated_at on public.customer_identity_signals;
create trigger customer_identity_signals_set_updated_at
  before update on public.customer_identity_signals
  for each row execute function public.set_updated_at();

-- create_customer_account: record signals; on a strong business-identity
-- match (same normalized name, or same email domain + same name) link the
-- new account to the EXISTING identity group so the automatic welcome
-- entitlement is shared, not re-claimed, and flag a duplicate for Admin
-- review / linking / merging (M19). Otherwise create a provisional group.
create or replace function public.create_customer_account(p_name text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_account uuid;
  v_group uuid;
  v_code text;
  v_email text;
  v_domain text;
  v_match_group uuid;
  i int;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_name = '' then raise exception 'company name required'; end if;

  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code) values (v_name, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then raise exception 'could not allocate account code'; end if;

  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, v_uid, 'owner');

  select p.email into v_email from public.profiles p where p.id = v_uid;
  v_domain := case
    when v_email is not null and position('@' in v_email) > 1
      then lower(split_part(v_email, '@', 2))
    else null
  end;

  insert into public.customer_identity_signals(account_id, business_name, email_domain)
    values (v_account, v_name, v_domain);

  select g.id into v_match_group
  from public.customer_identity_groups g
  join public.customer_identity_group_members gm on gm.group_id = g.id
  join public.customer_identity_signals s on s.account_id = gm.account_id
  where gm.account_id <> v_account
    and g.status in ('provisional', 'confirmed')
    and (
      (s.business_name is not null and lower(s.business_name) = lower(v_name))
      or (v_domain is not null and s.email_domain = v_domain
          and s.business_name is not null and lower(s.business_name) = lower(v_name))
    )
  order by g.created_at
  limit 1;

  if v_match_group is not null then
    insert into public.customer_identity_group_members(group_id, account_id)
      values (v_match_group, v_account) on conflict do nothing;
    insert into public.activity_events(actor_profile_id, action, entity_type, entity_id, metadata)
      values (v_uid, 'identity.duplicate_flagged', 'customer_account', v_account,
        jsonb_build_object(
          'matched_group_id', v_match_group,
          'reason', case
            when lower(coalesce(
              (select s.business_name from public.customer_identity_signals s
               where s.account_id = v_match_group), '')) = lower(v_name)
            then 'same_business_name'
            else 'same_email_domain'
          end
        ));
  else
    insert into public.customer_identity_groups(label, status)
      values (v_name, 'provisional') returning id into v_group;
    insert into public.customer_identity_group_members(group_id, account_id)
      values (v_group, v_account);
  end if;

  return v_account;
end $$;

-- Automatic welcome entitlement: one per verified business identity
-- (identity group). redeem_automatic_welcome grants it once and returns
-- the grant id, or null if already consumed (caller must then use a
-- discretionary grant with actor + reason). The unique index
-- trial_grants_automatic_identity_unique enforces one per group.
create or replace function public.redeem_automatic_welcome(
  p_account_id uuid,
  p_quote_version_item_id uuid
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_group uuid; v_grant uuid;
begin
  select gm.group_id into v_group
  from public.customer_identity_group_members gm
  where gm.account_id = p_account_id
  limit 1;
  if v_group is null then return null; end if;

  select tg.id into v_grant
  from public.trial_grants tg
  where tg.identity_group_id = v_group
    and tg.grant_type = 'automatic_welcome'
  limit 1;
  if v_grant is not null then return null; end if;  -- already consumed

  insert into public.trial_grants(identity_group_id, account_id, quote_version_item_id, grant_type)
  values (v_group, p_account_id, p_quote_version_item_id, 'automatic_welcome')
  returning id into v_grant;
  return v_grant;
end $$;

-- Every free-trial line must be backed by a grant (automatic or
-- discretionary) at commit; a discretionary grant needs actor + reason.
-- Deferred so the grant can be inserted after the line in one transaction.
create or replace function public.quote_version_trial_grant_check()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_grant record;
begin
  if new.pricing_mode = 'free_trial' then
    select tg.* into v_grant from public.trial_grants tg
    where tg.quote_version_item_id = new.id;
    if v_grant.id is null then
      raise exception 'free-trial line % requires a trial grant', new.id;
    end if;
    if v_grant.grant_type = 'discretionary'
      and (v_grant.granted_by is null or v_grant.reason is null) then
      raise exception 'discretionary trial grant % requires actor and reason', v_grant.id;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists quote_version_trial_grant_ck on public.quote_version_items;
create constraint trigger quote_version_trial_grant_ck
  after insert or update on public.quote_version_items
  deferrable initially deferred
  for each row execute function public.quote_version_trial_grant_check();
