-- 0078_support_authorized_jobs.sql
-- Forward-only: SECURITY DEFINER helper returning the job rows the authenticated
-- Support user may see (actively assigned AND unrevoked, OR acted on via
-- publish/deliver). Used by the /api/production/jobs support branch so the list
-- is consistent with the RLS policy and reliably includes assigned
-- manager_approved jobs (client-side RLS on production_jobs could drop them).
-- Returns only the caller's own authorized jobs; no unrelated jobs.
-- TEST project jzmfoirxibdlziiqsibt only.

drop function if exists public.support_authorized_job_ids();

create or replace function public.support_authorized_jobs()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
        'current_submission_id', case when false then j.current_submission_id else null end, -- list hides draft ids; detail resolves authorization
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
  from (
    select pj.*
    from public.production_jobs pj
    where pj.id in (
      select sca.job_id
      from public.support_case_assignments sca
      where sca.unassigned_at is null
        and sca.status = 'active'
        and sca.staff_profile_id = any(public.support_own_active_staff_profile_ids())
      union
      select we.entity_id
      from public.workflow_events we
      where we.actor_profile_id = auth.uid()
        and we.event_type in ('job.published', 'job.delivered')
    )
  ) j;
$function$;

-- Harden execute: not anon/PUBLIC; only authenticated/service_role.
revoke execute on function public.support_authorized_jobs() from public;
revoke execute on function public.support_authorized_jobs() from anon;
revoke execute on function public.support_authorized_jobs() from authenticated;
grant execute on function public.support_authorized_jobs() to authenticated;
revoke execute on function public.support_authorized_jobs() from service_role;
grant execute on function public.support_authorized_jobs() to service_role;

comment on function public.support_authorized_jobs() is
  'SECURITY DEFINER: returns the job rows the authenticated Support user may see '
  '(own active unrevoked case assignments OR jobs acted on via publish/deliver). '
  'Used by the support queue list so assigned manager_approved jobs are reliably included.';