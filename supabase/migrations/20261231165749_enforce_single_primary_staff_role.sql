-- 20261231165749_enforce_single_primary_staff_role.sql
-- Enforce Q9 at the database boundary for all six primary staff roles.
-- Existing role rows are deliberately not rewritten or auto-revoked; conflicts
-- already present remain visible for an explicit Admin reconciliation.

create or replace function public.enforce_single_primary_staff_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_key text;
  v_identity_kind text;
begin
  if tg_op = 'UPDATE' and new.profile_id is distinct from old.profile_id then
    raise exception 'A role assignment cannot be moved to another profile.'
      using errcode = '23514';
  end if;

  -- Revocation never needs to claim a primary-role slot.
  if new.revoked_at is not null then
    return new;
  end if;

  select sr.key
    into v_role_key
    from public.system_roles sr
   where sr.id = new.role_id;

  if v_role_key is null then
    raise exception 'The requested system role does not exist.'
      using errcode = '23503';
  end if;

  if v_role_key not in ('admin', 'manager', 'leader', 'production', 'support', 'senior_sales') then
    raise exception 'Only an approved primary staff role can be assigned.'
      using errcode = '23514';
  end if;

  -- Serialize all grants/reactivations for this profile. The transaction lock
  -- is released automatically at commit/rollback and covers API and direct DB
  -- writes alike.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.profile_id::text, 20261231::bigint)
  );

  -- Lock the profile row as an additional serialization point and preserve the
  -- customer/staff identity boundary.
  select p.identity_kind
    into v_identity_kind
    from public.profiles p
   where p.id = new.profile_id
   for update;

  if not found then
    raise exception 'A profile is required before assigning a staff role.'
      using errcode = '23503';
  end if;

  if v_identity_kind = 'customer' and exists (
    select 1
      from public.customer_account_memberships cam
     where cam.profile_id = new.profile_id
  ) then
    raise exception 'A customer account identity cannot also become a staff identity. Use a separate staff login.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
      from public.user_role_assignments existing
     where existing.profile_id = new.profile_id
       and existing.revoked_at is null
       and existing.id is distinct from new.id
  ) then
    raise exception 'This profile already has an active primary staff role. Revoke that role before assigning another.'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_single_primary_staff_role() from public, anon, authenticated, service_role;

drop trigger if exists user_role_assignments_single_primary_staff_role
  on public.user_role_assignments;

create trigger user_role_assignments_single_primary_staff_role
before insert or update
on public.user_role_assignments
for each row
execute function public.enforce_single_primary_staff_role();

-- Leader and Senior Sales must receive the same server-derived staff identity
-- and staff_profiles provisioning as the other primary staff roles. Revoke
-- events are no-ops; existing assignments are not backfilled or rewritten.
create or replace function public.on_staff_role_grant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_name text;
begin
  if new.revoked_at is not null then
    return new;
  end if;

  select sr.key
    into v_role
    from public.system_roles sr
   where sr.id = new.role_id;

  if v_role in ('admin', 'manager', 'leader', 'production', 'support', 'senior_sales') then
    update public.profiles
       set identity_kind = 'staff'
     where id = new.profile_id
       and identity_kind is distinct from 'staff';

    select coalesce(nullif(btrim(p.full_name), ''), p.email, 'Staff')
      into v_name
      from public.profiles p
     where p.id = new.profile_id;

    insert into public.staff_profiles (profile_id, display_name)
    values (new.profile_id, v_name)
    on conflict (profile_id) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.on_staff_role_grant() from public, anon, authenticated, service_role;

drop trigger if exists user_role_assignments_staff_identity
  on public.user_role_assignments;

create trigger user_role_assignments_staff_identity
after insert or update
on public.user_role_assignments
for each row
execute function public.on_staff_role_grant();
