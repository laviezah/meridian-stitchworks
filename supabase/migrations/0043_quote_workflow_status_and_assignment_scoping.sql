-- 0043_quote_workflow_status_and_assignment_scoping.sql
-- Two gaps exposed by the round-40 E2E:
--   1) Auto-assignment picked ANY active manager, not one assigned to the
--      request's account. A manager without a client assignment could receive
--      the request but could not see it in their queue (RLS scopes the queue by
--      client assignment) or send its quote. Scope candidates to active
--      manager_client_assignments for the request's account; with no assigned
--      manager, leave it unassigned and notify Admin/Owner.
--   2) quote_workflow_status() treated ready_to_quote and
--      awaiting_customer_information as terminal ("no action"). Both are manager
--      actions: finalize/send the quote, and follow up with the client.

-- 1) Assignment scoping (private definer trigger, same logic as 0042).
create or replace function private.quote_requests_automate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager uuid;
begin
  -- Auto-assign to the least-loaded manager actively assigned to this account.
  if new.assigned_manager_profile_id is null then
    select ua.profile_id into v_manager
      from public.user_role_assignments ua
      join public.system_roles sr on sr.id = ua.role_id
      join public.manager_client_assignments mca
        on mca.manager_profile_id = ua.profile_id
       and mca.account_id = new.account_id
       and mca.status = 'active'
       and mca.ended_at is null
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

revoke all on function private.quote_requests_automate() from public;
grant execute on function private.quote_requests_automate() to authenticated, service_role;

-- 2) Next-action states: ready_to_quote and awaiting_customer_information are
--    manager actions, not terminal states.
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
        when 'ready_to_quote' then jsonb_build_object(
          'actor', 'manager', 'action', 'finalize and send the quote to the client',
          'why', 'quote draft ready for manager review/send')
        when 'awaiting_customer_information' then jsonb_build_object(
          'actor', 'manager', 'action', 'follow up with the client and resume review',
          'why', 'awaiting client information')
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

-- Batch wrapper is unchanged but must call the updated single-request function.
create or replace function public.quote_workflow_status_batch(p_ids uuid[])
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(s.workflow order by s.request_id), '[]'::jsonb)
  from (
    select r.id as request_id, public.quote_workflow_status(r.id) as workflow
      from public.quote_requests r
     where r.id = any(p_ids)
  ) s;
$$;

revoke all on function public.quote_workflow_status_batch(uuid[]) from public, anon, authenticated;
grant execute on function public.quote_workflow_status_batch(uuid[]) to service_role;