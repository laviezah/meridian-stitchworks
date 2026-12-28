-- Meridian Stitchworks — Phase 2.2: Admin-only verification authority + decision history
--
-- Changes:
--   * admin_set_business_verification is Admin-only (is_admin()), not scoped-manager.
--   * Append-only customer_business_verification_events records every decision and
--     material/contact detail change; the current row is no longer the only evidence.
--   * Business-name changes request review (pending) even from verified/rejected and
--     preserve the prior decision in history. Phone/address changes do not re-verify.
--
-- Does not enforce Order gates (legacy grandfathering decision still pending).
-- Forward-only. Preserves 0081–0084. Test project only.

create table if not exists public.customer_business_verification_events (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  source text not null check (source in ('admin', 'material_change', 'contact_update', 'system')),
  actor_profile_id uuid references public.profiles(id),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists customer_business_verification_events_account_idx
  on public.customer_business_verification_events(account_id, created_at desc);

alter table public.customer_business_verification_events enable row level security;

drop policy if exists business_verification_events_select_own on public.customer_business_verification_events;
create policy business_verification_events_select_own on public.customer_business_verification_events
  for select to authenticated
  using (
    account_id in (select account_id from public.customer_account_memberships where profile_id = auth.uid())
    or public.is_admin()
  );

-- No insert/update/delete policies for customers; writes come from the Admin RPC
-- and triggers running as the owner (security definer).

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
  if not public.is_admin() then
    raise exception 'admin access required to change business verification' using errcode = '42501';
  end if;
  if p_status not in ('unverified', 'pending', 'verified', 'needs_info', 'rejected') then
    raise exception 'invalid verification status' using errcode = '22023';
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

  insert into public.customer_business_verification_events(
    account_id, from_status, to_status, reason, source, actor_profile_id
  ) values (
    p_account_id, v_before, p_status, coalesce(nullif(btrim(p_reason), ''), 'admin_decision'),
    'admin', v_actor
  );

  return v_row;
end $$;

revoke all on function public.admin_set_business_verification(uuid, text, text) from public;
revoke all on function public.admin_set_business_verification(uuid, text, text) from anon;
revoke all on function public.admin_set_business_verification(uuid, text, text) from authenticated;
grant execute on function public.admin_set_business_verification(uuid, text, text) to authenticated;
alter function public.admin_set_business_verification(uuid, text, text) owner to postgres;

-- Material (business name) vs ordinary (phone/address) detail changes.
create or replace function public.customer_business_verification_on_details()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text;
begin
  select status into v_old
    from public.customer_business_verifications
   where account_id = new.account_id
   for update;

  if not found then
    return new;
  end if;

  if new.business_name is distinct from old.business_name then
    -- Material identity change: request review and preserve the prior decision.
    update public.customer_business_verifications
       set status = 'pending', reason = 'material_change', updated_at = now()
     where account_id = new.account_id;

    insert into public.customer_business_verification_events(
      account_id, from_status, to_status, reason, source
    ) values (
      new.account_id, v_old, 'pending', 'material_change', 'material_change'
    );
  end if;

  if (new.phone is distinct from old.phone or new.address is distinct from old.address)
     and new.business_name is not distinct from old.business_name then
    -- Ordinary contact update: no re-verification; record a non-decision trail.
    insert into public.customer_business_verification_events(
      account_id, from_status, to_status, reason, source, notes
    ) values (
      new.account_id, v_old, v_old, 'contact_update', 'contact_update',
      'Phone/address updated; no re-verification required.'
    );
  end if;

  return new;
end $$;

drop trigger if exists customer_business_verification_details_upd on public.customer_identity_signals;
create trigger customer_business_verification_details_upd
  after update on public.customer_identity_signals
  for each row execute function public.customer_business_verification_on_details();
