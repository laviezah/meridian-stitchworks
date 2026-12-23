-- Fix resolve_signup_hold admin guard (forward-only).
--
-- Defect: the function called public.is_admin(auth.uid()), but is_admin() takes NO
-- arguments and reads auth.uid() internally. As a result the authenticated admin
-- guard was broken for EVERY authenticated caller (admin or not): the function
-- errored with "function public.is_admin(uuid) does not exist" instead of either
-- allowing an admin or returning a clean 42501. Only the service_role path (which
-- skips the check) worked.
--
-- Fix: call the no-arg is_admin() helper, which already evaluates auth.uid().
-- Behavior now: service_role proceeds; an authenticated admin proceeds; any other
-- authenticated caller raises 42501 'admin approval required' (clean denial).
-- The rest of the logic is unchanged.

CREATE OR REPLACE FUNCTION public.resolve_signup_hold(
  p_hold_id uuid,
  p_decision text,
  p_target_account_id uuid DEFAULT NULL::uuid,
  p_note text DEFAULT NULL::text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_hold record; v_account uuid; v_group uuid; v_code text; v_user uuid; v_name text;
  v_domain text; v_email_hash text; i int; v_actor uuid;
begin
  -- authorization: trusted service_role or an authenticated Admin
  if auth.role() <> 'service_role' then
    if auth.uid() is null or not public.is_admin() then
      raise exception 'admin approval required' using errcode = '42501';
    end if;
  end if;
  v_actor := auth.uid();

  if p_decision not in ('link', 'approve_new', 'separate') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;

  select * into v_hold from public.customer_signup_holds where id = p_hold_id for update;
  if v_hold is null then
    raise exception 'hold not found' using errcode = '22023';
  end if;
  if v_hold.status <> 'pending' then
    raise exception 'hold already resolved' using errcode = '22023';
  end if;

  v_user := v_hold.user_id; v_name := v_hold.business_name;
  v_domain := v_hold.email_domain; v_email_hash := v_hold.email_hash;

  if p_decision = 'link' then
    if p_target_account_id is null then
      raise exception 'target account required for link' using errcode = '22023';
    end if;
    insert into public.customer_account_memberships (account_id, profile_id, role)
      select p_target_account_id, v_user, 'admin'
      where not exists (select 1 from public.customer_account_memberships m
        where m.account_id = p_target_account_id and m.profile_id = v_user);
    update public.customer_signup_holds
      set status = 'resolved_linked', resolved_by = v_actor, resolved_at = now(),
        resolution_note = coalesce(p_note, 'linked to existing account')
      where id = p_hold_id;
    insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    values (v_actor, 'identity.hold_resolved_linked', 'customer_signup_hold', p_hold_id,
      jsonb_build_object('target_account_id', p_target_account_id, 'held_user_id', v_user));
    return 'linked';
  end if;

  -- approve_new / separate: provision a new account for the held user (Admin-authorized)
  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code) values (v_name, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then
    raise exception 'could not allocate account code' using errcode = '22023';
  end if;
  insert into public.customer_account_memberships (account_id, profile_id, role)
    values (v_account, v_user, 'owner');
  insert into public.customer_identity_signals (account_id, business_name, email_domain, email_hash)
    values (v_account, v_name, v_domain, v_email_hash);
  insert into public.customer_identity_groups (label, status) values (v_name, 'provisional')
    returning id into v_group;
  insert into public.customer_identity_group_members (group_id, account_id)
    values (v_group, v_account);

  update public.customer_signup_holds
    set status = 'resolved_new', resolved_by = v_actor, resolved_at = now(),
      resolution_note = coalesce(p_note, 'approved new separate account')
    where id = p_hold_id;
  insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'identity.hold_resolved_new', 'customer_signup_hold', p_hold_id,
    jsonb_build_object('new_account_id', v_account, 'held_user_id', v_user));
  return 'new';
end $function$;