-- 20261231160851_leader_review_structured_checklist.sql
-- Persist validated Leader checklist outcomes on the existing production job.
-- No parallel checklist/result table is introduced.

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
set search_path = ''
as $$
declare
  v_job public.production_jobs;
  v_submitter uuid;
  v_manager uuid;
  v_results jsonb := coalesce(p_checklist_results, '[]'::jsonb);
  v_item jsonb;
  v_checklist_id_text text;
  v_checklist_id uuid;
  v_result text;
  v_seen_ids uuid[] := array[]::uuid[];
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not (public.is_admin() or public.job_is_leader(p_job_id)) then
    raise exception 'Only the assigned Leader can review this job.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve','return') then
    raise exception 'Decision must be approve or return.' using errcode = '22023';
  end if;

  select * into v_job
  from public.production_jobs
  where id = p_job_id;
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

  -- Validate every supplied result against the checklist rows for this job.
  if jsonb_typeof(v_results) <> 'array' then
    raise exception 'Checklist results must be an array.' using errcode = '22023';
  end if;

  for v_item in
    select entry.value
    from jsonb_array_elements(v_results) as entry(value)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each checklist result must be an object.' using errcode = '22023';
    end if;

    v_checklist_id_text := v_item->>'checklist_id';
    if v_checklist_id_text is null
       or v_checklist_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Each checklist result needs a valid checklist_id.' using errcode = '22023';
    end if;
    v_checklist_id := v_checklist_id_text::uuid;

    if v_checklist_id = any(v_seen_ids) then
      raise exception 'A checklist item can only be reviewed once.' using errcode = '22023';
    end if;
    v_seen_ids := array_append(v_seen_ids, v_checklist_id);

    if not exists (
      select 1
      from public.job_checklists jc
      where jc.id = v_checklist_id
        and jc.job_id = p_job_id
    ) then
      raise exception 'Checklist item does not belong to this job.' using errcode = '22023';
    end if;

    v_result := v_item->>'result';
    if v_result is null or v_result not in ('pass','fail') then
      raise exception 'Checklist result must be pass or fail.' using errcode = '22023';
    end if;

    if v_item ? 'note' and (
      jsonb_typeof(v_item->'note') <> 'string'
      or length(v_item->>'note') > 1000
    ) then
      raise exception 'Checklist notes must be text up to 1000 characters.' using errcode = '22023';
    end if;
  end loop;

  -- Every required checklist item must receive a result, whether approving or
  -- returning. Optional items may be omitted.
  if exists (
    select 1
    from public.job_checklists jc
    where jc.job_id = p_job_id
      and jc.required
      and not exists (
        select 1
        from jsonb_array_elements(v_results) as entry(value)
        where entry.value->>'checklist_id' = jc.id::text
      )
  ) then
    raise exception 'Complete every required checklist item before submitting the Leader review.' using errcode = '22023';
  end if;

  if p_decision = 'approve' and exists (
    select 1
    from public.job_checklists jc
    where jc.job_id = p_job_id
      and jc.required
      and exists (
        select 1
        from jsonb_array_elements(v_results) as entry(value)
        where entry.value->>'checklist_id' = jc.id::text
          and entry.value->>'result' <> 'pass'
      )
  ) then
    raise exception 'A job with a failed required checklist item must be returned for correction.' using errcode = '22023';
  end if;

  v_manager := public.job_account_manager(public.job_order_account_id(p_job_id));

  if p_decision = 'approve' then
    update public.production_jobs
       set status = 'leader_checked',
           leader_checked_at = now(),
           leader_checked_by = auth.uid(),
           leader_check_results = v_results,
           updated_at = now()
     where id = p_job_id;

    insert into public.workflow_events
      (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
    values
      ('production_job', p_job_id, 'job.leader_checked', 'leader_approve', auth.uid(), 'staff',
       'job.leader_checked:' || p_job_id::text,
       jsonb_build_object('note', p_note, 'checklist_results', v_results))
    on conflict (idempotency_key) do nothing;

    perform public.notify_profiles(
      array_remove(array[v_manager], null),
      'job.leader_checked',
      jsonb_build_object('job_id', p_job_id, 'job_reference', v_job.job_reference,
        'order_id', (select oi.order_id from public.order_items oi where oi.id = v_job.order_item_id),
        'action', 'Review and approve or return the production job'),
      'job.leader_checked:' || p_job_id::text
    );

    return jsonb_build_object('status', 'leader_checked');
  end if;

  if p_reasons is null
     or jsonb_typeof(p_reasons) <> 'array'
     or jsonb_array_length(p_reasons) = 0 then
    raise exception 'A return requires at least one reason.' using errcode = '22023';
  end if;

  update public.production_jobs
     set status = 'revision_requested',
         rejection_reason = p_reasons,
         approval_note = p_note,
         leader_check_results = v_results,
         updated_at = now()
   where id = p_job_id;

  insert into public.workflow_events
    (entity_type, entity_id, event_type, action, actor_profile_id, actor_type, idempotency_key, payload)
  values
    ('production_job', p_job_id, 'job.revision_requested', 'leader_return', auth.uid(), 'staff',
     'job.revision_requested:' || p_job_id::text || ':leader',
     jsonb_build_object('reasons', p_reasons, 'note', p_note, 'checklist_results', v_results))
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

comment on function public.leader_review_job(uuid,text,jsonb,text,jsonb) is
  'Assigned Leader first-level review with job-owned, unique checklist result validation; all required items must be answered and pass before Leader approval.';
