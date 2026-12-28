-- 0095_phase3_order_signup_consolidation.sql
-- Consolidated forward-only replacement for the Phase 3 order-creation path and
-- the 4-argument customer-signup provisioning RPC.
--
-- Fixes applied here (in addition to 0090-0094, which remain as history):
--   * private.create_order_internal resolves quote requests by joining quotes to
--     quote_requests; returns order_reference; enforces business verification
--     for Quote First/Direct/Repeat; accepts null/0 repeat unit prices (uses the
--     approved arrangement) and requires direct-order activation only for Direct.
--   * public.accept_quote requires verification, returns order_reference, and
--     notifies the assigned Manager (or Admin/Owner when unassigned), with a
--     dedupe key so retries cannot duplicate the notification.
--   * public.create_direct_order / create_repeat_order require verification.
--   * create_customer_account_at_signup(email, password) fallback: full name is
--     optional; the account label falls back to the email local part, then
--     "Customer". The 4-arg RPC is service-role only and cannot assign roles.
--
-- Test/dev only. Forward-only migrations.

begin;

CREATE OR REPLACE FUNCTION private.create_order_internal(p_account_id uuid, p_origin text, p_quote_id uuid, p_quote_version_id uuid, p_parent_order_id uuid, p_items jsonb, p_actor uuid, p_idempotency_key text, p_require_verification boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_order_id uuid;
    v_order_ref text;
    v_existing uuid;
  v_account record;
    v_req_status text;
    v_req_account_id uuid;
    v_submitter_id uuid;
  v_ver_status text;
  v_ver_total numeric(12,2);
  v_ver_expires_at timestamptz;
  v_ver_quote_id uuid;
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
      into v_req_status, v_req_account_id, v_submitter_id
      from public.quotes q
      join public.quote_requests qr on qr.id = q.quote_request_id
     where q.id = p_quote_id;
    if not found then
      raise exception 'Quote not found.' using errcode = 'P0002';
    end if;
    if v_req_account_id is distinct from p_account_id then
      raise exception 'Quote does not belong to this account.' using errcode = '42501';
    end if;
    if v_submitter_id is distinct from p_actor then
      raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
    end if;
    if v_req_status <> 'quote_sent' then
      raise exception 'Quote is not in a sent state (currently %).', v_req_status using errcode = '22023';
    end if;

    select qv.status, qv.total, qv.expires_at, qv.quote_id
          into v_ver_status, v_ver_total, v_ver_expires_at, v_ver_quote_id
          from public.quote_versions qv where qv.id = p_quote_version_id;
        if v_ver_quote_id is distinct from p_quote_id then
          raise exception 'Quote version does not belong to this quote.' using errcode = '22023';
        end if;
        if v_ver_status <> 'sent' then
          raise exception 'Current quote version is not sent.' using errcode = '22023';
        end if;
        if v_ver_expires_at is not null and v_ver_expires_at <= now() then
                  raise exception 'Quote has expired.' using errcode = '22023';
                end if;
                if p_require_verification then
                  select v.status into v_verification
                    from public.customer_business_verifications v
                   where v.account_id = p_account_id;
                  if v_verification is distinct from 'verified' then
                    raise exception 'Business verification is required before creating an order.' using errcode = '42501';
                  end if;
                end if;

                insert into public.orders (quote_id, quote_version_id, account_id, total, status, origin)
                values (p_quote_id, p_quote_version_id, p_account_id, v_ver_total, 'confirmed', 'quote')
                returning id, order_reference into v_order_id, v_order_ref;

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
        'quote_version_id',p_quote_version_id,'total',v_ver_total));

    return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
          'status', 'confirmed', 'idempotent', false, 'origin', 'quote');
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

  if p_origin = 'direct' then
      select d.direct_orders_enabled into v_enabled
        from public.customer_account_direct_order_settings d
       where d.account_id = p_account_id;
      if not found or v_enabled is not true then
        raise exception 'Direct orders are not enabled for this account. Request a quote instead.' using errcode = '22023';
      end if;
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
    if (v_line->>'unit_price') is not null
           and (v_line->>'unit_price')::numeric is not null
           and (v_line->>'unit_price')::numeric <> 0
           and (v_line->>'unit_price')::numeric is distinct from v_arrangement.unit_price then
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
    ) returning id, order_reference into v_order_id, v_order_ref;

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

  return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
      'status', 'confirmed', 'idempotent', false, 'origin', p_origin, 'total', v_total);
end;
$function$;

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

create or replace function public.create_customer_account_at_signup(
  p_user_id uuid,
  p_company_name text,
  p_user_email text,
  p_full_name text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_group uuid;
  v_code text;
  v_domain text;
  v_name text := btrim(coalesce(p_company_name, ''));
  v_label text := btrim(coalesce(
      nullif(v_name, ''),
      nullif(btrim(coalesce(p_full_name, '')), ''),
      case
        when p_user_email is not null and position('@' in p_user_email) > 1
          then split_part(p_user_email, '@', 1)
        else null
      end,
      'Customer'
    ));
  v_match_account uuid;
  v_match_group uuid;
  v_existing uuid;
  i int;
begin
  if p_user_id is null then
    raise exception 'user_id required' using errcode = '22023';
  end if;
  -- Validate the Auth user and its profile: never provision for an arbitrary,
  -- non-existent, or profile-less identity.
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user not found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'profile not found for user' using errcode = '22023';
  end if;

  -- Idempotent per user: if this identity already owns a customer account, return
  -- it instead of creating a second account for the same identity.
  select m.account_id into v_existing
  from public.customer_account_memberships m
  where m.profile_id = p_user_id and m.role = 'owner'
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  -- Extract email domain for identity signals
  v_domain := case
    when p_user_email is not null and position('@' in p_user_email) > 1
      then lower(split_part(p_user_email, '@', 2))
    else null
  end;

  -- 1. Create customer account with unique code (retry on collision)
  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code)
      values (v_label, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then
    raise exception 'could not allocate account code' using errcode = '22023';
  end if;

  -- 2. Create owner membership
  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, p_user_id, 'owner');

  -- 3. Record identity signals. A missing company name leaves business_name NULL
  --    so the person's name is not recorded as a business identity.
  insert into public.customer_identity_signals(account_id, business_name, email_domain)
    values (v_account, nullif(v_name, ''), v_domain);

  -- 4. Check for potential duplicate (company name match on different account).
  --    Only a real company name can create a duplicate candidate.
  if v_name <> '' then
    select s.account_id into v_match_account
    from public.customer_identity_signals s
    where s.account_id <> v_account
      and s.business_name is not null
      and lower(s.business_name) = lower(v_name)
    order by s.created_at
    limit 1;

    if v_match_account is not null then
      select gm.group_id into v_match_group
      from public.customer_identity_group_members gm
      join public.customer_identity_groups g on g.id = gm.group_id
      where gm.account_id = v_match_account
        and g.status in ('provisional', 'confirmed')
      order by g.created_at
      limit 1;

      if v_match_group is not null then
        insert into public.activity_events(
          actor_profile_id, action, entity_type, entity_id, metadata
        ) values (
          p_user_id,
          'identity.duplicate_candidate',
          'customer_account',
          v_account,
          jsonb_build_object(
            'matched_account_id', v_match_account,
            'matched_group_id', v_match_group,
            'reason', 'same_business_name'
          )
        );
      end if;
    end if;
  end if;

  -- 5. Create a NEW provisional identity group for this account
  insert into public.customer_identity_groups(label, status)
    values (v_label, 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;


-- 0095: grants for the 4-argument signup RPC and final cleanup
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from public;
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from anon;
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from authenticated;
grant execute on function public.create_customer_account_at_signup(uuid, text, text, text) to service_role;
alter function public.create_customer_account_at_signup(uuid, text, text, text) owner to postgres;
commit;
