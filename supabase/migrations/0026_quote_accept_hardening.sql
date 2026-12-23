-- 0026_quote_accept_hardening.sql
-- Quote Acceptance hardening (forward-only). Replaces accept_quote with an
-- equivalent, hardened implementation:
--   * Row-level lock on the quote request serializes concurrent accepts (no dup Orders;
--     the unique constraints order_one_per_quote / orders_one_per_quote_version are the backstop).
--   * Actor must be the submitting customer (p_actor == submitted_by_profile_id); the RPC is
--     service_role-only, and the API passes the session user id (not a body field), so the
--     actor cannot be forged.
--   * Idempotent: returns the existing Order if one already exists for the quote (retries/races).
--   * ACCEPTANCE + ORDER + LINE ITEMS + AUDIT happen in ONE transaction (function body).
--   * NEW: rejects acceptance when the sent version has EXPIRED (expires_at in the past).
-- The quote/order ownership is explicit: the order is built from the request's account and the
-- quote's current version (quote.quote_request_id = p_request_id), so it cannot attach to a
-- different customer/quote.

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
  -- Serialize concurrent acceptances on the request row.
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  -- Only the submitting customer may accept (actor cannot be forged).
  if v_req.submitted_by_profile_id is distinct from p_actor then
    raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
  end if;

  select id into v_quote_id from public.quotes where quote_request_id = p_request_id;

  -- Idempotent: an order already exists for this quote -> return it (retry/race).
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

  -- NEW: expiry gate. An expired quote cannot be accepted.
  if v_ver.expires_at is not null and v_ver.expires_at <= now() then
    raise exception 'Quote has expired.' using errcode = '22023';
  end if;

  -- Acceptance + Order creation in this single transaction.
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