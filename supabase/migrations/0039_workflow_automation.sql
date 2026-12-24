-- 0039_workflow_automation.sql
-- Event-driven quote-to-order workflow automation.
-- Fixes the admin role lookup from 0038 (user_role_assignments.role_id -> system_roles.key)
-- and adds:
--   1. workflow_events: append-only automation log with a unique idempotency_key
--      (on conflict do nothing -> automated actions cannot duplicate).
--   2. Auto-assignment on quote request insert: an unassigned request is assigned
--      to the least-loaded active manager (fewest open requests), or left unassigned
--      and routed to Admin/Owner when no managers exist. Emits a workflow_event and
--      an idempotent notification to the assignee (or admins when unassigned).
--   3. accept_quote: logs a 'quote.accepted' workflow_event and converts to OR-0001
--      (order_reference) idempotently. Notification failure never rolls back the order.
--   4. quote_workflow_status(p_request_id): returns current status, who acts next,
--      the required action, and the completed steps (drives the dashboard/next-action).
-- Forward-only; does not edit applied migrations.

-- 1) Automation event log ----------------------------------------------------
create table if not exists public.workflow_events (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id uuid not null,
  event_type text not null,
  action text not null,
  actor_profile_id uuid,
  actor_type text not null default 'system', -- 'system' | 'human'
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists workflow_events_entity_idx
  on public.workflow_events (entity_type, entity_id, created_at desc);

-- 2) Recreate accept_quote with the correct admin role join + workflow_event --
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
  v_manager_id uuid;
begin
  select * into v_req from public.quote_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.' using errcode = 'P0002';
  end if;

  if v_req.submitted_by_profile_id is distinct from p_actor then
    raise exception 'Only the submitting customer can accept this quote.' using errcode = '42501';
  end if;

  select id into v_quote_id from public.quotes where quote_request_id = p_request_id;

  -- Idempotent replay: return the existing order + its OR reference.
  select id, order_reference into v_order_id, v_order_ref
    from public.orders where quote_id = v_quote_id;
  if v_order_id is not null then
    return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
      'status', 'converted_to_order', 'idempotent', true);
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

  if v_ver.expires_at is not null and v_ver.expires_at <= now() then
    raise exception 'Quote has expired.' using errcode = '22023';
  end if;

  -- Acceptance + Order creation (OR-0001 via 0037 trigger) in this transaction.
  update public.quote_versions
     set status = 'accepted', accepted_at = now() where id = v_ver.id;
  update public.quote_requests
     set status = 'converted_to_order', updated_at = now() where id = p_request_id;

  insert into public.orders (quote_id, quote_version_id, account_id, total, status)
  values (v_quote_id, v_ver.id, v_req.account_id, v_ver.total, 'confirmed')
  returning id, order_reference into v_order_id, v_order_ref;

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
    jsonb_build_object('quote_id', v_quote_id, 'version_id', v_ver.id,
      'order_id', v_order_id, 'order_reference', v_order_ref));

  -- Automation log (idempotent).
  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values ('quote_request', p_request_id, 'quote.converted_to_order', 'accept_quote', p_actor, 'human',
    'quote.accepted:' || p_request_id::text,
    jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
      'quote_version_id', v_ver.id))
  on conflict (idempotency_key) do nothing;

  -- Notify the assigned Manager (plan production jobs); if unassigned, Admin/Owner.
  -- Best-effort: a notification failure does not roll back the saved order.
  v_manager_id := v_req.assigned_manager_profile_id;
  begin
    if v_manager_id is not null then
      insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
      values (v_manager_id, 'quote.accepted', 'in_app', 'queued',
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
    null; -- notification failure must not roll back the order
  end;

  return jsonb_build_object('order_id', v_order_id, 'order_reference', v_order_ref,
    'status', 'converted_to_order', 'idempotent', false);
end;
$$;

revoke all on function public.accept_quote(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_quote(uuid, uuid) to service_role;

-- 3) Auto-assignment on quote request insert ---------------------------------
create or replace function public.quote_requests_automate()
returns trigger
language plpgsql
as $$
declare
  v_manager uuid;
begin
  -- Auto-assign to the least-loaded active manager when unassigned.
  if new.assigned_manager_profile_id is null then
    select ua.profile_id into v_manager
      from public.user_role_assignments ua
      join public.system_roles sr on sr.id = ua.role_id
      left join lateral (
        select count(*) as open_count
          from public.quote_requests q
         where q.assigned_manager_profile_id = ua.profile_id
           and q.status not in ('converted_to_order', 'declined', 'expired')
      ) oc on true
     where sr.key = 'manager' and ua.revoked_at is null
     order by oc.open_count asc, ua.profile_id asc
     limit 1;

    if v_manager is not null then
      new.assigned_manager_profile_id := v_manager;
      new.assigned_at := now();
    end if;
  end if;

  -- Automation log (idempotent).
  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values ('quote_request', new.id, 'quote.request.created', 'auto_assign_on_create',
    null, 'system',
    'quote.request.created:' || new.id::text,
    jsonb_build_object('reference', new.reference, 'category', new.category,
      'assigned_manager_profile_id', new.assigned_manager_profile_id))
  on conflict (idempotency_key) do nothing;

  -- Notification to the assignee (or Admin/Owner when unassigned). Idempotent.
  begin
    if new.assigned_manager_profile_id is not null then
      insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
      values (new.assigned_manager_profile_id, 'quote.request.assigned', 'in_app', 'queued',
        'quote.request.assigned:' || new.id::text,
        jsonb_build_object('reference', new.reference, 'category', new.category,
          'action', 'review and send the quote to the client'))
      on conflict (dedupe_key) do nothing;
    else
      insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
      select a.profile_id, 'quote.request.unassigned', 'in_app', 'queued',
        'quote.request.unassigned:' || new.id::text,
        jsonb_build_object('reference', new.reference, 'category', new.category,
          'action', 'assign a manager to this request')
        from public.user_role_assignments a
        join public.system_roles sr on sr.id = a.role_id
       where sr.key = 'admin' and a.revoked_at is null
      on conflict (dedupe_key) do nothing;
    end if;
  exception when others then
    null; -- notification failure must not roll back the request
  end;

  return new;
end;
$$;

drop trigger if exists quote_requests_automate_trg on public.quote_requests;
create trigger quote_requests_automate_trg
  before insert on public.quote_requests
  for each row execute function public.quote_requests_automate();

-- 4) Next-action / dashboard status -------------------------------------------
create or replace function public.quote_workflow_status(p_request_id uuid)
returns jsonb
language sql
stable
as $$
  with req as (
    select id, reference, category, status, assigned_manager_profile_id, account_id,
      submitted_by_profile_id, created_at
      from public.quote_requests where id = p_request_id
  ),
  steps as (
    select event_type, action, actor_type, created_at, payload
      from public.workflow_events
     where entity_type = 'quote_request' and entity_id = p_request_id
     order by created_at
  )
  select jsonb_build_object(
    'request_id', p_request_id,
    'reference', req.reference,
    'category', req.category,
    'status', req.status,
    'assigned_manager_profile_id', req.assigned_manager_profile_id,
    'next',
      case req.status
        when 'submitted' then jsonb_build_object(
          'actor', 'manager', 'action', 'review requirements and send a quote',
          'why', 'new request awaiting review')
        when 'under_review' then jsonb_build_object(
          'actor', 'manager', 'action', 'finalize and send the quote to the client',
          'why', 'review in progress')
        when 'quote_sent' then jsonb_build_object(
          'actor', 'customer', 'action', 'accept the quote to convert to an order',
          'why', 'quote awaiting client acceptance')
        when 'converted_to_order' then jsonb_build_object(
          'actor', 'system', 'action', 'none', 'why', 'converted to order (OR reference issued)')
        else jsonb_build_object('actor', 'system', 'action', 'none', 'why', 'terminal state: ' || req.status)
      end,
    'completed_steps',
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'step', s.event_type, 'action', s.action, 'by', s.actor_type, 'at', s.created_at)
          order by s.created_at)
        from steps s
      ), '[]'::jsonb)
  )
  from req;
$$;

revoke all on function public.quote_workflow_status(uuid) from public, anon, authenticated;
grant execute on function public.quote_workflow_status(uuid) to service_role;