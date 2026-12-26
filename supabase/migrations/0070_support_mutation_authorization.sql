-- 0070_support_mutation_authorization.sql
-- Forward-only mutation authorization for the production workflow RPCs.
-- TEST project jzmfoirxibdlziiqsibt only. Does not modify 0047/0057/0065-0068 source.
--
-- Defect addressed (docs/security.md §3–§4 and Q9; task R52):
--   * support_publish_job / support_deliver_job authorized on the Support role or
--     blanket Admin with NO case assignment -> broad Support/Admin release.
--   * manager_approve_job inherited a blanket Admin bypass via is_manager_for_account().
--   Migrations 0065–0068 hardened READ access only; mutation authorization was
--   still missing. Per the docs, Support release requires the explicit Support case
--   assignment + the exact Manager-approved version; final approval is the assigned
--   Manager's (for Admin-assigned clients); Admin is not blanket-authorized.
--
-- Adds two dedicated authorization helpers (a read-visibility helper is NOT
-- sufficient for mutation) and narrows the three mutation RPCs to
-- assignment-based authorization. All functions: SECURITY DEFINER, locked
-- search_path, execute to authenticated + service_role only (no anon, no PUBLIC).

-- ── 1. Assigned-Manager helper (NO blanket is_admin) ─────────────────────────
create or replace function public.is_assigned_manager_for_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.manager_client_assignments mca
    where mca.account_id = p_account_id
      and mca.manager_profile_id = auth.uid()
      and mca.status = 'active'
  );
$$;

revoke all on function public.is_assigned_manager_for_account(uuid) from public, anon;
grant execute on function public.is_assigned_manager_for_account(uuid) to authenticated, service_role;

-- ── 2. Support case-assignment helper (Support role + active job assignment) ─
-- Assignment only — no workflow-event fallback (an event must NOT grant release).
create or replace function public.support_assigned_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.job_assignments ja
    join public.staff_profiles sp on sp.id = ja.staff_profile_id
    join public.user_role_assignments ura on ura.profile_id = sp.profile_id and ura.revoked_at is null
    join public.system_roles sr on sr.id = ura.role_id
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.unassigned_at is null
      and sp.status = 'active'
      and sr.key = 'support'
  );
$$;

revoke all on function public.support_assigned_to_job(uuid) from public, anon;
grant execute on function public.support_assigned_to_job(uuid) to authenticated, service_role;

-- ── 3. manager_approve_job: assigned Manager only (no blanket Admin) ─────────
create or replace function public.manager_approve_job(
  p_job_id uuid,
  p_decision text,
  p_note text,
  p_reasons jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_submitter uuid;
  v_support uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not public.is_assigned_manager_for_account(public.job_order_account_id(p_job_id)) then
    raise exception 'Only the Manager assigned to this account can approve this job.' using errcode = '42501';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'Decision must be approve or reject.' using errcode = '22023';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status not in ('submitted_for_review','leader_checked') then
    raise exception 'Job cannot be approved from status %.', v_job.status using errcode = '22023';
  end if;

  select submitted_by into v_submitter
  from public.job_submission_versions
  where id = v_job.current_submission_id;

  if v_submitter is null then
    raise exception 'Job has no submission to approve.' using errcode = '22023';
  end if;
  if v_submitter = auth.uid() then
    raise exception 'You cannot approve your own submission.' using errcode = '42501';
  end if;

  if p_decision = 'approve' then
    -- A Leader who performed this job's check cannot use Manager approval to self-approve.
    if v_job.leader_checked_by = auth.uid() and public.has_role('leader') then
      raise exception 'A Leader who performed the check cannot approve it as Manager.' using errcode = '42501';
    end if;
    if v_job.status <> 'leader_checked' then
      raise exception 'The Leader must check the job before Manager approval.' using errcode = '22023';
    end if;

    update public.production_jobs
       set status = 'manager_approved',
           manager_approved_at = now(),
           manager_approved_by = auth.uid(),
           approved_submission_id = v_job.current_submission_id,
           approval_note = p_note,
           updated_at = now()
     where id = p_job_id;

    insert into public.workflow_events
      (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
    values
      ('production_job', p_job_id, 'job.manager_approved', 'manager_approve', auth.uid(), 'staff',
       'job.manager_approved:' || p_job_id::text,
       jsonb_build_object('note', p_note, 'submission_id', v_job.current_submission_id))
    on conflict (idempotency_key) do nothing;

    v_support := public.support_profile_ids();
    perform public.notify_profiles(
      v_support,
      'job.manager_approved',
      jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
        'submission_id', v_job.current_submission_id, 'action', 'Publish the approved version to the customer'),
      'job.manager_approved:' || p_job_id::text
    );

    return jsonb_build_object('status', 'manager_approved');
  end if;

  -- reject / return for correction
  if p_reasons is null or jsonb_typeof(p_reasons) <> 'array' or jsonb_array_length(p_reasons) = 0 then
    raise exception 'A rejection requires at least one reason.' using errcode = '22023';
  end if;

  update public.production_jobs
     set status = 'revision_requested',
         rejection_reason = p_reasons,
         approval_note = p_note,
         updated_at = now()
   where id = p_job_id;

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.revision_requested', 'manager_return', auth.uid(), 'staff',
     'job.revision_requested:' || p_job_id::text || ':manager',
     jsonb_build_object('reasons', p_reasons, 'note', p_note))
  on conflict (idempotency_key) do nothing;

  perform public.notify_profiles(
    array_remove(array[v_submitter, v_job.leader_checked_by], null),
    'job.revision_requested',
    jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
      'reasons', p_reasons, 'note', p_note, 'action', 'Resubmit after correction'),
    'job.revision_requested:' || p_job_id::text || ':manager'
  );

  return jsonb_build_object('status', 'revision_requested');
end;
$$;

revoke all on function public.manager_approve_job(uuid,text,text,jsonb) from public, anon;
grant execute on function public.manager_approve_job(uuid,text,text,jsonb) to authenticated, service_role;

-- ── 4. support_publish_job: assigned Support only (no blanket Admin) ─────────
create or replace function public.support_publish_job(p_job_id uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_account uuid;
  v_customer uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not public.support_assigned_to_job(p_job_id) then
    raise exception 'Only an assigned Support staffer can publish approved work.' using errcode = '42501';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status <> 'manager_approved' then
    raise exception 'Only Manager-approved jobs can be published (status %).', v_job.status using errcode = '22023';
  end if;
  if v_job.approved_submission_id is null then
    raise exception 'Job has no approved submission.' using errcode = '22023';
  end if;

  update public.production_jobs
     set status = 'published',
         published_submission_id = v_job.approved_submission_id,
         published_at = now(),
         published_by = auth.uid(),
         updated_at = now()
   where id = p_job_id;

  -- Only the exact approved submission files become customer-visible.
  update public.stored_files
     set visibility = 'customer'
   where parent_type = 'job_submission'
     and parent_id = v_job.approved_submission_id;

  v_account := public.job_order_account_id(p_job_id);
  select coalesce(array_agg(distinct c.profile_id), array[]::uuid[])
    into v_customer
  from public.customer_account_memberships c
  where c.account_id = v_account and c.role in ('owner','admin');

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.published', 'support_publish', auth.uid(), 'staff',
     'job.published:' || p_job_id::text,
     jsonb_build_object('note', p_note, 'submission_id', v_job.approved_submission_id))
  on conflict (idempotency_key) do nothing;

  perform public.notify_profiles(
    v_customer,
    'job.published',
    jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
      'order_id', (select order_id from public.order_items where id = v_job.order_item_id),
      'action', 'Review and download the approved deliverable'),
    'job.published:' || p_job_id::text
  );

  return jsonb_build_object('status', 'published');
end;
$$;

revoke all on function public.support_publish_job(uuid,text) from public, anon;
grant execute on function public.support_publish_job(uuid,text) to authenticated, service_role;

-- ── 5. support_deliver_job: assigned Support only (no blanket Admin) ─────────
create or replace function public.support_deliver_job(p_job_id uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_order_id uuid;
  v_pending int;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not public.support_assigned_to_job(p_job_id) then
    raise exception 'Only an assigned Support staffer can mark delivery.' using errcode = '42501';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status <> 'published' then
    raise exception 'Only published jobs can be delivered (status %).', v_job.status using errcode = '22023';
  end if;

  update public.production_jobs
     set status = 'delivered',
         delivered_submission_id = v_job.published_submission_id,
         delivered_at = now(),
         delivered_by = auth.uid(),
         updated_at = now()
   where id = p_job_id;

  v_order_id := (select order_id from public.order_items where id = v_job.order_item_id);

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.delivered', 'support_deliver', auth.uid(), 'staff',
     'job.delivered:' || p_job_id::text,
     jsonb_build_object('note', p_note, 'submission_id', v_job.published_submission_id))
  on conflict (idempotency_key) do nothing;

  -- Fulfil the order when every job on it is delivered/completed/cancelled (0057: 'completed').
  select count(*) into v_pending
  from public.production_jobs pj
  join public.order_items oi on oi.id = pj.order_item_id
  where oi.order_id = v_order_id
    and pj.status not in ('delivered','completed','cancelled');

  if v_pending = 0 then
    update public.orders
       set status = 'completed', updated_at = now()
     where id = v_order_id and status <> 'fulfilled';
  end if;

  return jsonb_build_object('status', 'delivered', 'order_id', v_order_id);
end;
$$;

revoke all on function public.support_deliver_job(uuid,text) from public, anon;
grant execute on function public.support_deliver_job(uuid,text) to authenticated, service_role;
