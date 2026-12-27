-- 0079_support_authorized_jobs_harden.sql
-- Forward-only: hardens public.support_authorized_jobs() so it authorizes the
-- CALLER inside the SECURITY DEFINER function itself (active Support role AND
-- active staff profile) before returning EITHER branch (assigned OR action
-- history). It no longer relies on the HTTP API role check, so direct RPC calls
-- are secure independently. The action-history branch is filtered to
-- entity_type='production_job' + actor_profile_id=auth.uid() +
-- event_type in ('job.published','job.delivered').
-- Replaces the 0078 sql function with a plpgsql version that raises 42501 for
-- non-Support/revoked callers. Grants are re-asserted (DROP+CREATE resets ACL).
-- TEST project jzmfoirxibdlziiqsibt only.

begin;

drop function if exists public.support_authorized_jobs();

create function public.support_authorized_jobs()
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
  -- before returning either branch. No reliance on the HTTP API role check.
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
    -- Not an active Support user (including revoked Support or non-Support):
    -- deny the direct RPC explicitly.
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
      -- Branch 1: actively assigned, unrevoked cases for the caller's own staff profile(s)
      select sca.job_id
      from public.support_case_assignments sca
      where sca.unassigned_at is null
        and sca.status = 'active'
        and sca.staff_profile_id = any(v_profile_ids)
      union
      -- Branch 2: jobs the caller acted on (publish/deliver), production_job only
      select we.entity_id
      from public.workflow_events we
      where we.actor_profile_id = auth.uid()
        and we.entity_type = 'production_job'
        and we.event_type in ('job.published', 'job.delivered')
    )
  ) j;

  return v_jobs;
end;
$function$;

-- Re-assert execute: not anon/PUBLIC; only authenticated/service_role.
revoke execute on function public.support_authorized_jobs() from public;
revoke execute on function public.support_authorized_jobs() from anon;
revoke execute on function public.support_authorized_jobs() from authenticated;
grant execute on function public.support_authorized_jobs() to authenticated;
revoke execute on function public.support_authorized_jobs() from service_role;
grant execute on function public.support_authorized_jobs() to service_role;

comment on function public.support_authorized_jobs() is
  'SECURITY DEFINER: returns job rows the authenticated ACTIVE Support user may see '
  '(own active unrevoked case assignments OR jobs acted on via publish/deliver, '
  'production_job only). Enforces active Support role + active staff profile INSIDE '
  'the function (raises 42501 otherwise) so direct RPC calls are independently secure. '
  'Used by the support queue list so assigned manager_approved jobs are reliably included.';

commit;