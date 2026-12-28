-- Meridian Stitchworks — Phase 2: simplified signup and quote-request authorization
--
-- Fixes:
--   * Adds a 4-argument overload of create_customer_account_at_signup that makes
--     the company name optional. When it is absent the account is named after the
--     authenticated user's full name (a person, not a fabricated business), the
--     business-name signal is left NULL so it cannot create false duplicate
--     candidates, and the identity-group label is the account label.
--   * The 3-argument function is unchanged and still requires a company name
--     (existing callers/tests keep their contract).
--   * Restricts quote_requests INSERT to profiles with a confirmed email and an
--     active membership in the target account. Account IDs from the browser are
--     never trusted; the database re-checks membership and email verification.
--
-- Forward-only. Preserves 0081/0082. Test project only.

drop function if exists public.create_customer_account_at_signup(uuid, text, text, text);

create function public.create_customer_account_at_signup(
  p_user_id uuid,
  p_company_name text,
  p_user_email text,
  p_full_name text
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
  v_label text := btrim(coalesce(nullif(v_name, ''), nullif(btrim(coalesce(p_full_name, '')), '')));
  v_match_account uuid;
  v_match_group uuid;
  v_existing uuid;
  i int;
begin
  if p_user_id is null then
    raise exception 'user_id required' using errcode = '22023';
  end if;
  if v_label = '' then
    raise exception 'account name required' using errcode = '22023';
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
      values (v_label, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then
    raise exception 'could not allocate account code' using errcode = '22023';
  end if;

  -- 2. Create owner membership
  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, p_user_id, 'owner');

  -- 3. Record identity signals. A missing company name leaves business_name NULL
  --    so the person's name is not recorded as a business identity.
  insert into public.customer_identity_signals(account_id, business_name, email_domain)
    values (v_account, nullif(v_name, ''), v_domain);

  -- 4. Check for potential duplicate (company name match on different account).
  --    Only a real company name can create a duplicate candidate.
  if v_name <> '' then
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
  end if;

  -- 5. Create a NEW provisional identity group for this account
  insert into public.customer_identity_groups(label, status)
    values (v_label, 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;

-- The 4-argument overload is privileged and service-role only.
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from public;
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from anon;
revoke all on function public.create_customer_account_at_signup(uuid, text, text, text) from authenticated;
grant execute on function public.create_customer_account_at_signup(uuid, text, text, text) to service_role;
alter function public.create_customer_account_at_signup(uuid, text, text, text) owner to postgres;

-- Quote request authorization: the profile must hold a membership in the target
-- account and have a confirmed email address. The browser cannot supply either
-- fact; both are re-read from the database here.
create or replace function public.can_submit_quote_request(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.customer_account_memberships m
    join auth.users u on u.id = m.profile_id
    where m.account_id = p_account_id
      and m.profile_id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

grant usage, select on sequence public.qt_ref_seq to authenticated;

revoke all on function public.can_submit_quote_request(uuid) from public;
revoke all on function public.can_submit_quote_request(uuid) from anon;
grant execute on function public.can_submit_quote_request(uuid) to authenticated;

drop policy if exists quote_requests_insert_account_member on public.quote_requests;
create policy quote_requests_insert_account_member on public.quote_requests
  for insert to authenticated
  with check (
    public.can_submit_quote_request(account_id)
    and submitted_by_profile_id = auth.uid()
  );

-- Progressive business onboarding (owner/staff only). Accepts only business
-- profile fields; it has no parameters for status, verification or approval, so
-- a customer cannot set their own verification or account-approval state.
create or replace function public.customer_update_business_profile(
  p_account_id uuid,
  p_company_name text,
  p_phone text,
  p_address text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile uuid := auth.uid();
  v_name text := nullif(btrim(coalesce(p_company_name, '')), '');
begin
  if v_profile is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.customer_account_memberships m
    where m.account_id = p_account_id
      and m.profile_id = v_profile
      and m.role in ('owner', 'staff')
  ) then
    raise exception 'not authorized for this account' using errcode = '42501';
  end if;

  update public.customer_identity_signals
     set business_name = coalesce(v_name, business_name),
         phone = nullif(btrim(coalesce(p_phone, '')), ''),
         address = nullif(btrim(coalesce(p_address, '')), ''),
         updated_at = now()
   where account_id = p_account_id;

  if v_name is not null then
    update public.customer_accounts
       set name = v_name, updated_at = now()
     where id = p_account_id;
  end if;
end $$;

revoke all on function public.customer_update_business_profile(uuid, text, text, text) from public;
revoke all on function public.customer_update_business_profile(uuid, text, text, text) from anon;
grant execute on function public.customer_update_business_profile(uuid, text, text, text) to authenticated;
alter function public.customer_update_business_profile(uuid, text, text, text) owner to postgres;

-- Read the caller's own business profile for onboarding (one row per membership).
create or replace function public.customer_my_profile()
returns table (
  account_id uuid,
  account_name text,
  role text,
  business_name text,
  phone text,
  address text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.account_id,
         a.name,
         m.role,
         s.business_name,
         s.phone,
         s.address
  from public.customer_account_memberships m
  join public.customer_accounts a on a.id = m.account_id
  left join public.customer_identity_signals s on s.account_id = m.account_id
  where m.profile_id = auth.uid()
    and m.role in ('owner', 'staff');
$$;

revoke all on function public.customer_my_profile() from public;
revoke all on function public.customer_my_profile() from anon;
grant execute on function public.customer_my_profile() to authenticated;
alter function public.customer_my_profile() owner to postgres;
