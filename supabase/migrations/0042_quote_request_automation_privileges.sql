-- 0042_quote_request_automation_privileges.sql
-- Fixes two production blockers found by the round-40 E2E:
--   1) The sequential-reference trigger calls nextval(qt_ref_seq/...), but the
--      authenticated role has no USAGE on the sequences -> every customer submit
--      fails with 42501 "permission denied for sequence qt_ref_seq".
--   2) The automation trigger inserts into workflow_events / notifications while
--      running as the customer. workflow_events has RLS off (ok), but
--      notifications has RLS on with no INSERT policy, so the assignment
--      notification was silently swallowed by the trigger's exception block.
--
-- Fix: grant sequence usage, and move the trigger body into a SECURITY DEFINER
-- function in the non-exposed `private` schema (locked search_path, all objects
-- schema-qualified). The trigger fires for the customer's insert but the writes
-- run as the table owner, so notifications/events persist instead of failing
-- silently. Same behavior for admin/service inserts.

create schema if not exists private;
revoke all on schema private from public;

grant usage, select on sequence public.qt_ref_seq, public.or_ref_seq, public.re_ref_seq to authenticated;

create or replace function private.quote_requests_automate()
returns trigger
language plpgsql
security definer
set search_path = ''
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

revoke all on function private.quote_requests_automate() from public;
grant execute on function private.quote_requests_automate() to authenticated, service_role;

drop trigger if exists quote_requests_automate_trg on public.quote_requests;
drop function if exists public.quote_requests_automate();

create trigger quote_requests_automate_trg
  before insert on public.quote_requests
  for each row execute function private.quote_requests_automate();