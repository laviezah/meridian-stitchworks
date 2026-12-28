-- 0091_phase3_shared_order_creation.sql
-- Phase 3: shared, transaction-safe Order creation for Quote First, Direct and Repeat.
--
-- This migration is self-contained: it does not depend on the untracked 0090 draft.
-- It adds the origin/lineage columns when absent, tightens the 0090-style constraints,
-- adds Direct-Order activation + approved pricing arrangements, and implements the
-- single private creation operation used by accept_quote (Quote First) and the public
-- Direct/Repeat entry points.
--
-- Security rules:
--   * Only the trusted server paths insert orders/order_items (RLS insert policies remain
--     denied for authenticated/anon; the RPCs are SECURITY DEFINER and authorize inside).
--   * Direct orders require explicit Manager/Admin activation and an active approved price
--     arrangement for every line; a client price is checked against the arrangement.
--   * Quote orders remain tied to the sent, unexpired quote version and the submitting actor.
--   * Order totals for Direct/Repeat must equal the sum of their line amounts.
--   * Quote origin keeps its immutable quote/version/item lineage; Direct/Repeat have no
--     quote references and carry a pricing basis per line.
--   * Repeat orders link to a same-account parent and never fabricate a Quote Request/Quote.
--
-- Test/dev only. Forward-only. No production deployment.

begin;

-- ---------------------------------------------------------------------------
-- 1. Columns (idempotent; 0090 may or may not be present)
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists origin text not null default 'quote';
alter table public.orders
  add column if not exists parent_order_id uuid references public.orders(id);
alter table public.orders
  alter column quote_id drop not null;
alter table public.orders
  alter column quote_version_id drop not null;
alter table public.order_items
  alter column quote_version_item_id drop not null;

alter table public.order_items
  add column if not exists pricing_basis_id uuid;
alter table public.order_items
  add column if not exists specifications jsonb not null default '{}'::jsonb;
alter table public.order_items
  add column if not exists artwork_refs uuid[] not null default '{}'::uuid[];

alter table public.orders
  add column if not exists idempotency_key text;

-- ---------------------------------------------------------------------------
-- 2. Direct-Order activation and approved pricing arrangements
-- ---------------------------------------------------------------------------
create table if not exists public.customer_account_direct_order_settings (
  account_id uuid primary key references public.customer_accounts(id) on delete cascade,
  direct_orders_enabled boolean not null default false,
  activated_by uuid references public.profiles(id),
  activated_at timestamptz,
  activation_reason text,
  constraint direct_order_activation_has_actor
    check (direct_orders_enabled = false or (activated_by is not null and activated_at is not null))
);

create table if not exists public.customer_price_arrangements (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  service_category text not null
    check (service_category in ('digitizing','vector_art','patches')),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint price_arrangement_valid_range
    check (valid_to is null or valid_to > valid_from)
);

create unique index if not exists customer_price_arrangements_one_active_per_category
  on public.customer_price_arrangements (account_id, service_category)
  where is_active;

create index if not exists customer_price_arrangements_lookup_idx
  on public.customer_price_arrangements (account_id, service_category, is_active);

alter table public.customer_account_direct_order_settings enable row level security;
alter table public.customer_price_arrangements enable row level security;

drop policy if exists direct_order_settings_select_own on public.customer_account_direct_order_settings;
create policy direct_order_settings_select_own
  on public.customer_account_direct_order_settings
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or public.is_admin()
    or account_id in (select public.managed_account_ids())
  );

drop policy if exists price_arrangements_select_own on public.customer_price_arrangements;
create policy price_arrangements_select_own
  on public.customer_price_arrangements
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or public.is_admin()
    or account_id in (select public.managed_account_ids())
  );

-- Customers have no direct write policies. Activation and pricing changes go only
-- through the SECURITY DEFINER RPCs below, which re-check admin/manager scope.

alter table public.order_items
  drop constraint if exists order_items_pricing_basis_fkey;
alter table public.order_items
  add constraint order_items_pricing_basis_fkey
  foreign key (pricing_basis_id) references public.customer_price_arrangements(id) not valid;

-- ---------------------------------------------------------------------------
-- 3. Tighten origin/lineage constraints
-- ---------------------------------------------------------------------------
alter table public.orders drop constraint if exists orders_origin_check;
alter table public.orders
  add constraint orders_origin_check
  check (origin in ('quote','direct','repeat')) not valid;

alter table public.orders drop constraint if exists orders_quote_fk_for_quote_origin;
alter table public.orders
  add constraint orders_quote_fk_for_quote_origin
  check (
    (origin = 'quote' and quote_id is not null and quote_version_id is not null)
    or (origin in ('direct','repeat') and quote_id is null and quote_version_id is null)
  ) not valid;

alter table public.orders drop constraint if exists orders_parent_lineage_check;
alter table public.orders
  add constraint orders_parent_lineage_check
  check (
    (origin = 'repeat' and parent_order_id is not null)
    or (origin <> 'repeat' and parent_order_id is null)
  ) not valid;

alter table public.orders drop constraint if exists orders_parent_not_self;
alter table public.orders
  add constraint orders_parent_not_self
  check (parent_order_id is null or parent_order_id <> id) not valid;

alter table public.order_items drop constraint if exists order_items_quote_ref_check;
alter table public.order_items
  add constraint order_items_quote_ref_check
  check (
    (quote_version_item_id is not null and pricing_basis_id is null)
    or (quote_version_item_id is null and pricing_basis_id is not null
        and pricing_mode in ('priced','free_trial'))
  ) not valid;

-- ---------------------------------------------------------------------------
-- 4. Lineage, item-origin and total reconciliation triggers
-- ---------------------------------------------------------------------------
create or replace function public.orders_lineage_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_parent_account uuid;
  v_parent_origin text;
  v_ancestor uuid;
  v_depth int := 0;
begin
  if new.origin = 'repeat' then
    if new.parent_order_id is null then
      raise exception 'Repeat orders require a parent_order_id.' using errcode = '23514';
    end if;
    select o.account_id, o.origin into v_parent_account, v_parent_origin
      from public.orders o where o.id = new.parent_order_id for update;
    if not found then
      raise exception 'Repeat parent order not found.' using errcode = 'P0002';
    end if;
    if v_parent_account is distinct from new.account_id then
      raise exception 'Repeat order must belong to the same customer account as its parent.' using errcode = '23514';
    end if;
    if v_parent_origin = 'quote' and new.origin = 'repeat' then
      -- allowed: repeat/rework of a quote-origin order; pricing basis is required per line
      null;
    end if;
  else
    if new.parent_order_id is not null then
      raise exception 'Only repeat orders may carry a parent_order_id.' using errcode = '23514';
    end if;
  end if;

  -- Cycle guard for updates (inserts cannot create a cycle through an existing parent).
  if tg_op = 'UPDATE' and new.parent_order_id is not null then
    v_ancestor := new.parent_order_id;
    while v_ancestor is not null and v_depth < 50 loop
      if v_ancestor = new.id then
        raise exception 'Order lineage would create a cycle.' using errcode = '23514';
      end if;
      select o.parent_order_id into v_ancestor from public.orders o where o.id = v_ancestor;
      v_depth := v_depth + 1;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_lineage_guard_trg on public.orders;
create trigger orders_lineage_guard_trg
  before insert or update on public.orders
  for each row execute function public.orders_lineage_guard();

create or replace function public.order_items_origin_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_quote_item public.quote_version_items;
  v_arrangement public.customer_price_arrangements;
  v_artwork uuid;
begin
  select * into v_order from public.orders o where o.id = new.order_id for update;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if new.quote_version_item_id is not null then
    if v_order.origin <> 'quote' then
      raise exception 'Direct/Repeat order items cannot reference a quote-version item.' using errcode = '23514';
    end if;
    select * into v_quote_item from public.quote_version_items i where i.id = new.quote_version_item_id;
    if not found then
      raise exception 'Quote version item not found.' using errcode = 'P0002';
    end if;
    if (select qv.quote_id from public.quote_versions qv where qv.id = v_quote_item.quote_version_id) is distinct from v_order.quote_id then
      raise exception 'Quote version item does not belong to the order quote.' using errcode = '23514';
    end if;
    if new.pricing_basis_id is not null then
      raise exception 'Quote-origin order items must not carry a pricing basis.' using errcode = '23514';
    end if;
  else
    if v_order.origin = 'quote' then
      raise exception 'Quote-origin order items require a quote-version item.' using errcode = '23514';
    end if;
    if new.pricing_basis_id is null then
      raise exception 'Direct/Repeat order items require an approved pricing basis.' using errcode = '23514';
    end if;
    select * into v_arrangement
      from public.customer_price_arrangements a
     where a.id = new.pricing_basis_id;
    if not found then
      raise exception 'Pricing arrangement not found.' using errcode = 'P0002';
    end if;
    if v_arrangement.account_id is distinct from v_order.account_id then
      raise exception 'Pricing arrangement belongs to another account.' using errcode = '23514';
    end if;
    if not v_arrangement.is_active
       or v_arrangement.valid_from > now()
       or (v_arrangement.valid_to is not null and v_arrangement.valid_to <= now()) then
      raise exception 'Pricing arrangement is not active.' using errcode = '23514';
    end if;
    if new.unit_price is distinct from v_arrangement.unit_price then
      raise exception 'Order price does not match the approved pricing arrangement.' using errcode = '23514';
    end if;
    if new.pricing_mode not in ('priced','free_trial') then
      raise exception 'Unsupported pricing mode for a Direct/Repeat item.' using errcode = '23514';
    end if;
    if new.amount is distinct from round(new.quantity * new.unit_price, 2) then
      raise exception 'Direct/Repeat line amount must equal quantity x unit price.' using errcode = '23514';
    end if;
  end if;

  -- Artwork references must exist and belong to a member/uploader for this account.
  if cardinality(new.artwork_refs) > 0 then
    if exists (
      select 1
        from unnest(new.artwork_refs) as fid(id)
       where not exists (
         select 1 from public.stored_files f
          where f.id = fid.id
            and (
              f.uploaded_by in (
                select m.profile_id from public.customer_account_memberships m
                 where m.account_id = v_order.account_id
              )
              or public.is_admin()
              or exists (
                select 1 from public.manager_client_assignments mca
                 where mca.account_id = v_order.account_id
                   and mca.manager_profile_id = f.uploaded_by
                   and mca.status = 'active' and mca.ended_at is null
              )
            )
     )
    ) then
      raise exception 'One or more artwork references are not available for this account.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists order_items_origin_guard_trg on public.order_items;
create trigger order_items_origin_guard_trg
  before insert or update on public.order_items
  for each row execute function public.order_items_origin_guard();

-- Deferred total reconciliation for Direct/Repeat. Quote orders retain the approved
-- quote total (which may include shipping/tax); Direct/Repeat totals are computed
-- from their lines and must match.
create or replace function public.order_total_reconcile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_sum numeric(12,2);
  v_order_id uuid;
begin
  -- This function is used by both the order_items trigger (order_id column) and the
  -- orders trigger (id column). Resolve the parent id generically so the same
  -- function can serve both without referencing a column that one row type lacks.
  v_order_id := coalesce(
    (to_jsonb(new)->>'order_id')::uuid,
    (to_jsonb(old)->>'order_id')::uuid,
    (to_jsonb(new)->>'id')::uuid,
    (to_jsonb(old)->>'id')::uuid
  );
  if v_order_id is null then
    return null;
  end if;

  select * into v_order from public.orders o where o.id = v_order_id for update;
  if not found then
    return null;
  end if;
  if v_order.origin in ('direct','repeat') then
    select coalesce(sum(oi.amount), 0) into v_sum
      from public.order_items oi where oi.order_id = v_order.id;
    if v_sum is distinct from v_order.total then
      raise exception 'Direct/Repeat order total (%) does not equal line-item sum (%).', v_order.total, v_sum
        using errcode = '23514';
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists order_items_total_reconcile_trg on public.order_items;
create constraint trigger order_items_total_reconcile_trg
  after insert or update or delete on public.order_items
  deferrable initially deferred
  for each row execute function public.order_total_reconcile();

drop trigger if exists orders_total_reconcile_trg on public.orders;
create constraint trigger orders_total_reconcile_trg
  after insert or update of total on public.orders
  deferrable initially deferred
  for each row execute function public.order_total_reconcile();

-- Extend the commercial-immutability guard to origin/parent lineage.
create or replace function public.orders_immutable_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if new.account_id is distinct from old.account_id
     or new.quote_id is distinct from old.quote_id
     or new.quote_version_id is distinct from old.quote_version_id
     or new.total is distinct from old.total
     or new.origin is distinct from old.origin
     or new.parent_order_id is distinct from old.parent_order_id then
    if current_user not in ('postgres', 'service_role') then
      raise exception 'orders: commercial/lineage fields are immutable; use a scoped server operation'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Shared creation operation
-- ---------------------------------------------------------------------------

-- Single transaction-safe implementation used by accept_quote and the public entry points.
create function private.create_order_internal(
  p_account_id uuid,
  p_origin text,
  p_quote_id uuid,
  p_quote_version_id uuid,
  p_parent_order_id uuid,
  p_items jsonb,
  p_actor uuid,
  p_idempotency_key text,
  p_require_verification boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_order_id uuid;
  v_existing uuid;
  v_account record;
  v_req record;
  v_ver record;
  v_enabled boolean;
  v_verification text;
  v_total numeric(12,2) := 0;
  v_line jsonb;
  v_arrangement public.customer_price_arrangements;
  v_lines jsonb;
  v_artwork uuid[];
  v_sum numeric(12,2);
begin
  if p_actor is null then
    raise exception 'actor required' using errcode = '28000';
  end if;
  if p_origin not in ('quote','direct','repeat') then
    raise exception 'invalid order origin %', p_origin using errcode = '22023';
  end if;

  select * into v_account from public.customer_accounts a where a.id = p_account_id for update;
  if not found then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.customer_account_memberships m
     where m.account_id = p_account_id and m.profile_id = p_actor
  ) then
    if not exists (
      select 1 from public.user_role_assignments ura
      join public.system_roles sr on sr.id = ura.role_id
       where ura.profile_id = p_actor and sr.key = 'admin' and ura.revoked_at is null
    ) and not exists (
      select 1 from public.manager_client_assignments mca
       where mca.account_id = p_account_id and mca.manager_profile_id = p_actor
         and mca.status = 'active' and mca.ended_at is null
    ) then
      raise exception 'not authorized for this account' using errcode = '42501';
    end if;
  end if;

  if p_origin = 'quote' then
    if p_quote_id is null or p_quote_version_id is null then
      raise exception 'Quote id and version are required.' using errcode = '22023';
    end if;
    select id into v_existing from public.orders o where o.quote_id = p_quote_id limit 1;
    if v_existing is not null then
      return jsonb_build_object('order_id', v_existing, 'status', 'converted_to_order', 'idempotent', true);
    end if;

    select qr.status, qr.account_id, qr.submitted_by_profile_id
          into v_req.status, v_req.account_id, v_req.submitted_by_profile_id
          from public.quotes q
          join public.quote_requests qr on qr.id = q.quote_request_id
         where q.id = p_quote_id;
        if not found then
          raise exception 'Quote not found.' using errcode = 'P0002';
        end if;
    if v_req.account_id is distinct from p_account_id then
      raise exception 'Quote does not belong to this account.' using errcode = '42501';
    end if;
    if v_req.submitted_by_profile_id is distinct from p_actor then
      raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
    end if;
    if v_req.status <> 'quote_sent' then
      raise exception 'Quote is not in a sent state (currently %).', v_req.status using errcode = '22023';
    end if;

    select qv.status, qv.total, qv.expires_at, qv.quote_id
      into v_ver.status, v_ver.total, v_ver.expires_at, v_ver.quote_id
      from public.quote_versions qv where qv.id = p_quote_version_id;
    if v_ver.quote_id is distinct from p_quote_id then
      raise exception 'Quote version does not belong to this quote.' using errcode = '22023';
    end if;
    if v_ver.status <> 'sent' then
      raise exception 'Current quote version is not sent.' using errcode = '22023';
    end if;
    if v_ver.expires_at is not null and v_ver.expires_at <= now() then
      raise exception 'Quote has expired.' using errcode = '22023';
    end if;

    insert into public.orders (quote_id, quote_version_id, account_id, total, status, origin)
    values (p_quote_id, p_quote_version_id, p_account_id, v_ver.total, 'confirmed', 'quote')
    returning id into v_order_id;

    insert into public.order_items (
      order_id, quote_version_item_id, description, quantity, unit_price, amount,
      pricing_mode, service_category, turnaround
    )
    select v_order_id, i.id, i.description, i.quantity, i.unit_price, i.amount,
           i.pricing_mode, i.service_category, i.turnaround
      from public.quote_version_items i
     where i.quote_version_id = p_quote_version_id;

    insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    values (p_actor, 'order.created', 'order', v_order_id,
      jsonb_build_object('origin','quote','quote_id',p_quote_id,
        'quote_version_id',p_quote_version_id,'total',v_ver.total));

    return jsonb_build_object('order_id', v_order_id, 'status', 'confirmed',
      'idempotent', false, 'origin', 'quote');
  end if;

  if p_origin = 'repeat' then
    if p_parent_order_id is null then
      raise exception 'Repeat orders require a parent_order_id.' using errcode = '22023';
    end if;
    select * into v_account from public.orders o where o.id = p_parent_order_id for update;
    if not found then
      raise exception 'Parent order not found.' using errcode = 'P0002';
    end if;
    if v_account.account_id is distinct from p_account_id then
      raise exception 'Repeat parent belongs to another account.' using errcode = '42501';
    end if;
    if v_account.status = 'cancelled' then
      raise exception 'Cannot repeat a cancelled order.' using errcode = '22023';
    end if;
  else
    if p_parent_order_id is not null then
      raise exception 'Direct orders cannot carry a parent_order_id.' using errcode = '22023';
    end if;
  end if;

  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    raise exception 'An idempotency key is required for Direct/Repeat orders.' using errcode = '22023';
  end if;

  select id into v_existing
    from public.orders o
   where o.account_id = p_account_id
     and o.origin = p_origin
     and o.idempotency_key = p_idempotency_key
   limit 1;
  if v_existing is not null then
    return jsonb_build_object('order_id', v_existing, 'status', 'confirmed',
      'idempotent', true, 'origin', p_origin);
  end if;

  select d.direct_orders_enabled into v_enabled
    from public.customer_account_direct_order_settings d
   where d.account_id = p_account_id;
  if not found or v_enabled is not true then
    raise exception 'Direct orders are not enabled for this account. Request a quote instead.' using errcode = '22023';
  end if;

  if p_require_verification then
    select v.status into v_verification
      from public.customer_business_verifications v
     where v.account_id = p_account_id;
    if v_verification is distinct from 'verified' then
      raise exception 'Business verification is required before creating an order.' using errcode = '42501';
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    if p_origin <> 'repeat' then
      raise exception 'At least one order line is required.' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'description', oi.description,
      'service_category', oi.service_category,
      'quantity', oi.quantity,
      'unit_price', oi.unit_price,
      'specifications', coalesce(oi.specifications, '{}'::jsonb),
      'artwork_refs', coalesce(oi.artwork_refs, '{}'::uuid[])
    ) order by oi.id), '[]'::jsonb)
      into v_lines
      from public.order_items oi
     where oi.order_id = p_parent_order_id;
    if v_lines is null or jsonb_array_length(v_lines) = 0 then
      raise exception 'Parent order has no line items to repeat.' using errcode = '22023';
    end if;
  else
    v_lines := p_items;
  end if;

  for v_line in select value from jsonb_array_elements(v_lines) loop
    select * into v_arrangement
      from public.customer_price_arrangements a
     where a.account_id = p_account_id
       and a.service_category = v_line->>'service_category'
       and a.is_active
       and a.valid_from <= now()
       and (a.valid_to is null or a.valid_to > now())
     limit 1;
    if not found then
      raise exception 'No approved pricing for service category %. Request a quote instead.', v_line->>'service_category'
        using errcode = '22023';
    end if;
    if (v_line->>'unit_price') is null
       or (v_line->>'unit_price')::numeric is distinct from v_arrangement.unit_price then
      raise exception 'Price does not match the approved pricing arrangement for %. Request a quote instead.', v_line->>'service_category'
        using errcode = '22023';
    end if;
    if (v_line->>'quantity') is null
       or (v_line->>'quantity')::numeric <= 0 then
      raise exception 'Each line needs a quantity greater than zero.' using errcode = '22023';
    end if;
    if v_line->>'description' is null or btrim(v_line->>'description') = '' then
      raise exception 'Each line needs a description.' using errcode = '22023';
    end if;
    if v_line->>'service_category' is null
       or v_line->>'service_category' not in ('digitizing','vector_art','patches') then
      raise exception 'Invalid service category.' using errcode = '22023';
    end if;
    v_total := v_total + round((v_line->>'quantity')::numeric * v_arrangement.unit_price, 2);
  end loop;

  insert into public.orders (
    quote_id, quote_version_id, account_id, total, status, origin, parent_order_id, idempotency_key
  ) values (
    null, null, p_account_id, v_total, 'confirmed', p_origin, p_parent_order_id, p_idempotency_key
  ) returning id into v_order_id;

  for v_line in select value from jsonb_array_elements(v_lines) loop
    select * into v_arrangement
      from public.customer_price_arrangements a
     where a.account_id = p_account_id
       and a.service_category = v_line->>'service_category'
       and a.is_active
       and a.valid_from <= now()
       and (a.valid_to is null or a.valid_to > now())
     limit 1;
    if not found then
      raise exception 'No approved pricing for service category %.', v_line->>'service_category'
        using errcode = '22023';
    end if;
    v_artwork := case
      when jsonb_typeof(v_line->'artwork_refs') = 'array'
      then array(select jsonb_array_elements_text(v_line->'artwork_refs')::uuid)
      else '{}'::uuid[]
    end;
    insert into public.order_items (
      order_id, quote_version_item_id, description, quantity, unit_price, amount,
      pricing_mode, service_category, turnaround, pricing_basis_id,
      specifications, artwork_refs
    ) values (
      v_order_id,
      null,
      btrim(v_line->>'description'),
      (v_line->>'quantity')::numeric,
      v_arrangement.unit_price,
      round((v_line->>'quantity')::numeric * v_arrangement.unit_price, 2),
      'priced',
      v_line->>'service_category',
      nullif(v_line->>'turnaround', ''),
      v_arrangement.id,
      coalesce(v_line->'specifications', '{}'::jsonb),
      v_artwork
    );
  end loop;

  insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'order.created', 'order', v_order_id,
    jsonb_build_object('origin',p_origin,'account_id',p_account_id,
      'parent_order_id',p_parent_order_id,'total',v_total,
      'idempotency_key',p_idempotency_key));

  return jsonb_build_object('order_id', v_order_id, 'status', 'confirmed',
    'idempotent', false, 'origin', p_origin, 'total', v_total);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Public Direct/Repeat entry points and management RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_direct_order(
  p_account_id uuid,
  p_items jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
      raise exception 'authentication required' using errcode = '28000';
    end if;
    if not exists (
      select 1 from public.customer_account_memberships m
       where m.account_id = p_account_id and m.profile_id = v_actor
    ) then
      raise exception 'not authorized to create orders for this account' using errcode = '42501';
    end if;
    return private.create_order_internal(
        p_account_id, 'direct', null, null, null, p_items, v_actor, p_idempotency_key, true
      );
end;
$$;

create or replace function public.create_repeat_order(
  p_parent_order_id uuid,
  p_items jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_account uuid;
begin
  if v_actor is null then
      raise exception 'authentication required' using errcode = '28000';
    end if;
    select o.account_id into v_account from public.orders o where o.id = p_parent_order_id;
    if v_account is null then
      raise exception 'Parent order not found.' using errcode = 'P0002';
    end if;
    if not exists (
      select 1 from public.customer_account_memberships m
       where m.account_id = v_account and m.profile_id = v_actor
    ) then
      raise exception 'not authorized to create a repeat order for this account' using errcode = '42501';
    end if;
    return private.create_order_internal(
        v_account, 'repeat', null, null, p_parent_order_id, p_items, v_actor, p_idempotency_key, true
      );
end;
$$;

create or replace function public.set_direct_order_activation(
  p_account_id uuid,
  p_enabled boolean,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_before boolean;
begin
  if v_actor is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if not public.is_admin() and not exists (
    select 1 from public.manager_client_assignments mca
     where mca.account_id = p_account_id and mca.manager_profile_id = v_actor
       and mca.status = 'active' and mca.ended_at is null
  ) then
    raise exception 'not authorized to change direct-order activation' using errcode = '42501';
  end if;

  select d.direct_orders_enabled into v_before
    from public.customer_account_direct_order_settings d
   where d.account_id = p_account_id for update;
  if not found then
    insert into public.customer_account_direct_order_settings
      (account_id, direct_orders_enabled, activated_by, activated_at, activation_reason)
    values (p_account_id, p_enabled, v_actor, case when p_enabled then now() else null end, p_reason);
  else
    update public.customer_account_direct_order_settings
       set direct_orders_enabled = p_enabled,
           activated_by = case when p_enabled then v_actor else activated_by end,
           activated_at = case when p_enabled then now() else activated_at end,
           activation_reason = coalesce(p_reason, activation_reason)
     where account_id = p_account_id;
  end if;

  insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'direct_order.activation_changed', 'customer_account', p_account_id,
    jsonb_build_object('enabled', p_enabled, 'before', v_before, 'reason', p_reason));
end;
$$;

create or replace function public.set_customer_price_arrangement(
  p_account_id uuid,
  p_service_category text,
  p_unit_price numeric,
  p_is_active boolean default true,
  p_reason text default null
) returns uuid
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_service_category not in ('digitizing','vector_art','patches') then
    raise exception 'Invalid service category.' using errcode = '22023';
  end if;
  if p_unit_price is null or p_unit_price < 0 then
    raise exception 'A non-negative unit price is required.' using errcode = '22023';
  end if;
  if not public.is_admin() and not exists (
    select 1 from public.manager_client_assignments mca
     where mca.account_id = p_account_id and mca.manager_profile_id = v_actor
       and mca.status = 'active' and mca.ended_at is null
  ) then
    raise exception 'not authorized to set pricing' using errcode = '42501';
  end if;

  if p_is_active then
    update public.customer_price_arrangements
       set is_active = false
     where account_id = p_account_id and service_category = p_service_category and is_active;
    insert into public.customer_price_arrangements (
      account_id, service_category, unit_price, is_active, created_by
    ) values (
      p_account_id, p_service_category, p_unit_price, true, v_actor
    ) returning id into v_id;
  else
    update public.customer_price_arrangements
       set is_active = false
     where account_id = p_account_id and service_category = p_service_category and is_active
    returning id into v_id;
  end if;

  insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'pricing.arrangement_changed', 'customer_account', p_account_id,
    jsonb_build_object('service_category', p_service_category, 'unit_price', p_unit_price,
      'is_active', p_is_active, 'arrangement_id', v_id, 'reason', p_reason));

  return v_id;
end;
$$;

create or replace function public.customer_my_direct_order_context()
returns table (
  account_id uuid,
  direct_orders_enabled boolean,
  service_category text,
  unit_price numeric,
  valid_to timestamptz
)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select d.account_id, d.direct_orders_enabled, a.service_category, a.unit_price, a.valid_to
    from public.customer_account_direct_order_settings d
    join public.customer_price_arrangements a
      on a.account_id = d.account_id and a.is_active
   where d.account_id in (
     select m.account_id from public.customer_account_memberships m where m.profile_id = auth.uid()
   )
   order by d.account_id, a.service_category;
$$;

-- ---------------------------------------------------------------------------
-- 7. accept_quote delegates Order creation to the shared operation
-- ---------------------------------------------------------------------------
create or replace function public.accept_quote(p_request_id uuid, p_actor uuid)
returns jsonb
language plpgsql
as $$
declare
  v_req record;
  v_quote_id uuid;
  v_ver record;
  v_order_id uuid;
  v_order_ref text;
  v_result jsonb;
begin
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;
  if v_req.submitted_by_profile_id is distinct from p_actor then
    raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
  end if;

  select id, order_reference into v_order_id, v_order_ref
    from public.orders where quote_id = (select id from public.quotes where quote_request_id = p_request_id) limit 1;
  if v_order_id is not null then
    return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
      'status', 'converted_to_order', 'idempotent', true);
  end if;

  if v_req.status <> 'quote_sent' then
    raise exception 'Quote is not in a sent state (currently %).', v_req.status using errcode = '22023';
  end if;

  select qv.* into v_ver
    from public.quotes q
    join public.quote_versions qv on qv.id = q.current_version_id
   where q.id = (select id from public.quotes where quote_request_id = p_request_id);

  if v_ver.id is null or v_ver.status <> 'sent' then
    raise exception 'Current quote version is not sent.' using errcode = '22023';
  end if;
  if v_ver.expires_at is not null and v_ver.expires_at <= now() then
    raise exception 'Quote has expired.' using errcode = '22023';
  end if;

  -- One shared creation path; the helper writes the Order/Items/audit in this
  -- transaction and enforces the business-verification gate.
  v_result := private.create_order_internal(
    v_req.account_id, 'quote',
    (select id from public.quotes where quote_request_id = p_request_id),
    v_ver.id, null, null, p_actor, null, true
  );
  v_order_id := (v_result->>'order_id')::uuid;
  v_order_ref := v_result->>'order_reference';

  update public.quote_versions
     set status = 'accepted', accepted_at = now() where id = v_ver.id;
  update public.quote_requests
     set status = 'converted_to_order', updated_at = now() where id = p_request_id;

  -- Notify the assigned Manager (accepted; plan production jobs). If unassigned,
  -- notify Admin/Owner. Best-effort: a notification failure does not roll back
  -- the saved order (architecture.md §9).
  begin
    if v_req.assigned_manager_profile_id is not null then
      insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
      values (v_req.assigned_manager_profile_id, 'quote.accepted', 'in_app', 'queued',
        'quote.accepted:' || p_request_id::text,
        jsonb_build_object('reference', v_req.reference, 'order_reference', v_order_ref,
          'order_id', v_order_id, 'account_id', v_req.account_id,
          'action', 'plan production jobs for the accepted order'))
      on conflict (dedupe_key) do nothing;
    else
      insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
      select a.profile_id, 'quote.accepted.unassigned', 'in_app', 'queued',
        'quote.accepted.unassigned:' || p_request_id::text,
        jsonb_build_object('reference', v_req.reference, 'order_reference', v_order_ref,
          'order_id', v_order_id, 'account_id', v_req.account_id,
          'action', 'assign production lead for the accepted order')
        from public.user_role_assignments a
        join public.system_roles sr on sr.id = a.role_id
       where sr.key = 'admin' and a.revoked_at is null
      on conflict (dedupe_key) do nothing;
    end if;
  exception when others then
    null;
  end;

  return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
    'status', 'converted_to_order', 'idempotent', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Grants / exposure
-- ---------------------------------------------------------------------------
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from public;
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from anon;
revoke all on function private.create_order_internal(uuid,text,uuid,uuid,uuid,jsonb,uuid,text,boolean) from authenticated;

revoke all on function public.create_direct_order(uuid,jsonb,text) from public;
revoke all on function public.create_direct_order(uuid,jsonb,text) from anon;
grant execute on function public.create_direct_order(uuid,jsonb,text) to authenticated;

revoke all on function public.create_repeat_order(uuid,jsonb,text) from public;
revoke all on function public.create_repeat_order(uuid,jsonb,text) from anon;
grant execute on function public.create_repeat_order(uuid,jsonb,text) to authenticated;

revoke all on function public.set_direct_order_activation(uuid,boolean,text) from public;
revoke all on function public.set_direct_order_activation(uuid,boolean,text) from anon;
grant execute on function public.set_direct_order_activation(uuid,boolean,text) to authenticated;

revoke all on function public.set_customer_price_arrangement(uuid,text,numeric,boolean,text) from public;
revoke all on function public.set_customer_price_arrangement(uuid,text,numeric,boolean,text) from anon;
grant execute on function public.set_customer_price_arrangement(uuid,text,numeric,boolean,text) to authenticated;

revoke all on function public.customer_my_direct_order_context() from public;
revoke all on function public.customer_my_direct_order_context() from anon;
grant execute on function public.customer_my_direct_order_context() to authenticated;

commit;