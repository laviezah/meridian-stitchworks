-- ============================================================
-- Meridian Stitchworks — 0035: Duplicate-business signup hold BEFORE account
-- creation, plus an Admin/service resolution path.
-- Forward-only. Fixes:
--   * Prior behavior (audit Q16 / Round 29): create_customer_account_at_signup
--     created the customer account + owner membership + identity signal +
--     provisional group FIRST, and only then recorded a duplicate candidate.
--     Ambiguous/duplicate signups still received a full account and membership,
--     with no hold and no Admin resolution.
--   * Now: a duplicate/ambiguous identity (same normalized business name OR the
--     same email on another account) is detected BEFORE anything is created. It
--     records a restricted pending hold + audit event and returns NULL (no
--     account/membership/group/signal). email_domain alone is NOT sufficient to
--     hold or grant (per the rule); only name or exact-email matches hold.
--   * resolve_signup_hold (SECURITY DEFINER, service_role or Admin): 'link' the
--     held user to an existing account, or 'approve_new'/'separate' to provision
--     a new account for the held user — with audit.
--   * Idempotent per user (unchanged); a retry while a hold is pending returns NULL.
-- Ownership stays postgres (trusted); search_path locked; writes via definer/service.
-- ============================================================

-- 1. Holds table
create table if not exists public.customer_signup_holds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  business_name text not null,
  email_domain text,
  email_hash text,
  matched_account_id uuid,
  matched_group_id uuid,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending','resolved_linked','resolved_new','resolved_separate')),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz
);
create unique index if not exists customer_signup_holds_one_pending_per_user
  on public.customer_signup_holds (user_id) where status = 'pending';
create index if not exists customer_signup_holds_matched_account_idx
  on public.customer_signup_holds (matched_account_id) where matched_account_id is not null;

-- 2. email_hash on signals for exact-email duplicate detection
alter table public.customer_identity_signals add column if not exists email_hash text;
create index if not exists customer_identity_signals_email_hash_idx
  on public.customer_identity_signals (email_hash) where email_hash is not null;

-- 3. RLS + grants on holds (no direct client access; Admin read-only; writes via definer/service)
alter table public.customer_signup_holds enable row level security;
revoke all on public.customer_signup_holds from anon, authenticated;
grant select on public.customer_signup_holds to authenticated;
drop policy if exists customer_signup_holds_admin_select on public.customer_signup_holds;
create policy customer_signup_holds_admin_select on public.customer_signup_holds
  for select to authenticated using (public.is_admin());

-- 4. create_customer_account_at_signup: hold BEFORE creating on duplicate/ambiguous
create or replace function public.create_customer_account_at_signup(
  p_user_id uuid, p_company_name text, p_user_email text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_account uuid; v_group uuid; v_code text; v_domain text; v_email_hash text;
  v_name text := btrim(coalesce(p_company_name, ''));
  v_match_account uuid; v_match_group uuid; v_existing uuid; v_hold uuid;
  v_reason text; i int;
begin
  if p_user_id is null then
    raise exception 'user_id required' using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception 'company name required' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user not found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'profile not found for user' using errcode = '22023';
  end if;

  -- idempotent per user: existing owner account wins
  select m.account_id into v_existing
  from public.customer_account_memberships m
  where m.profile_id = p_user_id and m.role = 'owner' limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  -- already held (retry) -> stay held, do not duplicate the hold
  select h.id into v_hold from public.customer_signup_holds h
  where h.user_id = p_user_id and h.status = 'pending' limit 1;
  if v_hold is not null then
    return null;
  end if;

  v_domain := case
    when p_user_email is not null and position('@' in p_user_email) > 1
      then lower(split_part(p_user_email, '@', 2))
    else null
  end;
  v_email_hash := case
    when p_user_email is not null
      then encode(extensions.digest(lower(p_user_email), 'sha256'), 'hex')
    else null
  end;

  -- DUPLICATE / AMBIGUOUS CHECK BEFORE CREATING ANYTHING.
  -- Hold when another account has the same normalized business name OR the same
  -- email. email_domain alone is not sufficient (per rule) and is not held on.
  select s.account_id into v_match_account
  from public.customer_identity_signals s
  where s.business_name is not null and lower(s.business_name) = lower(v_name)
  limit 1;
  if v_match_account is null and v_email_hash is not null then
    select s.account_id into v_match_account
    from public.customer_identity_signals s
    where s.email_hash = v_email_hash
    limit 1;
  end if;

  if v_match_account is not null then
    select case
      when exists (select 1 from public.customer_identity_signals s2
        where s2.account_id = v_match_account and s2.business_name is not null
        and lower(s2.business_name) = lower(v_name))
      then 'duplicate_business_name' else 'duplicate_email' end
    into v_reason;

    select gm.group_id into v_match_group
    from public.customer_identity_group_members gm
    join public.customer_identity_groups g on g.id = gm.group_id
    where gm.account_id = v_match_account and g.status in ('provisional', 'confirmed')
    order by g.created_at limit 1;

    insert into public.customer_signup_holds
      (user_id, business_name, email_domain, email_hash, matched_account_id, matched_group_id, reason)
    values (p_user_id, v_name, v_domain, v_email_hash, v_match_account, v_match_group, v_reason)
    returning id into v_hold;

    insert into public.activity_events (actor_profile_id, action, entity_type, entity_id, metadata)
    values (p_user_id, 'identity.duplicate_hold', 'customer_signup_hold', v_hold,
      jsonb_build_object('matched_account_id', v_match_account, 'matched_group_id', v_match_group, 'reason', v_reason));

    return null; -- held; no account/membership/group/signal created
  end if;

  -- no duplicate: create account + membership + signal + provisional group (unchanged)
  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code) values (v_name, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then
    raise exception 'could not allocate account code' using errcode = '22023';
  end if;

  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, p_user_id, 'owner');
  insert into public.customer_identity_signals(account_id, business_name, email_domain, email_hash)
    values (v_account, v_name, v_domain, v_email_hash);
  insert into public.customer_identity_groups(label, status) values (v_name, 'provisional')
    returning id into v_group;
  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;

-- re-assert grants (service_role only; anon/authenticated revoked)
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from public;
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from anon;
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from authenticated;
grant execute on function public.create_customer_account_at_signup(uuid, text, text) to service_role;
alter function public.create_customer_account_at_signup(uuid, text, text) owner to postgres;

-- 5. Admin/service resolution: link to an existing account, or approve a new separate account
create or replace function public.resolve_signup_hold(
  p_hold_id uuid, p_decision text, p_target_account_id uuid default null, p_note text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hold record; v_account uuid; v_group uuid; v_code text; v_user uuid; v_name text;
  v_domain text; v_email_hash text; i int; v_actor uuid;
begin
  -- authorization: trusted service_role, or an authenticated Admin
  if auth.role() <> 'service_role' then
    if auth.uid() is null or not public.is_admin(auth.uid()) then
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
end $$;

revoke all on function public.resolve_signup_hold(uuid, text, uuid, text) from public;
grant execute on function public.resolve_signup_hold(uuid, text, uuid, text) to service_role, authenticated;
alter function public.resolve_signup_hold(uuid, text, uuid, text) owner to postgres;