-- 0082_phase1_assignment_integrity_constraints.sql
--
-- Phase 1 integrity closure (read-only closeout follow-up).
-- Applies to the test project jzmfoirxibdlziiqsibt only. Objects are created
-- with existence guards so re-running is harmless. No data is modified or deleted.
--
-- A. quote_request_interactions.quote_request_id must reference a Quote Request
--    that belongs to the interaction's account_id. Account-level interactions
--    (quote_request_id IS NULL) remain valid: the composite FK uses MATCH SIMPLE,
--    so a NULL quote_request_id is not enforced.
-- B. One active Senior Sales cover per account (in addition to the existing
--    one-active-primary rule). Historical rows are untouched.

begin;

-- ── A1. Unique referenced key on quote_requests(id, account_id) ──────────────
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.quote_requests'::regclass
      and conname = 'quote_requests_id_account_key'
  ) then
    alter table public.quote_requests
      add constraint quote_requests_id_account_key unique (id, account_id);
  end if;
end $$;

-- ── A2. Composite FK: interaction's request must belong to its account ───────
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.quote_request_interactions'::regclass
      and conname = 'quote_request_interactions_request_account_fk'
  ) then
    alter table public.quote_request_interactions
      add constraint quote_request_interactions_request_account_fk
      foreign key (quote_request_id, account_id)
      references public.quote_requests(id, account_id);
  end if;
end $$;

-- ── B1. At most one active cover per account ─────────────────────────────────
create unique index if not exists senior_sales_assignments_single_active_cover
  on public.senior_sales_assignments (account_id)
  where assignment_type = 'cover' and status = 'active';

-- ── C. RPC: reject a second active cover with a clear conflict ───────────────
-- Existing active primary uniqueness is preserved. A second active cover for
-- the same account raises 22023; reassigning the same cover is idempotent.
-- Historical assignments are never modified by this check.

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
  v_existing_cover uuid;
  v_existing_cover_staff uuid;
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

  if p_assignment_type = 'cover' then
    select ssa.id, ssa.staff_profile_id
      into v_existing_cover, v_existing_cover_staff
      from public.senior_sales_assignments ssa
     where ssa.account_id = p_account_id
       and ssa.assignment_type = 'cover'
       and ssa.status = 'active'
     limit 1;

    if v_existing_cover is not null then
      if v_existing_cover_staff = v_staff then
        return jsonb_build_object('ok', true, 'assignment_id', v_existing_cover, 'already_assigned', true);
      end if;
      raise exception 'An active Senior Sales cover already exists for this account. Release or reassign it before assigning another.'
        using errcode = '22023';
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

commit;
