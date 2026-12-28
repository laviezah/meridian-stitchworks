-- Meridian Stitchworks — Phase 2.1: explicit business-verification foundation
--
-- Adds an account-level business verification state, independent of email
-- verification and of identity_groups.status (whose semantics are not changed).
-- Quote-request permissions are intentionally NOT changed here (membership +
-- confirmed email only). Order enforcement is deliberately not added: see the
-- legacy-account inventory in the closeout report; applying it now would block
-- established customers without an owner decision on grandfathering.
--
-- Forward-only. Preserves 0081–0083. Test project only.

create table if not exists public.customer_business_verifications (
  account_id uuid primary key references public.customer_accounts(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('unverified', 'pending', 'verified', 'needs_info', 'rejected')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customer_business_verifications enable row level security;

-- Customers may read their own account's verification state (status/timestamp
-- only; notes/evidence stay internal). Staff with management scope may read all.
drop policy if exists business_verifications_select_own on public.customer_business_verifications;
create policy business_verifications_select_own on public.customer_business_verifications
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or public.is_admin()
    or account_id in (select public.managed_account_ids())
  );

-- No insert/update/delete policies for customers: verification can only change
-- through the privileged admin RPC below (or service_role).

-- New accounts start pending; existing accounts are NOT backfilled.
create or replace function public.customer_business_verification_on_account()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.customer_business_verifications(account_id, status, reason)
  values (new.id, 'pending', 'new_signup')
  on conflict (account_id) do nothing;
  return new;
end $$;

drop trigger if exists customer_business_verification_account_ins on public.customer_accounts;
create trigger customer_business_verification_account_ins
  after insert on public.customer_accounts
  for each row execute function public.customer_business_verification_on_account();

-- Submitting/changing business information requests verification (does not
-- downgrade an existing verified/rejected decision).
create or replace function public.customer_business_verification_on_details()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.business_name is distinct from old.business_name
     or new.phone is distinct from old.phone
     or new.address is distinct from old.address then
    update public.customer_business_verifications
       set status = 'pending', reason = 'business_details_updated', updated_at = now()
     where account_id = new.account_id
       and status in ('unverified', 'pending');
  end if;
  return new;
end $$;

drop trigger if exists customer_business_verification_details_upd on public.customer_identity_signals;
create trigger customer_business_verification_details_upd
  after update on public.customer_identity_signals
  for each row execute function public.customer_business_verification_on_details();

-- Admin/manager-only state changes with audit. Customers have no path to it.
create or replace function public.admin_set_business_verification(
  p_account_id uuid,
  p_status text,
  p_reason text default null
) returns public.customer_business_verifications
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.customer_business_verifications;
  v_before text;
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_status not in ('unverified', 'pending', 'verified', 'needs_info', 'rejected') then
    raise exception 'invalid verification status' using errcode = '22023';
  end if;
  if not (public.is_admin() or p_account_id in (select public.managed_account_ids())) then
    raise exception 'not authorized to change business verification' using errcode = '42501';
  end if;

  select status into v_before
    from public.customer_business_verifications
   where account_id = p_account_id
   for update;
  if not found then
    raise exception 'account has no verification record' using errcode = '22023';
  end if;

  update public.customer_business_verifications
     set status = p_status,
         decided_by = v_actor,
         decided_at = now(),
         reason = coalesce(nullif(btrim(p_reason), ''), 'admin_decision'),
         updated_at = now()
   where account_id = p_account_id
  returning * into v_row;

  insert into public.activity_events(actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    v_actor,
    'business_verification.changed',
    'customer_account',
    p_account_id,
    jsonb_build_object('from', v_before, 'to', p_status, 'reason', p_reason)
  );

  return v_row;
end $$;

revoke all on function public.admin_set_business_verification(uuid, text, text) from public;
revoke all on function public.admin_set_business_verification(uuid, text, text) from anon;
grant execute on function public.admin_set_business_verification(uuid, text, text) to authenticated;
alter function public.admin_set_business_verification(uuid, text, text) owner to postgres;

-- Read-only view for the customer's own accounts (no notes/evidence).
create or replace function public.customer_my_business_verification()
returns table (
  account_id uuid,
  account_name text,
  status text,
  decided_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select v.account_id, a.name, v.status, v.decided_at
  from public.customer_business_verifications v
  join public.customer_accounts a on a.id = v.account_id
  join public.customer_account_memberships m on m.account_id = v.account_id
  where m.profile_id = auth.uid();
$$;

revoke all on function public.customer_my_business_verification() from public;
revoke all on function public.customer_my_business_verification() from anon;
grant execute on function public.customer_my_business_verification() to authenticated;
alter function public.customer_my_business_verification() owner to postgres;

-- Order-creation gate helper (not wired into accept_quote yet; see closeout).
create or replace function public.can_create_order(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.customer_business_verifications v
    where v.account_id = p_account_id
      and v.status = 'verified'
  );
$$;

revoke all on function public.can_create_order(uuid) from public;
revoke all on function public.can_create_order(uuid) from anon;
grant execute on function public.can_create_order(uuid) to authenticated;
alter function public.can_create_order(uuid) owner to postgres;
