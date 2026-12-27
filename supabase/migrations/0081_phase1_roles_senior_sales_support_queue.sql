-- 0081_phase1_roles_senior_sales_support_queue.sql
-- Forward-only Phase 1:
--  * senior_sales system role
--  * Senior Sales account assignments (narrow, Manager-controlled)
--  * quote_request_interactions account-level extension
--  * support_case_assignments: nullable job_id + nullable quote_request_id + XOR
--    + one active owner per claimable Quote Request
--  * SECURITY DEFINER claim/assign/release/assignment RPCs (0080 pattern)
-- TEST project jzmfoirxibdlziiqsibt only. Never production.

begin;

-- ── 1. senior_sales role ────────────────────────────────────────────────────
-- The seeded check constraint predates senior_sales; widen it before the insert.
alter table public.system_roles drop constraint if exists system_roles_key_check;
alter table public.system_roles
  add constraint system_roles_key_check
  check (key = any (array['admin','manager','support','production','leader','senior_sales']));

insert into public.system_roles (key, label)
values ('senior_sales', 'Senior Sales')
on conflict (key) do nothing;

-- ── 2. support_case_assignments: dual target + one active owner per request ──
-- Legacy data verified before this migration: 316 rows, all job-linked, all
-- active, zero jobs with more than one active assignment. No quote_request_id
-- rows exist yet, so the new partial unique index cannot conflict.
alter table public.support_case_assignments
  alter column job_id drop not null;

alter table public.support_case_assignments
  add column if not exists quote_request_id uuid
  references public.quote_requests(id) on delete cascade;

alter table public.support_case_assignments
  drop constraint if exists support_case_assignments_single_target;

alter table public.support_case_assignments
  add constraint support_case_assignments_single_target
  check ((job_id is not null) <> (quote_request_id is not null));

create index if not exists idx_support_case_request_staff
  on public.support_case_assignments (quote_request_id, staff_profile_id);

-- One active owner per claimable Quote Request. Historical/inactive rows and
-- production-job rows are unaffected.
create unique index if not exists support_case_assignments_one_active_owner_per_request
  on public.support_case_assignments (quote_request_id)
  where quote_request_id is not null
    and unassigned_at is null
    and status = 'active';

-- ── 3. Senior Sales account assignments ─────────────────────────────────────
create table if not exists public.senior_sales_assignments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.customer_accounts(id) on delete cascade,
  staff_profile_id uuid not null references public.staff_profiles(id) on delete cascade,
  assignment_type text not null default 'primary'
    check (assignment_type in ('primary','cover')),
  status text not null default 'active'
    check (status in ('active','ended')),
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text,
  constraint senior_sales_assignment_end_has_date
    check (status <> 'ended' or ended_at is not null)
);

-- One active primary owner per account. Covers are optional and additional.
create unique index if not exists senior_sales_assignments_primary_idx
  on public.senior_sales_assignments (account_id)
  where assignment_type = 'primary' and status = 'active';

create index if not exists senior_sales_assignments_staff_idx
  on public.senior_sales_assignments (staff_profile_id, status);

create index if not exists senior_sales_assignments_account_idx
  on public.senior_sales_assignments (account_id, status);

alter table public.senior_sales_assignments enable row level security;

-- Staff may read their own assignments; managers read assignments on their
-- accounts; admin sees all. No authenticated insert/update policies: all writes
-- go through the SECURITY DEFINER functions below.
create policy senior_sales_assignments_select_own on public.senior_sales_assignments
  for select to authenticated
  using (
    staff_profile_id in (
      select sp.id from public.staff_profiles sp
      where sp.profile_id = auth.uid() and sp.status = 'active'
    )
  );

create policy senior_sales_assignments_select_manager on public.senior_sales_assignments
  for select to authenticated
  using (
    exists (
      select 1
      from public.manager_client_assignments mca
      join public.user_role_assignments ura
        on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key = 'manager'
      where mca.account_id = senior_sales_assignments.account_id
        and mca.status = 'active'
        and mca.ended_at is null
        and ura.profile_id = auth.uid()
    )
  );

-- A staff member may read their own staff profile row. Without this, the
-- senior_sales_assignments SELECT policy (which joins staff_profiles) evaluates
-- its subquery under RLS and returns no rows for support/senior_sales users.
create policy staff_profiles_select_self on public.staff_profiles
  for select to authenticated
  using (profile_id = auth.uid());

create policy senior_sales_assignments_select_admin on public.senior_sales_assignments
  for select to authenticated
  using (public.is_admin());

-- ── 4. quote_request_interactions: account-level, private vs customer-visible ──
alter table public.quote_request_interactions
  alter column quote_request_id drop not null;

alter table public.quote_request_interactions
  add column if not exists account_id uuid
  references public.customer_accounts(id) on delete cascade;

update public.quote_request_interactions i
   set account_id = qr.account_id
  from public.quote_requests qr
 where qr.id = i.quote_request_id
   and i.account_id is null;

alter table public.quote_request_interactions
  alter column account_id set not null;

alter table public.quote_request_interactions
  add column if not exists outcome text
  check (outcome in ('open','follow_up','resolved','declined','escalated','no_response'));

alter table public.quote_request_interactions
  add column if not exists follow_up_at timestamptz;

alter table public.quote_request_interactions
  add column if not exists visibility text not null default 'internal'
  check (visibility in ('internal','customer_visible'));

drop policy if exists quote_request_interactions_select on public.quote_request_interactions;

create policy quote_request_interactions_select on public.quote_request_interactions
  for select to authenticated
  using (
    account_id in (
      select customer_account_memberships.account_id
      from public.customer_account_memberships
      where customer_account_memberships.profile_id = auth.uid()
    )
    or account_id in (select managed_account_ids())
    or public.is_admin()
  );

create policy quote_request_interactions_insert_staff on public.quote_request_interactions
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1
      from public.staff_profiles sp
      join public.user_role_assignments ura
        on ura.profile_id = sp.profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key in ('senior_sales','support')
      where sp.profile_id = auth.uid()
        and sp.status = 'active'
        and (
          sr.key = 'support'
          or exists (
            select 1 from public.senior_sales_assignments ssa
            where ssa.account_id = quote_request_interactions.account_id
              and ssa.staff_profile_id = sp.id
              and ssa.status = 'active'
              and ssa.ended_at is null
          )
        )
    )
    or exists (
      select 1
      from public.manager_client_assignments mca
      join public.user_role_assignments ura
        on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key = 'manager'
      where mca.account_id = quote_request_interactions.account_id
        and mca.status = 'active'
        and mca.ended_at is null
        and ura.profile_id = auth.uid()
    )
  );

create policy quote_request_interactions_update_own on public.quote_request_interactions
  for update to authenticated
  using (
    created_by = auth.uid()
    or public.is_admin()
    or exists (
      select 1
      from public.staff_profiles sp
      join public.user_role_assignments ura
        on ura.profile_id = sp.profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key in ('senior_sales','support')
      where sp.profile_id = auth.uid()
        and sp.status = 'active'
        and sr.key = 'support'
    )
  )
  with check (
    created_by = auth.uid()
    or public.is_admin()
    or exists (
      select 1
      from public.staff_profiles sp
      join public.user_role_assignments ura
        on ura.profile_id = sp.profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key in ('senior_sales','support')
      where sp.profile_id = auth.uid()
        and sp.status = 'active'
        and sr.key = 'support'
    )
  );

-- ── 5. Helpers ──────────────────────────────────────────────────────────────
create or replace function public.is_senior_sales_staff()
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1
    from public.staff_profiles sp
    join public.user_role_assignments ura
      on ura.profile_id = sp.profile_id and ura.revoked_at is null
    join public.system_roles sr
      on sr.id = ura.role_id and sr.key = 'senior_sales'
    where sp.profile_id = auth.uid()
      and sp.status = 'active'
  );
$function$;

revoke all on function public.is_senior_sales_staff() from public, anon;
grant execute on function public.is_senior_sales_staff() to authenticated, service_role;

-- ── 6. Senior Sales assignment operations (Manager/Admin authorized) ─────────
create or replace function public.senior_sales_assign_account(
  p_account_id uuid,
  p_staff_profile_id uuid,
  p_assignment_type text default 'primary',
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_manager uuid;
  v_staff uuid;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Caller must be Admin, or a Manager with an active Manager-to-client assignment.
  select mca.manager_profile_id into v_manager
  from public.manager_client_assignments mca
  join public.user_role_assignments ura
    on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'manager'
  where mca.account_id = p_account_id
    and mca.status = 'active'
    and mca.ended_at is null
    and ura.profile_id = auth.uid()
  limit 1;

  if v_manager is null and not public.is_admin() then
    raise exception 'Not authorized to assign Senior Sales for this account.' using errcode = '42501';
  end if;

  if p_assignment_type not in ('primary','cover') then
    raise exception 'Invalid assignment type.' using errcode = '22023';
  end if;

  select sp.id into v_staff
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'senior_sales'
  where sp.id = p_staff_profile_id
    and sp.status = 'active';

  if v_staff is null then
    raise exception 'Target is not an active Senior Sales staff member.' using errcode = '22023';
  end if;

  if p_assignment_type = 'primary' then
    if exists (
      select 1 from public.senior_sales_assignments ssa
      where ssa.account_id = p_account_id
        and ssa.assignment_type = 'primary'
        and ssa.status = 'active'
        and ssa.staff_profile_id <> v_staff
    ) then
      raise exception 'Account already has an active primary Senior Sales owner.' using errcode = '22023';
    end if;
  end if;

  insert into public.senior_sales_assignments
    (account_id, staff_profile_id, assignment_type, assigned_by, reason)
  values (p_account_id, v_staff, p_assignment_type, auth.uid(), p_reason)
  returning id into v_id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), 'senior_sales.assigned', 'senior_sales_assignment', v_id,
    jsonb_build_object(
      'account_id', p_account_id,
      'staff_profile_id', v_staff,
      'assignment_type', p_assignment_type,
      'reason', p_reason
    )
  );

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values (
    'senior_sales_assignment', v_id, 'senior_sales.assigned', 'assign',
    auth.uid(), 'human',
    'senior_sales.assigned:' || v_id::text,
    jsonb_build_object('account_id', p_account_id, 'staff_profile_id', v_staff,
      'assignment_type', p_assignment_type)
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true, 'assignment_id', v_id);
end;
$function$;

revoke all on function public.senior_sales_assign_account(uuid, uuid, text, text) from public, anon;
grant execute on function public.senior_sales_assign_account(uuid, uuid, text, text) to authenticated, service_role;

create or replace function public.senior_sales_release_assignment(
  p_assignment_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_row public.senior_sales_assignments;
  v_manager uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_row from public.senior_sales_assignments where id = p_assignment_id;
  if not found then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;
  if v_row.status = 'ended' then
    raise exception 'Assignment already ended.' using errcode = '22023';
  end if;

  select mca.manager_profile_id into v_manager
  from public.manager_client_assignments mca
  join public.user_role_assignments ura
    on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'manager'
  where mca.account_id = v_row.account_id
    and mca.status = 'active'
    and mca.ended_at is null
    and ura.profile_id = auth.uid()
  limit 1;

  if v_manager is null and not public.is_admin() then
    raise exception 'Not authorized to release this assignment.' using errcode = '42501';
  end if;

  update public.senior_sales_assignments
     set status = 'ended', ended_at = now(), reason = coalesce(p_reason, reason)
   where id = p_assignment_id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), 'senior_sales.released', 'senior_sales_assignment', p_assignment_id,
    jsonb_build_object('account_id', v_row.account_id, 'staff_profile_id', v_row.staff_profile_id,
      'reason', p_reason)
  );

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values (
    'senior_sales_assignment', p_assignment_id, 'senior_sales.released', 'release',
    auth.uid(), 'human',
    'senior_sales.released:' || p_assignment_id::text,
    jsonb_build_object('account_id', v_row.account_id, 'staff_profile_id', v_row.staff_profile_id)
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.senior_sales_release_assignment(uuid, text) from public, anon;
grant execute on function public.senior_sales_release_assignment(uuid, text) to authenticated, service_role;

-- ── 7. Support queue operations ─────────────────────────────────────────────
-- Atomic claim: one row per request, one active owner. Concurrent claims lose.
create or replace function public.support_claim_quote_request(
  p_request_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_profile uuid;
  v_assignment_id uuid;
  v_existing uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select sp.id into v_profile
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'support'
  where sp.profile_id = auth.uid()
    and sp.status = 'active'
  limit 1;

  if v_profile is null then
    raise exception 'Active Support staff role required.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.quote_requests qr
    where qr.id = p_request_id
      and qr.status not in ('converted_to_order','declined','expired')
  ) then
    raise exception 'Quote Request is not claimable.' using errcode = '22023';
  end if;

  insert into public.support_case_assignments
    (job_id, quote_request_id, staff_profile_id, assigned_by, status)
  values (null, p_request_id, v_profile, auth.uid(), 'active')
  on conflict (quote_request_id) where quote_request_id is not null
    and unassigned_at is null and status = 'active'
  do nothing
  returning id into v_assignment_id;

  if v_assignment_id is null then
    select sca.id into v_existing
    from public.support_case_assignments sca
    where sca.quote_request_id = p_request_id
      and sca.unassigned_at is null
      and sca.status = 'active'
    limit 1;

    if v_existing is not null and v_existing <> v_profile then
      raise exception 'Quote Request already assigned to another Support user.' using errcode = '22023';
    end if;

    -- Already claimed by this caller: idempotent success.
    return jsonb_build_object('ok', true, 'assignment_id', v_existing, 'idempotent', true);
  end if;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), 'support.assigned', 'support_case_assignment', v_assignment_id,
    jsonb_build_object('quote_request_id', p_request_id, 'previous_owner', null, 'reason', p_reason)
  );

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values (
    'support_case_assignment', v_assignment_id, 'support.assigned', 'claim',
    auth.uid(), 'human',
    'support.claim:' || p_request_id::text || ':' || v_profile::text,
    jsonb_build_object('quote_request_id', p_request_id, 'previous_owner', null)
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true, 'assignment_id', v_assignment_id, 'idempotent', false);
end;
$function$;

revoke all on function public.support_claim_quote_request(uuid, text) from public, anon;
grant execute on function public.support_claim_quote_request(uuid, text) to authenticated, service_role;

-- Manager/Admin assign or reassign a Quote Request to a Support user.
-- Reassign closes the prior active row (history preserved) and opens a new one.
create or replace function public.support_assign_quote_request(
  p_request_id uuid,
  p_staff_profile_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_staff uuid;
  v_prev uuid;
  v_new uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_admin() then
    if not exists (
      select 1
      from public.manager_client_assignments mca
      join public.user_role_assignments ura
        on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
      join public.system_roles sr
        on sr.id = ura.role_id and sr.key = 'manager'
      where mca.status = 'active'
        and mca.ended_at is null
        and ura.profile_id = auth.uid()
        and mca.account_id = (select qr.account_id from public.quote_requests qr where qr.id = p_request_id)
    ) then
      raise exception 'Not authorized to assign this Quote Request.' using errcode = '42501';
    end if;
  end if;

  select sp.id into v_staff
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'support'
  where sp.id = p_staff_profile_id
    and sp.status = 'active';

  if v_staff is null then
    raise exception 'Target is not an active Support staff member.' using errcode = '22023';
  end if;

  select sca.staff_profile_id into v_prev
  from public.support_case_assignments sca
  where sca.quote_request_id = p_request_id
    and sca.unassigned_at is null
    and sca.status = 'active'
  limit 1;

  if v_prev is not null and v_prev <> v_staff then
    update public.support_case_assignments
       set status = 'revoked', unassigned_at = now(), unassigned_reason = coalesce(p_reason, 'reassigned')
     where quote_request_id = p_request_id
       and unassigned_at is null
       and status = 'active';
  end if;

  insert into public.support_case_assignments
    (job_id, quote_request_id, staff_profile_id, assigned_by, status)
  values (null, p_request_id, v_staff, auth.uid(), 'active')
  on conflict (quote_request_id) where quote_request_id is not null
    and unassigned_at is null and status = 'active'
  do nothing
  returning id into v_new;

  if v_new is null then
    -- Concurrent assignment won; verify it is the intended user.
    if v_prev is distinct from v_staff then
      raise exception 'Quote Request was reassigned concurrently.' using errcode = '22023';
    end if;
    return jsonb_build_object('ok', true, 'idempotent', true, 'previous_owner', v_prev);
  end if;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), 'support.assigned', 'support_case_assignment', v_new,
    jsonb_build_object('quote_request_id', p_request_id, 'previous_owner', v_prev,
      'staff_profile_id', v_staff, 'reason', p_reason)
  );

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values (
    'support_case_assignment', v_new, 'support.assigned', 'assign',
    auth.uid(), 'human',
    'support.assign:' || p_request_id::text || ':' || v_staff::text,
    jsonb_build_object('quote_request_id', p_request_id, 'previous_owner', v_prev,
      'staff_profile_id', v_staff)
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true, 'assignment_id', v_new, 'previous_owner', v_prev);
end;
$function$;

revoke all on function public.support_assign_quote_request(uuid, uuid, text) from public, anon;
grant execute on function public.support_assign_quote_request(uuid, uuid, text) to authenticated, service_role;

-- Release: Support can release only its own active claim; Manager/Admin any.
create or replace function public.support_release_quote_request(
  p_assignment_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_row public.support_case_assignments;
  v_manager uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_row from public.support_case_assignments where id = p_assignment_id;
  if not found then
    raise exception 'Assignment not found.' using errcode = 'P0002';
  end if;
  if v_row.unassigned_at is not null or v_row.status <> 'active' then
    raise exception 'Assignment is not active.' using errcode = '22023';
  end if;

  select mca.manager_profile_id into v_manager
  from public.manager_client_assignments mca
  join public.user_role_assignments ura
    on ura.profile_id = mca.manager_profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'manager'
  where mca.status = 'active'
    and mca.ended_at is null
    and ura.profile_id = auth.uid()
    and mca.account_id = (select qr.account_id from public.quote_requests qr where qr.id = v_row.quote_request_id)
  limit 1;

  if v_row.staff_profile_id <> (select sp.id from public.staff_profiles sp where sp.profile_id = auth.uid())
    and v_manager is null
    and not public.is_admin() then
    raise exception 'Not authorized to release this assignment.' using errcode = '42501';
  end if;

  update public.support_case_assignments
     set status = 'inactive', unassigned_at = now(), unassigned_reason = coalesce(p_reason, 'released')
   where id = p_assignment_id;

  insert into public.activity_events
    (actor_profile_id, action, entity_type, entity_id, metadata)
  values (
    auth.uid(), 'support.released', 'support_case_assignment', p_assignment_id,
    jsonb_build_object('quote_request_id', v_row.quote_request_id,
      'staff_profile_id', v_row.staff_profile_id, 'reason', p_reason)
  );

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values (
    'support_case_assignment', p_assignment_id, 'support.released', 'release',
    auth.uid(), 'human',
    'support.release:' || p_assignment_id::text || ':' || auth.uid()::text,
    jsonb_build_object('quote_request_id', v_row.quote_request_id,
      'staff_profile_id', v_row.staff_profile_id)
  )
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.support_release_quote_request(uuid, text) from public, anon;
grant execute on function public.support_release_quote_request(uuid, text) to authenticated, service_role;

-- Queue: unassigned claimable requests + the caller's active assignments.
create or replace function public.support_authorized_quote_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_profile uuid;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select sp.id into v_profile
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'support'
  where sp.profile_id = auth.uid()
    and sp.status = 'active'
  limit 1;

  if v_profile is null then
    raise exception 'Active Support staff role required.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(t.row order by (t.row->>'created_at')::timestamptz desc), '[]'::jsonb)
  into v_rows
  from (
    select jsonb_build_object(
      'assignment_id', sca.id,
      'quote_request_id', qr.id,
      'reference', qr.reference,
      'account_id', qr.account_id,
      'category', qr.category,
      'status', qr.status,
      'assigned_manager_profile_id', qr.assigned_manager_profile_id,
      'mine', sca.staff_profile_id = v_profile,
      'created_at', qr.created_at
    ) as row
    from public.quote_requests qr
    left join public.support_case_assignments sca
      on sca.quote_request_id = qr.id
     and sca.unassigned_at is null
     and sca.status = 'active'
     and sca.staff_profile_id = v_profile
    where qr.status not in ('converted_to_order','declined','expired')
      and (
        sca.id is not null
        or not exists (
          select 1 from public.support_case_assignments other
          where other.quote_request_id = qr.id
            and other.unassigned_at is null
            and other.status = 'active'
        )
      )
  ) t;

  return v_rows;
end;
$function$;

revoke all on function public.support_authorized_quote_requests() from public, anon;
grant execute on function public.support_authorized_quote_requests() to authenticated, service_role;

comment on function public.support_claim_quote_request(uuid, text) is
  'Atomic claim of an unassigned Quote Request by active Support staff. One active owner per request (unique index). 42501 without an active Support role/profile.';
comment on function public.support_assign_quote_request(uuid, uuid, text) is
  'Manager/Admin assign or reassign a Quote Request. Closes the prior active row (history preserved) and opens a new one.';
comment on function public.support_release_quote_request(uuid, text) is
  'Support releases only its own active claim; Manager/Admin may release any. Historical rows are retained.';
comment on function public.support_authorized_quote_requests() is
  'Support queue: unassigned claimable requests plus the caller''s active assignments. Active Support role/profile enforced inside the function.';

commit;