-- 0102: restore the 'quote.converted_to_order' workflow_event on quote acceptance.
--
-- Regression: 0091 (shared create_order_internal) and 0095/0096 (accept_quote
-- delegation) refactored acceptance and dropped the workflow_event that 0039
-- logged ('quote.converted_to_order', idempotency key 'quote.accepted:<request>').
-- 0096 restored only the 'quote.accepted' activity_event, so the request reached
-- converted_to_order but the workflow event - and the queue's completed_steps
-- (derived from workflow_events) - was missing. This redefines accept_quote to
-- emit the workflow_event in the same transaction, idempotently.
-- No authorization/security change; additive event logging only.
--
-- Forward-only. Test project only (apply_mig.mjs refuses non-test targets).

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

  -- Audit the acceptance itself (the shared creation path logs 'order.created';
  -- this restores the 'quote.accepted' contract on the quote_request entity).
  insert into public.activity_events(actor_profile_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'quote.accepted', 'quote_request', p_request_id,
    jsonb_build_object(
      'quote_id', (select id from public.quotes where quote_request_id = p_request_id),
      'version_id', v_ver.id,
      'order_id', v_order_id,
      'order_reference', v_order_ref
    ));

  -- Automation log (idempotent). Restores the 'quote.converted_to_order'
  -- workflow_event that 0039 logged and 0091/0095/0096 dropped.
  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values ('quote_request', p_request_id, 'quote.converted_to_order', 'accept_quote', p_actor, 'human',
    'quote.accepted:' || p_request_id::text,
    jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
      'quote_version_id', v_ver.id))
  on conflict (idempotency_key) do nothing;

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
