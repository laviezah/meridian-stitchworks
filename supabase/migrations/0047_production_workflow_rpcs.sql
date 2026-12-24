-- 0047_production_workflow_rpcs.sql
-- Domain RPCs for production assignment, submission, Leader check, Manager
-- approval, Support publish/delivery, customer revisions and status views.
--
-- Authorization is derived from auth.uid() and the assignment/manager tables;
-- callers cannot pass an actor or another user's profile id to act as them.
-- All functions are SECURITY DEFINER with locked search_path and are revoked
-- from PUBLIC; the app calls them with the signed-in user's client.

-- ── helpers ────────────────────────────────────────────────────────────────
create or replace function public.is_manager_for_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_admin()
      or exists (
        select 1 from public.manager_client_assignments mca
        where mca.account_id = p_account_id
          and mca.manager_profile_id = auth.uid()
          and mca.status = 'active'
      );
$$;

create or replace function public.job_is_leader(p_job_id uuid)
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
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.assignment_role = 'leader'
      and ja.unassigned_at is null
  );
$$;

create or replace function public.job_is_designer(p_job_id uuid)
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
    where ja.job_id = p_job_id
      and sp.profile_id = auth.uid()
      and ja.assignment_role = 'designer'
      and ja.unassigned_at is null
  );
$$;

create or replace function public.job_account_manager(p_account_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select mca.manager_profile_id
  from public.manager_client_assignments mca
  where mca.account_id = p_account_id
    and mca.status = 'active'
  order by case when mca.assignment_type = 'primary' then 0 else 1 end, mca.assigned_at
  limit 1;
$$;

create or replace function public.notify_profiles(
  p_ids uuid[],
  p_event_key text,
  p_payload jsonb,
  p_dedupe text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_ids is null or array_length(p_ids, 1) is null then
    return;
  end if;
  insert into public.notifications (recipient_profile_id, event_key, channel, status, dedupe_key, payload)
  select u.id, p_event_key, 'in_app', 'queued', p_dedupe || ':' || u.id, p_payload
  from unnest(p_ids) as u(id)
  on conflict (dedupe_key) do nothing;
end;
$$;

create or replace function public.support_profile_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct ura.profile_id), array[]::uuid[])
  from public.user_role_assignments ura
  join public.system_roles sr on sr.id = ura.role_id
  where sr.key = 'support' and ura.revoked_at is null;
$$;

-- ── Manager plans a job; Leader assigns the Designer ──
create or replace function public.assign_production_job(
  p_job_id uuid,
  p_staff_profile_id uuid,
  p_assignment_role text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_account uuid;
  v_existing public.job_assignments;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_assignment_role not in ('leader','designer') then
    raise exception 'Invalid assignment role.' using errcode = '22023';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;

  v_account := public.job_order_account_id(p_job_id);

  -- Manager assigns Leaders; a job Leader assigns Designers.
  if not (
    public.is_admin()
    or (p_assignment_role = 'leader' and public.is_manager_for_account(v_account))
    or (p_assignment_role = 'designer' and public.job_is_leader(p_job_id))
  ) then
    raise exception 'You are not permitted to make this assignment.' using errcode = '42501';
  end if;

  if p_assignment_role = 'designer' and not public.job_is_leader(p_job_id) then
    raise exception 'Assign a Leader to the job before assigning a Designer.' using errcode = '22023';
  end if;

  select * into v_existing
  from public.job_assignments
  where job_id = p_job_id
    and staff_profile_id = p_staff_profile_id
    and assignment_role = p_assignment_role
    and unassigned_at is null
  limit 1;

  if found then
    return jsonb_build_object('assignment_id', v_existing.id, 'status', 'existing',
      'job_status', v_job.status);
  end if;

  if not exists (
    select 1 from public.staff_profiles sp
    where sp.id = p_staff_profile_id
      and sp.status = 'active'
      and sp.profile_id is not null
  ) then
    raise exception 'Staff member is not active or does not exist.' using errcode = '22023';
  end if;

  insert into public.job_assignments (job_id, staff_profile_id, assigned_by, assignment_role)
  values (p_job_id, p_staff_profile_id, auth.uid(), p_assignment_role)
  returning * into v_existing;

  update public.production_jobs
     set status = case when status = 'queued' then 'assigned' else status end,
         updated_at = now()
   where id = p_job_id;

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.assigned', 'assign', auth.uid(), 'staff',
     'job.assigned:' || p_job_id::text || ':' || p_staff_profile_id::text || ':' || p_assignment_role,
     jsonb_build_object('assignment_role', p_assignment_role, 'staff_profile_id', p_staff_profile_id))
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('assignment_id', v_existing.id, 'status', 'assigned',
    'job_status', (select status from public.production_jobs where id = p_job_id));
end;
$$;

-- ── Designer submits a version (files + self-QA checklist) ──
create or replace function public.submit_job_work(
  p_job_id uuid,
  p_note text,
  p_checklist jsonb,
  p_file_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_version uuid;
  v_required_files text;
  v_missing text;
  v_required_items text[];
  v_submitted_items text[];
  v_item text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not public.job_is_designer(p_job_id) then
    raise exception 'Only the assigned Designer can submit this job.' using errcode = '42501';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status not in ('assigned','in_progress') then
    raise exception 'Job cannot be submitted from status %.', v_job.status using errcode = '22023';
  end if;

  -- Required deliverable slots: every required slot needs a matching uploaded file.
  select string_agg(r.label || coalesce(' (' || r.file_type || ')', ''), '; ')
    into v_required_files
  from public.job_deliverable_requirements r
  where r.job_id = p_job_id and r.required;

  if v_required_files is not null then
    for v_item in
      select r.label || coalesce(' (' || r.file_type || ')', '')
      from public.job_deliverable_requirements r
      where r.job_id = p_job_id and r.required
    loop
      if not exists (
        select 1
        from public.stored_files sf
        where sf.id = any(p_file_ids)
          and (
            coalesce(nullif(btrim(r.file_type), ''), '') = ''
            or lower(sf.file_name) like '%' || lower(ltrim(r.file_type, '.')) || '%'
            or lower(sf.mime_type) like '%' || lower(ltrim(r.file_type, '.')) || '%'
          )
      ) then
        raise exception 'Missing required deliverable: %', v_item using errcode = '22023';
      end if;
    end loop;
  end if;

  -- Self-QA: all required checklist items must be marked complete.
  select coalesce(array_agg(item_text), array[]::text[])
    into v_required_items
  from public.job_checklists
  where job_id = p_job_id and required;

  if coalesce(array_length(v_required_items, 1), 0) > 0 then
    if p_checklist is null or jsonb_typeof(p_checklist) <> 'array' then
      raise exception 'Complete the self-QA checklist before submitting.' using errcode = '22023';
    end if;
    select coalesce(array_agg(jsonb_array_elements_text(p_checklist)), array[]::text[])
      into v_submitted_items;
    foreach v_item in array v_required_items loop
      if not (v_item = any(v_submitted_items)) then
        raise exception 'Self-QA item not completed: %', v_item using errcode = '22023';
      end if;
    end loop;
  end if;

  if p_file_ids is null or array_length(p_file_ids, 1) is null then
    raise exception 'At least one deliverable file is required.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.stored_files sf
    where sf.id = any(p_file_ids)
      and sf.uploaded_by is distinct from auth.uid()
  ) then
    raise exception 'One or more files were not uploaded by you.' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.stored_files sf
    join public.job_submission_versions v on v.id = sf.parent_id
    where sf.id = any(p_file_ids)
      and sf.parent_type = 'job_submission'
      and v.job_id <> p_job_id
  ) then
    raise exception 'One or more files belong to another job.' using errcode = '22023';
  end if;

  insert into public.job_submission_versions (job_id, submitted_by, note, status)
  values (p_job_id, auth.uid(), p_note, 'submitted')
  returning id into v_version;

  update public.stored_files
     set parent_type = 'job_submission',
         parent_id = v_version,
         visibility = 'staff',
         uploaded_by = auth.uid()
   where id = any(p_file_ids);

  update public.production_jobs
     set current_submission_id = v_version,
         status = case when status = 'assigned' then 'in_progress' else status end,
         updated_at = now()
   where id = p_job_id;

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.submitted', 'submit', auth.uid(), 'staff',
     'job.submitted:' || p_job_id::text || ':' || v_version::text,
     jsonb_build_object('submission_id', v_version, 'note', p_note, 'file_ids', p_file_ids))
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('submission_id', v_version, 'status', 'submitted_for_review');
end;
$$;

-- ── Leader completeness check / return for correction ──
create or replace function public.leader_review_job(
  p_job_id uuid,
  p_decision text,
  p_reasons jsonb,
  p_note text,
  p_checklist_results jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.production_jobs;
  v_submitter uuid;
  v_manager uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not (public.is_admin() or public.job_is_leader(p_job_id)) then
    raise exception 'Only the assigned Leader can review this job.' using errcode = '42501';
  end if;
  if p_decision not in ('approve','return') then
    raise exception 'Decision must be approve or return.' using errcode = '22023';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  if v_job.status <> 'submitted_for_review' then
    raise exception 'Job is not waiting for Leader review (status %).', v_job.status using errcode = '22023';
  end if;

  select submitted_by into v_submitter
  from public.job_submission_versions
  where id = v_job.current_submission_id;

  if v_submitter is null then
    raise exception 'Job has no submission to review.' using errcode = '22023';
  end if;
  if v_submitter = auth.uid() then
    raise exception 'You cannot review your own submission.' using errcode = '42501';
  end if;

  v_manager := public.job_account_manager(public.job_order_account_id(p_job_id));

  if p_decision = 'approve' then
    update public.production_jobs
       set status = 'leader_checked',
           leader_checked_at = now(),
           leader_checked_by = auth.uid(),
           leader_check_results = p_checklist_results,
           updated_at = now()
     where id = p_job_id;

    insert into public.workflow_events
      (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
    values
      ('production_job', p_job_id, 'job.leader_checked', 'leader_approve', auth.uid(), 'staff',
       'job.leader_checked:' || p_job_id::text,
       jsonb_build_object('note', p_note, 'checklist_results', p_checklist_results))
    on conflict (idempotency_key) do nothing;

    perform public.notify_profiles(
      array_remove(array[v_manager], null),
      'job.leader_checked',
      jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
        'order_id', (select order_id from public.order_items where id = v_job.order_item_id),
        'action', 'Review and approve or return the production job'),
      'job.leader_checked:' || p_job_id::text
    );

    return jsonb_build_object('status', 'leader_checked');
  end if;

  -- return for correction
  if p_reasons is null or jsonb_typeof(p_reasons) <> 'array' or jsonb_array_length(p_reasons) = 0 then
    raise exception 'A return requires at least one reason.' using errcode = '22023';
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
    ('production_job', p_job_id, 'job.revision_requested', 'leader_return', auth.uid(), 'staff',
     'job.revision_requested:' || p_job_id::text || ':leader',
     jsonb_build_object('reasons', p_reasons, 'note', p_note))
  on conflict (idempotency_key) do nothing;

  perform public.notify_profiles(
    array_remove(array[v_submitter, v_manager], null),
    'job.revision_requested',
    jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
      'reasons', p_reasons, 'note', p_note, 'action', 'Resubmit after correction'),
    'job.revision_requested:' || p_job_id::text || ':leader'
  );

  return jsonb_build_object('status', 'revision_requested');
end;
$$;

-- ── Manager final approval / rejection (not the submitter or the checking Leader) ──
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
  if not (public.is_admin() or public.is_manager_for_account(public.job_order_account_id(p_job_id))) then
    raise exception 'Only the account Manager or an Admin can approve this job.' using errcode = '42501';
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

-- ── Support publishes the exact approved version, then delivery ──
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
  if not (public.is_admin() or public.has_role('support')) then
    raise exception 'Only Support or an Admin can publish approved work.' using errcode = '42501';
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
  if not (public.is_admin() or public.has_role('support')) then
    raise exception 'Only Support or an Admin can mark delivery.' using errcode = '42501';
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

  -- Fulfil the order when every job on it is delivered/completed/cancelled.
  select count(*) into v_pending
  from public.production_jobs pj
  join public.order_items oi on oi.id = pj.order_item_id
  where oi.order_id = v_order_id
    and pj.status not in ('delivered','completed','cancelled');

  if v_pending = 0 then
    update public.orders
       set status = 'fulfilled', updated_at = now()
     where id = v_order_id and status <> 'fulfilled';
  end if;

  return jsonb_build_object('status', 'delivered', 'order_id', v_order_id);
end;
$$;

-- ── Customer-requested revision against a delivered/active job ──
create or replace function public.request_job_revision(
  p_order_item_id uuid,
  p_reason_code text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item public.order_items;
  v_order public.orders;
  v_quote public.quotes;
  v_original public.production_jobs;
  v_revision public.production_jobs;
  v_request public.job_revision_requests;
  v_notified uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select oi.* into v_item from public.order_items oi where id = p_order_item_id;
  if not found then
    raise exception 'Order item not found.' using errcode = 'P0002';
  end if;

  select * into v_order from public.orders where id = v_item.order_id;
  select * into v_quote from public.quotes where id = v_order.quote_id;

  if not (
    public.is_admin()
    or public.is_manager_for_account(v_order.account_id)
    or exists (
      select 1 from public.customer_account_memberships m
      where m.account_id = v_order.account_id and m.profile_id = auth.uid()
    )
  ) then
    raise exception 'You are not permitted to request a revision for this order.' using errcode = '42501';
  end if;

  -- Latest work on the item (delivered/approved/published/in-flight) is the original.
  select * into v_original
  from public.production_jobs pj
  where pj.order_item_id = p_order_item_id
  order by case pj.status when 'delivered' then 0 when 'completed' then 0 when 'manager_approved' then 1 when 'published' then 1 else 2 end,
           pj.created_at desc
  limit 1;

  if v_original.id is null then
    raise exception 'No production job exists for this order item.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.job_revision_requests rr
    where rr.original_job_id = v_original.id
      and rr.status in ('open','scheduled','submitted')
  ) then
    raise exception 'An open revision already exists for this job.' using errcode = '22023';
  end if;

  insert into public.production_jobs
    (order_item_id, job_type, title, status, classification, created_from,
     revision_of_job_id, revision_of_order_id, created_by)
  values
    (p_order_item_id, v_original.job_type, 'Revision: ' || v_original.title,
     'queued', 'revision', 'revision', v_original.id, v_order.id, auth.uid())
  returning * into v_revision;

  insert into public.job_revision_requests
    (job_id, order_id, quote_id, original_job_id, revision_job_id, requested_by,
     reason_code, notes, status)
  values
    (v_original.id, v_order.id, v_quote.id, v_original.id, v_revision.id, auth.uid(),
     p_reason_code, p_notes, 'open')
  returning * into v_request;

  v_notified := array_remove(array[
    v_original.leader_checked_by,
    (select ja.staff_profile_id
       from public.job_assignments ja
       join public.staff_profiles sp on sp.id = ja.staff_profile_id
      where ja.job_id = v_original.id and ja.assignment_role = 'leader'
        and ja.unassigned_at is null
      limit 1),
    public.job_account_manager(v_order.account_id)
  ], null);

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', v_revision.id, 'job.revision_requested', 'customer_revision', auth.uid(), 'customer',
     'job.revision_requested:' || v_revision.id::text,
     jsonb_build_object(
       'original_job_id', v_original.id,
       'original_job_reference', v_original.job_reference,
       'order_id', v_order.id,
       'quote_id', v_quote.id,
       'reason_code', p_reason_code,
       'notes', p_notes,
       'revision_reference', v_revision.revision_reference))
  on conflict (idempotency_key) do nothing;

  perform public.notify_profiles(
    v_notified,
    'job.revision_requested',
    jsonb_build_object(
      'job_id', v_revision.id,
      'job_reference', v_revision.job_reference,
      'revision_reference', v_revision.revision_reference,
      'original_job_id', v_original.id,
      'order_id', v_order.id,
      'reason_code', p_reason_code,
      'notes', p_notes,
      'action', 'Review and execute the customer revision'),
    'job.revision_requested:' || v_revision.id::text
  );

  return jsonb_build_object(
    'revision_job_id', v_revision.id,
    'job_reference', v_revision.job_reference,
    'revision_reference', v_revision.revision_reference,
    'revision_request_id', v_request.id,
    'status', v_revision.status,
    'original_job_id', v_original.id
  );
end;
$$;

-- ── Manageable deliverable slots / self-QA checklist (Manager or Admin) ──
create or replace function public.replace_job_deliverable_requirements(
  p_job_id uuid,
  p_requirements jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not (
    public.is_admin() or public.is_manager_for_account(public.job_order_account_id(p_job_id))
  ) then
    raise exception 'Only the account Manager or an Admin can edit deliverables.' using errcode = '42501';
  end if;

  delete from public.job_deliverable_requirements where job_id = p_job_id;
  insert into public.job_deliverable_requirements (job_id, label, file_type, purpose, required)
  select p_job_id,
         coalesce(r.value->>'label', 'Deliverable'),
         r.value->>'file_type',
         r.value->>'purpose',
         coalesce((r.value->>'required')::boolean, true)
  from jsonb_array_elements(coalesce(p_requirements, '[]'::jsonb)) as r(value);

  return (select count(*)::int from public.job_deliverable_requirements where job_id = p_job_id);
end;
$$;

create or replace function public.replace_job_checklists(
  p_job_id uuid,
  p_items jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not (
    public.is_admin() or public.is_manager_for_account(public.job_order_account_id(p_job_id))
  ) then
    raise exception 'Only the account Manager or an Admin can edit the checklist.' using errcode = '42501';
  end if;

  delete from public.job_checklists where job_id = p_job_id;
  insert into public.job_checklists (job_id, item_text, required, sort_order)
  select p_job_id,
         coalesce(r.value->>'item_text', r.value->>'label', 'Checklist item'),
         coalesce((r.value->>'required')::boolean, true),
         coalesce((r.value->>'sort_order')::integer, 0)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as r(value);

  return (select count(*)::int from public.job_checklists where job_id = p_job_id);
end;
$$;

-- ── Status/next-action view for the production queue and APIs ──
create or replace function public.job_workflow_status(p_job_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'job_id', pj.id,
    'job_reference', pj.job_reference,
    'revision_reference', pj.revision_reference,
    'classification', pj.classification,
    'status', pj.status,
    'job_type', pj.job_type,
    'order_id', oi.order_id,
    'order_reference', o.order_reference,
    'account_id', o.account_id,
    'current_submission_id', pj.current_submission_id,
    'approved_submission_id', pj.approved_submission_id,
    'published_submission_id', pj.published_submission_id,
    'next', case pj.status
      when 'queued' then jsonb_build_object('actor','manager','action','assign a Leader to the job')
      when 'assigned' then jsonb_build_object('actor','leader','action','assign a Designer to the job')
      when 'in_progress' then jsonb_build_object('actor','designer','action','submit work with deliverables and self-QA')
      when 'submitted_for_review' then jsonb_build_object('actor','leader','action','complete the Leader check or return for correction')
      when 'leader_checked' then jsonb_build_object('actor','manager','action','approve or return the job for quality')
      when 'manager_approved' then jsonb_build_object('actor','support','action','publish the approved version and mark delivery')
      when 'published' then jsonb_build_object('actor','support','action','mark the job delivered')
      when 'revision_requested' then jsonb_build_object('actor','designer','action','resubmit corrected work')
      when 'delivered' then jsonb_build_object('actor','system','action','none')
      when 'completed' then jsonb_build_object('actor','system','action','none')
      else jsonb_build_object('actor','system','action','none')
    end,
    'completed_steps', case pj.status
      when 'queued' then array[]::text[]
      when 'assigned' then array['job.assigned']
      when 'in_progress' then array['job.assigned','job.submitted']
      when 'submitted_for_review' then array['job.assigned','job.submitted']
      when 'leader_checked' then array['job.assigned','job.submitted','job.leader_checked']
      when 'manager_approved' then array['job.assigned','job.submitted','job.leader_checked','job.manager_approved']
      when 'published' then array['job.assigned','job.submitted','job.leader_checked','job.manager_approved','job.published']
      when 'delivered' then array['job.assigned','job.submitted','job.leader_checked','job.manager_approved','job.published','job.delivered']
      else array[]::text[]
    end
  )
  from public.production_jobs pj
  join public.order_items oi on oi.id = pj.order_item_id
  join public.orders o on o.id = oi.order_id
  where pj.id = p_job_id;
$$;

revoke all on function
  public.assign_production_job(uuid,uuid,text),
  public.submit_job_work(uuid,text,jsonb,uuid[]),
  public.leader_review_job(uuid,text,jsonb,text,jsonb),
  public.manager_approve_job(uuid,text,text,jsonb),
  public.support_publish_job(uuid,text),
  public.support_deliver_job(uuid,text),
  public.request_job_revision(uuid,text,text),
  public.replace_job_deliverable_requirements(uuid,jsonb),
  public.replace_job_checklists(uuid,jsonb),
  public.job_workflow_status(uuid)
from public, anon, authenticated;

grant execute on function
  public.assign_production_job(uuid,uuid,text),
  public.submit_job_work(uuid,text,jsonb,uuid[]),
  public.leader_review_job(uuid,text,jsonb,text,jsonb),
  public.manager_approve_job(uuid,text,text,jsonb),
  public.support_publish_job(uuid,text),
  public.support_deliver_job(uuid,text),
  public.request_job_revision(uuid,text,text),
  public.replace_job_deliverable_requirements(uuid,jsonb),
  public.replace_job_checklists(uuid,jsonb),
  public.job_workflow_status(uuid)
to service_role, authenticated;