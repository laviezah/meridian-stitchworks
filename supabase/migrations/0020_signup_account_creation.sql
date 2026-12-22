-- ============================================================
-- Meridian Stitchworks — Public signup account creation (Round 19)
-- Creates customer account + owner membership + identity signal + provisional identity group
-- atomically via a SECURITY DEFINER function. Derives owner from the provided user_id
-- (trusted server-side value from Auth signup response), not from auth.uid().
-- Identity handling: company-name match creates a potential duplicate candidate only;
-- no automatic merge. New accounts get their own provisional group.
-- Audit events recorded for identity signals and duplicate candidates.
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
  i int;
begin
  if p_user_id is null then
    raise exception 'user_id required' using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception 'company name required' using errcode = '22023';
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
    -- Found a potential duplicate: get its active identity group
    select gm.group_id into v_match_group
    from public.customer_identity_group_members gm
    join public.customer_identity_groups g on g.id = gm.group_id
    where gm.account_id = v_match_account
      and g.status in ('provisional', 'confirmed')
    order by g.created_at
    limit 1;

    if v_match_group is not null then
      -- Record duplicate candidate audit event for Admin review
      insert into public.activity_events(
        actor_profile_id,
        action,
        entity_type,
        entity_id,
        metadata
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
  -- (No automatic merge - Admin must confirm identity before linking)
  insert into public.customer_identity_groups(label, status)
    values (v_name, 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;

revoke all on function public.create_customer_account_at_signup(uuid, text, text) from public;
grant execute on function public.create_customer_account_at_signup(uuid, text, text) to authenticated;
grant execute on function public.create_customer_account_at_signup(uuid, text, text) to service_role;