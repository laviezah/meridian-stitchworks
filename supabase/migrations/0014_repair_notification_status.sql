-- 0014_repair_notification_status.sql
-- 0013 used 'pending' for notifications.status, but the column CHECK allows
-- queued/sent/failed/bounced. Recreate the functions with 'queued' so the live
-- database matches the corrected 0013 source.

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
