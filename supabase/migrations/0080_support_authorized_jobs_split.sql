-- 0080_support_authorized_jobs_split.sql
-- Forward-only: separate the ACTIVE Support queue from HISTORICAL action jobs.
--  * support_authorized_jobs() now returns ONLY actively assigned jobs (the active queue).
--  * new support_authorized_job_history() returns jobs the caller ACTED ON
--    (job.published/job.delivered) that are NOT actively assigned (historical).
-- Both enforce the active Support role AND active staff profile INSIDE the function
-- (42501 otherwise) so direct RPCs are independently secure; both are
-- production_job-only / self-scoped and never expose a draft current_submission_id.
-- Replaces 0078/0079 behaviour for the queue (assigned-only) and adds history.
-- TEST project jzmfoirxibdlziiqsibt only.

begin;

-- Active queue: actively assigned jobs ONLY (no historical action-only jobs).
create or replace function public.support_authorized_jobs()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_profile_ids uuid[];
  v_jobs jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Require an active Support role AND active staff profile INSIDE the function,
  -- before returning anything (assigned OR historical). No HTTP role check.
  select coalesce(array_agg(distinct sp.id), array[]::uuid[])
    into v_profile_ids
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'support'
  where sp.profile_id = auth.uid()
    and sp.status = 'active';

  if v_profile_ids is null or array_length(v_profile_ids, 1) is null then
    raise exception 'Support role required.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', j.id,
        'job_reference', j.job_reference,
        'revision_reference', j.revision_reference,
        'classification', j.classification,
        'job_type', j.job_type,
        'title', j.title,
        'status', j.status,
        'priority', j.priority,
        'due_at', j.due_at,
        'order_item_id', j.order_item_id,
        -- list never exposes the draft current_submission_id; detail resolves authorization
        'current_submission_id', null,
        'approved_submission_id', j.approved_submission_id,
        'published_submission_id', j.published_submission_id,
        'delivered_submission_id', j.delivered_submission_id,
        'rejection_reason', j.rejection_reason,
        'approval_note', j.approval_note,
        'created_at', j.created_at
      ) order by j.created_at desc
    ),
    '[]'::jsonb
  )
  into v_jobs
  from (
    select pj.*
    from public.production_jobs pj
    where pj.id in (
      -- ACTIVE: only actively assigned, unrevoked cases for the caller.
      select sca.job_id
      from public.support_case_assignments sca
      where sca.unassigned_at is null
        and sca.status = 'active'
        and sca.staff_profile_id = any(v_profile_ids)
    )
  ) j;

  return v_jobs;
end;
$function$;

-- Historical: jobs the caller acted on (publish/deliver) that are NOT actively assigned.
create function public.support_authorized_job_history()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_profile_ids uuid[];
  v_jobs jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct sp.id), array[]::uuid[])
    into v_profile_ids
  from public.staff_profiles sp
  join public.user_role_assignments ura
    on ura.profile_id = sp.profile_id and ura.revoked_at is null
  join public.system_roles sr
    on sr.id = ura.role_id and sr.key = 'support'
  where sp.profile_id = auth.uid()
    and sp.status = 'active';

  if v_profile_ids is null or array_length(v_profile_ids, 1) is null then
    raise exception 'Support role required.' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', j.id,
        'job_reference', j.job_reference,
        'revision_reference', j.revision_reference,
        'classification', j.classification,
        'job_type', j.job_type,
        'title', j.title,
        'status', j.status,
        'priority', j.priority,
        'due_at', j.due_at,
        'order_item_id', j.order_item_id,
        'current_submission_id', null,
        'approved_submission_id', j.approved_submission_id,
        'published_submission_id', j.published_submission_id,
        'delivered_submission_id', j.delivered_submission_id,
        'rejection_reason', j.rejection_reason,
        'approval_note', j.approval_note,
        'created_at', j.created_at
      ) order by j.created_at desc
    ),
    '[]'::jsonb
  )
  into v_jobs
  from (
    select pj.*
    from public.production_jobs pj
    where pj.id in (
      select we.entity_id
      from public.workflow_events we
      where we.actor_profile_id = auth.uid()
        and we.entity_type = 'production_job'
        and we.event_type in ('job.published', 'job.delivered')
        -- HISTORICAL only: exclude jobs still actively assigned to the caller
        -- (those belong to the active queue, not history).
        and not exists (
          select 1
          from public.support_case_assignments sca
          where sca.job_id = pj.id
            and sca.unassigned_at is null
            and sca.status = 'active'
            and sca.staff_profile_id = any(v_profile_ids)
        )
    )
  ) j;

  return v_jobs;
end;
$function$;

-- Grants: a NEW function defaults to PUBLIC execute — revoke; only authenticated/service_role.
-- (CREATE OR REPLACE on the queue preserves its existing grants; re-assert not-anon/public anyway.)
revoke execute on function public.support_authorized_jobs() from public;
revoke execute on function public.support_authorized_jobs() from anon;
grant execute on function public.support_authorized_jobs() to authenticated;

revoke execute on function public.support_authorized_job_history() from public;
revoke execute on function public.support_authorized_job_history() from anon;
revoke execute on function public.support_authorized_job_history() from authenticated;
grant execute on function public.support_authorized_job_history() to authenticated;
revoke execute on function public.support_authorized_job_history() from service_role;
grant execute on function public.support_authorized_job_history() to service_role;

comment on function public.support_authorized_jobs() is
  'ACTIVE SUPPORT QUEUE: actively assigned jobs only (no historical action-only jobs). Enforces active Support role + active staff profile inside the function (42501 otherwise).';
comment on function public.support_authorized_job_history() is
  'HISTORICAL: jobs the caller acted on (job.published/job.delivered) that are NOT actively assigned. production_job-only, self-scoped, same in-function guard, no draft current_submission_id.';

commit;