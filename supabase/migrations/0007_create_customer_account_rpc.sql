-- ============================================================
-- Meridian Stitchworks — customer account creation RPC (Phase 2)
-- Public signup must create the customer account + owner membership
-- + provisional identity group atomically, without granting blanket
-- INSERT on customer_accounts/memberships. Runs as security definer
-- and derives the owner from auth.uid() (never a client value).
-- ============================================================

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
  i int;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'company name required';
  end if;

  for i in 1..5 loop
    v_code := 'C-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    insert into public.customer_accounts(name, code) values (btrim(p_name), v_code)
      returning id into v_account;
    exit when v_account is not null;
  end loop;

  if v_account is null then
    raise exception 'could not allocate account code';
  end if;

  insert into public.customer_account_memberships(account_id, profile_id, role)
    values (v_account, v_uid, 'owner');

  insert into public.customer_identity_groups(label, status)
    values (btrim(p_name), 'provisional')
    returning id into v_group;

  insert into public.customer_identity_group_members(group_id, account_id)
    values (v_group, v_account);

  return v_account;
end;
$$;

revoke all on function public.create_customer_account(text) from public;
grant execute on function public.create_customer_account(text) to authenticated;
