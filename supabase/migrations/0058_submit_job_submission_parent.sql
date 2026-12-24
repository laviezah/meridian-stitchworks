-- 0058_submit_job_submission_parent.sql
-- The stored_files parent-type allow-list did not include job_submission, so
-- submits could not attach deliverables to the submission they belong to.
-- Allow that parent and return submit_job_work to the submission-based model
-- (the publish/deliver file-visibility updates expect it).
alter table public.stored_files drop constraint if exists stored_files_parent_type_check;
alter table public.stored_files add constraint stored_files_parent_type_check
  check (parent_type = any (array['quote_request'::text, 'quote_version'::text, 'order'::text, 'job'::text, 'job_submission'::text, 'partner_order'::text]));

-- 0055_submit_job_parent_type.sql
-- Submitting moves the job to submitted_for_review (including after a
-- Leader/Manager return). The previous submission remains immutable in
-- job_submission_versions; a new version becomes the current submission.
-- Required deliverable matching is a single correlated EXISTS so the loop
-- variable is not referenced outside its SELECT scope. The submitted-item
-- array is aggregated from a LATERAL-style FROM so the set-returning
-- function is not nested inside an aggregate. Production files are parented
-- to the job (the stored_files parent_type allow-list has no job_submission
-- value), and the cross-job check compares the job parent directly.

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
  if v_job.status not in ('assigned','in_progress','revision_requested') then
    raise exception 'Job cannot be submitted from status %.', v_job.status using errcode = '22023';
  end if;

  -- Required deliverable slots: every required slot needs a matching uploaded file.
  if exists (
    select 1
    from public.job_deliverable_requirements r
    where r.job_id = p_job_id and r.required
      and not exists (
        select 1
        from public.stored_files sf
        where sf.id = any(p_file_ids)
          and (
            coalesce(nullif(btrim(r.file_type), ''), '') = ''
            or lower(sf.file_name) like '%' || lower(ltrim(r.file_type, '.')) || '%'
            or lower(sf.mime_type) like '%' || lower(ltrim(r.file_type, '.')) || '%'
          )
      )
  ) then
    select string_agg(r.label || coalesce(' (' || r.file_type || ')', ''), '; ')
      into v_required_files
    from public.job_deliverable_requirements r
    where r.job_id = p_job_id and r.required;
    raise exception 'Missing required deliverable: %', coalesce(v_required_files, 'file') using errcode = '22023';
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
    select coalesce(array_agg(t), array[]::text[])
      into v_submitted_items
    from jsonb_array_elements_text(p_checklist) t;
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
         status = 'submitted_for_review',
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

revoke all on function public.submit_job_work(uuid,text,jsonb,uuid[]) from public, anon, authenticated;
grant execute on function public.submit_job_work(uuid,text,jsonb,uuid[]) to service_role, authenticated;