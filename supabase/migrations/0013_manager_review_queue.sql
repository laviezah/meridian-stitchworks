-- 0013_manager_review_queue.sql
-- Manager review queue + in-app notifications.
-- On quote_request submit: auto-assign the account's primary manager and enqueue
-- notifications for that manager and all admins. On status change: notify the
-- submitter (customer). All writes via SECURITY DEFINER so the customer-facing
-- insert path works without loosening RLS.

-- In-app inbox read state.
alter table public.notifications
  add column if not exists read_at timestamptz;

-- Inbox performance.
create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_profile_id, created_at desc);

-- RLS: a recipient may update their own notification; admins may read all.
-- Column-level: authenticated may only write read_at (no payload/spoofing).
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (recipient_profile_id = auth.uid())
  with check (recipient_profile_id = auth.uid());

drop policy if exists notifications_select_admin on public.notifications;
create policy notifications_select_admin on public.notifications
  for select to authenticated
  using (is_admin());

-- Resolve the primary active manager for an account.
create or replace function public.primary_manager_for_account(p_account uuid)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select mca.manager_profile_id
  from public.manager_client_assignments mca
  where mca.account_id = p_account
    and mca.status = 'active'
    and mca.ended_at is null
    and mca.assignment_type = 'primary'
  order by mca.assigned_at
  limit 1;
$$;

-- Enqueue one notification per active admin, keyed so it does not duplicate.
create or replace function public.notify_admins(p_event text, p_dedupe text, p_payload jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
  select ura.profile_id, p_event, 'in_app', 'queued',
         p_dedupe || ':' || ura.profile_id, p_payload
  from public.user_role_assignments ura
  join public.system_roles sr on sr.id = ura.role_id
  where sr.key = 'admin' and ura.revoked_at is null
  on conflict (dedupe_key) do nothing;
end;
$$;

-- Submit: assign primary manager, notify that manager + admins.
create or replace function public.trg_quote_request_assign_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_manager uuid;
begin
  if new.assigned_manager_profile_id is null then
    v_manager := public.primary_manager_for_account(new.account_id);
    if v_manager is not null then
      update public.quote_requests
         set assigned_manager_profile_id = v_manager, assigned_at = now()
       where id = new.id;
    end if;
  else
    v_manager := new.assigned_manager_profile_id;
  end if;

  if v_manager is not null then
    insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
    values (v_manager, 'quote_request.new', 'in_app', 'queued',
            'quote_request.new:' || new.id,
            jsonb_build_object('reference', new.reference, 'account_id', new.account_id,
                              'category', new.category, 'quote_request_id', new.id))
    on conflict (dedupe_key) do nothing;
  end if;

  perform public.notify_admins('quote_request.new', 'quote_request.new:' || new.id,
    jsonb_build_object('reference', new.reference, 'account_id', new.account_id,
                      'category', new.category, 'quote_request_id', new.id));
  return new;
end;
$$;

drop trigger if exists trg_quote_request_assign_notify on public.quote_requests;
create trigger trg_quote_request_assign_notify
  after insert on public.quote_requests
  for each row execute function public.trg_quote_request_assign_notify();

-- Status change: notify the submitter (customer). Fires only when status moves.
create or replace function public.trg_quote_request_status_notify()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status is distinct from old.status then
    insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
    values (new.submitted_by_profile_id, 'quote_request.status_changed', 'in_app', 'queued',
            'quote_request.status:' || new.id || ':' || new.status,
            jsonb_build_object('reference', new.reference, 'status', new.status,
                              'quote_request_id', new.id))
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_quote_request_status_notify on public.quote_requests;
create trigger trg_quote_request_status_notify
  after update on public.quote_requests
  for each row execute function public.trg_quote_request_status_notify();
