-- 0018: atomic quote-draft save/edit + idempotent acceptance (Manager quote workflow).
--
-- Forward-only. Applies to the test/dev database (the one the existing suites
-- use). No production migration, deploy, DNS or secret changes.
--
-- Why: the existing prepare endpoint inserted lines with the service client
-- outside a transaction, so (a) free-trial lines failed the deferred
-- trial-grant check, (b) totals were only partially computed, and (c) a
-- customer re-click/race could error instead of returning the existing order.
--
-- Both operations are SECURITY INVOKER and are called with the service client
-- after an explicit actor check; they re-assert authorization inside using the
-- supplied actor id, and enforce the line/trial/shipping rules in-database.

-- Backstop: one order per accepted quote version (quote_id is already unique;
-- this also protects the version-level idempotency).
create unique index if not exists orders_one_per_quote_version
  on public.orders (quote_version_id)
  where quote_version_id is not null;

-- ---------------------------------------------------------------------------
-- save_quote_draft: create or edit a draft quote version atomically.
--   p_lines:   [{ description, quantity, unit_price, pricing_mode,
--                service_category, turnaround, quote_request_item_id }]
--   p_header:  { discount, shipping_mode ('chargeable'|'on_us'), shipping,
--                tax, terms, expires_at, turnaround_text }
--   p_discretionary_reason: required when a free-trial line needs a
--   discretionary grant (automatic welcome already consumed).
-- Returns the saved version totals. Sets the request to ready_to_quote.
-- ---------------------------------------------------------------------------
create or replace function public.save_quote_draft(
  p_request_id uuid,
  p_actor uuid,
  p_lines jsonb,
  p_header jsonb default '{}'::jsonb,
  p_discretionary_reason text default null
) returns jsonb
language plpgsql
as $$
declare
  v_req record;
  v_quote_id uuid;
  v_ver_id uuid;
  v_ver_num int;
  v_ver_status text;
  v_is_new boolean := false;
  v_el jsonb;
  v_idx int := 0;
  v_item_id uuid;
  v_mode text;
  v_cat text;
  v_qty numeric;
  v_price numeric;
  v_amount numeric;
  v_desc text;
  v_turn text;
  v_qri uuid;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_shipping numeric := 0;
  v_tax numeric := 0;
  v_shipping_mode text := 'chargeable';
  v_total numeric := 0;
  v_grant uuid;
  v_reason text := nullif(btrim(coalesce(p_discretionary_reason, '')), '');
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Provide at least one line.' using errcode = '22023';
  end if;

  -- Lock the request so concurrent prepare/edit cannot interleave.
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  -- Authorization: admin, or the manager this request is assigned to.
  if not exists (
        select 1 from public.user_role_assignments ura
        join public.system_roles sr on sr.id = ura.role_id
        where ura.profile_id = p_actor and sr.key = 'admin' and ura.revoked_at is null
      )
     and p_actor is distinct from v_req.assigned_manager_profile_id then
    raise exception 'You can only prepare quotes for your assigned requests.' using errcode = '42501';
  end if;

  -- Only a pre-send request can be prepared/edited as a draft.
  if v_req.status not in ('submitted','under_review','awaiting_customer_information','ready_to_quote') then
    raise exception 'This request is in "%" and cannot be edited as a draft.', v_req.status
      using errcode = '22023';
  end if;

  -- Find or create the quote.
  select id into v_quote_id from public.quotes where quote_request_id = p_request_id;
  if v_quote_id is null then
    insert into public.quotes (quote_request_id, created_by)
      values (p_request_id, p_actor) returning id into v_quote_id;
  end if;

  -- Target version: an existing draft if present, else a new draft version.
  select qv.id, qv.version_number, qv.status
    into v_ver_id, v_ver_num, v_ver_status
    from public.quotes q
    join public.quote_versions qv on qv.id = q.current_version_id
   where q.id = v_quote_id;

  if v_ver_id is null or v_ver_status <> 'draft' then
    v_ver_num := coalesce(
      (select max(version_number) from public.quote_versions where quote_id = v_quote_id), 0) + 1;
    insert into public.quote_versions (quote_id, version_number, status, pricing_currency, created_by)
      values (v_quote_id, v_ver_num, 'draft', 'USD', p_actor)
      returning id into v_ver_id;
    v_is_new := true;
  end if;

  -- Drop any trial grants tied to the lines being replaced (draft only).
  delete from public.trial_grants
   where quote_version_item_id in (
     select id from public.quote_version_items where quote_version_id = v_ver_id);

  -- Replace the draft's line items.
  delete from public.quote_version_items where quote_version_id = v_ver_id;

  for v_el in select * from jsonb_array_elements(p_lines) with ordinality as t(e, ord)
  loop
    v_idx := v_idx + 1;
    v_desc := left(coalesce(v_el->>'description', ''), 500);
    if v_desc = '' then
      raise exception 'Line % needs a description.', v_idx using errcode = '22023';
    end if;
    v_qty := coalesce((v_el->>'quantity')::numeric, 1);
    v_price := coalesce((v_el->>'unit_price')::numeric, 0);
    v_mode := coalesce(v_el->>'pricing_mode', 'priced');
    v_cat := coalesce(v_el->>'service_category', 'digitizing');
    v_turn := coalesce(v_el->>'turnaround', p_header->>'turnaround_text');
    v_qri := nullif(v_el->>'quote_request_item_id', '')::uuid;

    if v_mode not in ('priced','free_trial') then
      raise exception 'Line %: invalid pricing mode.', v_idx using errcode = '22023';
    end if;
    if v_cat not in ('digitizing','vector_art','patches') then
      raise exception 'Line %: invalid service category.', v_idx using errcode = '22023';
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Line %: quantity must be greater than zero.', v_idx using errcode = '22023';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'Line %: unit price cannot be negative.', v_idx using errcode = '22023';
    end if;

    if v_mode = 'free_trial' then
      if v_cat <> 'digitizing' then
        raise exception 'Line %: free trial is only available for Digitizing.', v_idx using errcode = '22023';
      end if;
      v_price := 0;
      v_amount := 0;
    else
      v_amount := v_qty * v_price;
      if v_amount <= 0 then
        raise exception 'Line %: a priced line must be greater than $0.00.', v_idx using errcode = '22023';
      end if;
    end if;

    insert into public.quote_version_items
      (quote_version_id, line_number, quote_request_item_id, description,
       quantity, unit_price, amount, pricing_mode, service_category, turnaround)
    values (v_ver_id, v_idx, v_qri, v_desc, v_qty, v_price, v_amount, v_mode, v_cat, v_turn)
    returning id into v_item_id;

    if v_mode = 'free_trial' then
      -- Automatic welcome for the first eligible line; afterwards discretionary.
      v_grant := public.redeem_automatic_welcome(v_req.account_id, v_item_id);
      if v_grant is null then
        if v_reason is null then
          raise exception 'A free-trial line needs a discretionary reason once the automatic welcome trial has been used.'
            using errcode = '22023';
        end if;
        insert into public.trial_grants
          (identity_group_id, account_id, quote_version_item_id, grant_type, granted_by, reason)
        select gm.group_id, v_req.account_id, v_item_id, 'discretionary', p_actor, v_reason
          from public.customer_identity_group_members gm
         where gm.account_id = v_req.account_id
         limit 1;
      end if;
    end if;
  end loop;

  -- Header and totals.
  v_discount := coalesce((p_header->>'discount')::numeric, 0);
  v_shipping_mode := coalesce(p_header->>'shipping_mode', 'chargeable');
  if v_shipping_mode not in ('chargeable','on_us') then
    raise exception 'Invalid shipping mode.' using errcode = '22023';
  end if;
  v_shipping := case when v_shipping_mode = 'on_us' then 0
                    else coalesce((p_header->>'shipping')::numeric, 0) end;
  v_tax := coalesce((p_header->>'tax')::numeric, 0);
  if v_discount < 0 or v_shipping < 0 or v_tax < 0 then
    raise exception 'Discount, shipping and tax cannot be negative.' using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0) into v_subtotal
    from public.quote_version_items where quote_version_id = v_ver_id;
  v_total := v_subtotal - v_discount + v_shipping + v_tax;
  if v_total < 0 then
    raise exception 'Total cannot be negative.' using errcode = '22023';
  end if;

  update public.quote_versions
     set subtotal = v_subtotal, discount = v_discount, shipping = v_shipping,
         tax = v_tax, total = v_total, shipping_mode = v_shipping_mode,
         turnaround_text = nullif(p_header->>'turnaround_text', ''),
         terms = nullif(p_header->>'terms', ''),
         expires_at = nullif(p_header->>'expires_at', '')::timestamptz,
         updated_at = now()
   where id = v_ver_id;

  update public.quotes set current_version_id = v_ver_id where id = v_quote_id;
  update public.quote_requests
     set status = 'ready_to_quote', updated_at = now() where id = p_request_id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (p_actor,
          case when v_is_new then 'quote.prepared' else 'quote.draft_updated' end,
          'quote_request', p_request_id,
          jsonb_build_object('quote_id', v_quote_id, 'version_id', v_ver_id,
            'version_number', v_ver_num, 'total', v_total,
            'line_count', jsonb_array_length(p_lines), 'created', v_is_new));

  return jsonb_build_object(
    'quote_id', v_quote_id, 'version_id', v_ver_id, 'version_number', v_ver_num,
    'subtotal', v_subtotal, 'discount', v_discount, 'shipping', v_shipping,
    'tax', v_tax, 'total', v_total, 'is_new', v_is_new);
end;
$$;

revoke all on function public.save_quote_draft(uuid, uuid, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.save_quote_draft(uuid, uuid, jsonb, jsonb, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- accept_quote: atomically accept a sent quote and create exactly one order.
-- Idempotent: a repeat/concurrent accept returns the existing order.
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
begin
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  -- Only the submitting customer may accept.
  if v_req.submitted_by_profile_id is distinct from p_actor then
    raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
  end if;

  select id into v_quote_id from public.quotes where quote_request_id = p_request_id;

  -- Idempotent: an order already exists for this quote -> return it.
  select id into v_order_id from public.orders where quote_id = v_quote_id;
  if v_order_id is not null then
    return jsonb_build_object('order_id', v_order_id, 'status', 'converted_to_order',
      'idempotent', true);
  end if;

  if v_req.status <> 'quote_sent' then
    raise exception 'Quote is not in a sent state (currently %).', v_req.status
      using errcode = '22023';
  end if;

  select qv.* into v_ver
    from public.quotes q
    join public.quote_versions qv on qv.id = q.current_version_id
   where q.id = v_quote_id;

  if v_ver.id is null or v_ver.status <> 'sent' then
    raise exception 'Current quote version is not sent.' using errcode = '22023';
  end if;

  update public.quote_versions
     set status = 'accepted', accepted_at = now() where id = v_ver.id;
  update public.quote_requests
     set status = 'converted_to_order', updated_at = now() where id = p_request_id;

  insert into public.orders (quote_id, quote_version_id, account_id, total, status)
  values (v_quote_id, v_ver.id, v_req.account_id, v_ver.total, 'confirmed')
  returning id into v_order_id;

  insert into public.order_items
    (order_id, quote_version_item_id, description, quantity, unit_price, amount,
     pricing_mode, service_category, turnaround)
  select v_order_id, i.id, i.description, i.quantity, i.unit_price, i.amount,
         i.pricing_mode, i.service_category, i.turnaround
    from public.quote_version_items i
   where i.quote_version_id = v_ver.id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'quote.accepted', 'quote_request', p_request_id,
    jsonb_build_object('quote_id', v_quote_id, 'version_id', v_ver.id, 'order_id', v_order_id));

  return jsonb_build_object('order_id', v_order_id, 'status', 'converted_to_order',
    'idempotent', false);
end;
$$;

revoke all on function public.accept_quote(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_quote(uuid, uuid) to service_role;