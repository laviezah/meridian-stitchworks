-- 0044_consolidate_assignment_and_revision_references.sql
-- Round 41 consolidation:
--   1) ONE assignment path. The old trg_quote_request_assign_notify (0013/0014)
--      assigned to the primary manager AND notified the manager + admins; the
--      0039/0042/0043 automate trigger also assigned (least-loaded) and notified
--      the manager. Two triggers meant double assignment/notification and a
--      least-loaded manager could override the customer's primary Manager.
--      The automate trigger is now the single owner: it assigns the account's
--      PRIMARY manager (fallback: an active manager assigned to the account),
--      logs created/assigned/unassigned workflow events, and notifies the manager
--      and admins once each (per-recipient dedupe). The old assign trigger and
--      its function are dropped. The status-change notification trigger stays:
--      it is the customer-facing status update path and does not duplicate the
--      creation notifications.
--   2) RE-XXXX is generated only for genuine customer revision requests, not for
--      every quote version after the first. quote_versions.is_revision marks the
--      version created by a customer revision; the trigger assigns RE only then.
--      Internal draft edits/sends do not consume an RE number.

-- 1) Mark genuine revisions on the version row.
alter table public.quote_versions add column if not exists is_revision boolean not null default false;

-- 2) RE only when the inserted version is a customer revision.
create or replace function public.quote_versions_set_revision_reference()
returns trigger
language plpgsql
as $$
begin
  -- A genuine revision (customer-requested) gets RE-XXXX. Internal quote
  -- versions (manager edits, re-sends) intentionally do not.
  if new.is_revision and (new.revision_reference is null or new.revision_reference = '') then
    new.revision_reference := public.ref_prefix('RE', nextval('public.re_ref_seq'));
  end if;
  return new;
end;
$$;

comment on column public.quote_versions.is_revision is
  'True when this version was created in response to a customer revision request (the only versions that receive RE-XXXX).';

-- 3) Single assignment/notification path: primary manager for the account.
create or replace function private.quote_requests_automate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager uuid;
begin
  -- Assign the customer's primary Manager; fall back to an active manager
  -- assigned to the account (least-loaded) only when no primary exists.
  if new.assigned_manager_profile_id is null then
    select mca.manager_profile_id into v_manager
      from public.manager_client_assignments mca
     where mca.account_id = new.account_id
       and mca.status = 'active'
       and mca.ended_at is null
       and mca.assignment_type = 'primary'
     order by mca.assigned_at
     limit 1;

    if v_manager is null then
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
    end if;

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

  if new.assigned_manager_profile_id is not null then
    insert into public.workflow_events
      (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
    values ('quote_request', new.id, 'quote.request.assigned', 'assign_primary_manager',
      null, 'system',
      'quote.request.assigned:' || new.id::text,
      jsonb_build_object('assigned_manager_profile_id', new.assigned_manager_profile_id,
        'assignment_type', 'primary'))
    on conflict (idempotency_key) do nothing;

    -- Manager notification (per-recipient dedupe).
    insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
    values (new.assigned_manager_profile_id, 'quote_request.new', 'in_app', 'queued',
      'quote_request.new:' || new.id::text || ':' || new.assigned_manager_profile_id::text,
      jsonb_build_object('reference', new.reference, 'category', new.category,
        'action', 'review and send the quote to the client'))
    on conflict (dedupe_key) do nothing;
  else
    insert into public.workflow_events
      (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
    values ('quote_request', new.id, 'quote.request.unassigned', 'no_manager_for_account',
      null, 'system',
      'quote.request.unassigned:' || new.id::text,
      jsonb_build_object('reference', new.reference, 'category', new.category))
    on conflict (idempotency_key) do nothing;
  end if;

  -- Owner/Admin notification (per-admin dedupe), assigned or unassigned.
  insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
  select a.profile_id,
         case when new.assigned_manager_profile_id is null
              then 'quote.request.unassigned' else 'quote_request.new' end,
         'in_app', 'queued',
         'quote_request.new:' || new.id::text || ':' || a.profile_id::text,
         jsonb_build_object('reference', new.reference, 'category', new.category,
           'account_id', new.account_id,
           'quote_request_id', new.id,
           'assigned_manager_profile_id', new.assigned_manager_profile_id,
           'action', case when new.assigned_manager_profile_id is null
                         then 'assign a manager to this request'
                         else 'review the new request' end)
    from public.user_role_assignments a
    join public.system_roles sr on sr.id = a.role_id
   where sr.key = 'admin' and a.revoked_at is null
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function private.quote_requests_automate() from public;
grant execute on function private.quote_requests_automate() to authenticated, service_role;

-- Remove the duplicate assignment/notification trigger and its function.
drop trigger if exists trg_quote_request_assign_notify on public.quote_requests;
drop function if exists public.trg_quote_request_assign_notify();

-- Keep the customer-facing status-change notification (0014) as the only
-- status notification; it does not duplicate creation notifications.