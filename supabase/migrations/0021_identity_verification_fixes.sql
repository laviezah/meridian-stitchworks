-- ============================================================
-- Meridian Stitchworks — Identity verification model fixes (Round 19)
-- Updates existing functions to align with M19 / Q16:
-- 1. create_customer_account: no automatic merge on company name match.
--    Potential duplicates are flagged for Admin review only.
-- 2. redeem_automatic_welcome: only CONFIRMED identity groups share the
--    automatic welcome entitlement. Provisional/unresolved matches cannot
--    bypass trial eligibility controls.
-- 3. save_quote_draft: same trial protection (already calls redeem_automatic_welcome).
-- ============================================================

-- ------------------------------------------------------------
-- 1. Updated create_customer_account: no auto-merge on name match
-- ------------------------------------------------------------
create or replace function public.create_customer_account(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_account uuid;
  v_group uuid;
  v_code text;
  v_email text;
  v_domain text;
  v_match_account uuid;
  v_match_group uuid;
  i int;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '22023'; end if;
  if v_name = '' then raise exception 'company name required' using errcode = '22023'; end if;

  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code) values (v_name, v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;
  if v_account is null then raise exception 'could not allocate account code' using errcode = '22023'; end if;

  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, v_uid, 'owner');

  select p.email into v_email from public.profiles p where p.id = v_uid;
  v_domain := case
    when v_email is not null and position('@' in v_email) > 1
      then lower(split_part(v_email, '@', 2))
    else null
  end;

  insert into public.customer_identity_signals(account_id, business_name, email_domain)
    values (v_account, v_name, v_domain);

  -- Check for potential duplicate (company name match on different account)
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
      -- Record duplicate candidate audit event for Admin review
      insert into public.activity_events(
        actor_profile_id,
        action,
        entity_type,
        entity_id,
        metadata
      ) values (
        v_uid,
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

  -- Create a NEW provisional identity group for this account
  -- (No automatic merge - Admin must confirm identity before linking)
  insert into public.customer_identity_groups(label, status)
    values (v_name, 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end $$;

revoke all on function public.create_customer_account(text) from public;
grant execute on function public.create_customer_account(text) to authenticated;

-- ------------------------------------------------------------
-- 2. Updated redeem_automatic_welcome: only CONFIRMED identity groups
--    share the automatic welcome entitlement.
-- ------------------------------------------------------------
create or replace function public.redeem_automatic_welcome(
  p_account_id uuid,
  p_quote_version_item_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group uuid;
  v_grant uuid;
begin
  select gm.group_id into v_group
  from public.customer_identity_group_members gm
  join public.customer_identity_groups g on g.id = gm.group_id
  where gm.account_id = p_account_id
    and g.status = 'confirmed'
  limit 1;

  if v_group is null then
    return null; -- no confirmed identity group = no automatic welcome
  end if;

  select tg.id into v_grant
  from public.trial_grants tg
  where tg.identity_group_id = v_group
    and tg.grant_type = 'automatic_welcome'
  limit 1;

  if v_grant is not null then
    return null; -- already consumed
  end if;

  insert into public.trial_grants(identity_group_id, account_id, quote_version_item_id, grant_type)
  values (v_group, p_account_id, p_quote_version_item_id, 'automatic_welcome')
  returning id into v_grant;

  return v_grant;
end $$;

revoke all on function public.redeem_automatic_welcome(uuid, uuid) from public;
grant execute on function public.redeem_automatic_welcome(uuid, uuid) to service_role;