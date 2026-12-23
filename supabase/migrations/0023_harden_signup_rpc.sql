-- ============================================================
-- Meridian Stitchworks — Harden create_customer_account_at_signup (Part 1)
-- Forward-only. Fixes:
--   * Removes unnecessary EXECUTE for anon/authenticated. The function is a
--     privileged, SECURITY DEFINER prober that provisions a customer account for
--     a user_id; only the trusted server-side path (service_role, used by the
--     signup route via the admin client) may invoke it.
--   * Validates the Auth user exists and has a profile, so an arbitrary or
--     non-existent user_id cannot provision an account.
--   * Makes provisioning idempotent per user (returns the existing account if the
--     user already owns one) so it cannot mint duplicate accounts.
-- Ownership stays postgres (trusted); search_path stays locked (public, pg_temp).
-- ============================================================

create or replace function public.create_customer_account_at_signup(
  p_user_id uuid,
  p_company_name text,
  p_user_email text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_group uuid;
  v_code text;
  v_domain text;
  v_name text := btrim(coalesce(p_company_name, ''));
  v_match_account uuid;
  v_match_group uuid;
  v_existing uuid;
  i int;
begin
  if p_user_id is null then
    raise exception 'user_id required' using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception 'company name required' using errcode = '22023';
  end if;

  -- Validate the Auth user and its profile: never provision for an arbitrary,
  -- non-existent, or profile-less identity.
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'auth user not found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'profile not found for user' using errcode = '22023';
  end if;

  -- Idempotent per user: if this identity already owns a customer account, return
  -- it instead of creating a second account for the same identity.
  select m.account_id into v_existing
  from public.customer_account_memberships m
  where m.profile_id = p_user_id and m.role = 'owner'
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  -- Extract email domain for identity signals
  v_domain := case
    when p_user_email is not null and position('@' in p_user_email) > 1
      then lower(split_part(p_user_email, '@', 2))
    else null
  end;

  -- 1. Create customer account with unique code (retry on collision)
  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code)
      values (v_name, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then
    raise exception 'could not allocate account code' using errcode = '22023';
  end if;

  -- 2. Create owner membership
  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, p_user_id, 'owner');

  -- 3. Record identity signals
  insert into public.customer_identity_signals(account_id, business_name, email_domain)
    values (v_account, v_name, v_domain);

  -- 4. Check for potential duplicate (company name match on different account)
  -- This creates a candidate for Admin review, NOT an automatic merge.
  select s.account_id into v_match_account
  from public.customer_identity_signals s
  where s.account_id <> v_account
    and s.business_name is not null
    and lower(s.business_name) = lower(v_name)
  order by s.created_at
  limit 1;

  if v_match_account is not null then
    select gm.group_id into v_match_group
    from public.customer_identity_group_members gm
    join public.customer_identity_groups g on g.id = gm.group_id
    where gm.account_id = v_match_account
      and g.status in ('provisional', 'confirmed')
    order by g.created_at
    limit 1;

    if v_match_group is not null then
      insert into public.activity_events(
        actor_profile_id, action, entity_type, entity_id, metadata
      ) values (
        p_user_id,
        'identity.duplicate_candidate',
        'customer_account',
        v_account,
        jsonb_build_object(
          'matched_account_id', v_match_account,
          'matched_group_id', v_match_group,
          'reason', 'same_business_name'
        )
      );
    end if;
  end if;

  -- 5. Create a NEW provisional identity group for this account
  insert into public.customer_identity_groups(label, status)
    values (v_name, 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;

-- Restrict privileged provisioning to the trusted server-side path only.
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from public;
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from anon;
revoke all on function public.create_customer_account_at_signup(uuid, text, text) from authenticated;
grant execute on function public.create_customer_account_at_signup(uuid, text, text) to service_role;

-- Ownership stays with the trusted privileged role (idempotent; preserves it).
alter function public.create_customer_account_at_signup(uuid, text, text) owner to postgres;
