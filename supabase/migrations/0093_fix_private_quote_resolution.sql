-- 0093_fix_private_quote_resolution.sql
-- Fixes quote resolution in the private shared order operation: the previous
-- single-column select into a record left v_req holding the quote id, then
-- compared a uuid with a record. Resolve the quote request by joining quotes and
-- quote_requests directly.
--
-- Forward-only, test/dev only.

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