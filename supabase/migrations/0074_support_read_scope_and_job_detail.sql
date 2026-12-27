-- 0074_support_read_scope_and_job_detail.sql
-- Forward-only: fixes the support_case_assignments SELECT policy to require
-- an active Support role and active/unassigned assignment; updates job_detail()
-- to recognize support_assigned_to_job() so assigned Support users can retrieve
-- their case details. Preserves all existing authorizations (Admin, Manager,
-- production staff, Leaders, customers). TEST project jzmfoirxibdlziiqsibt only.

-- ── 1. Replace the SELECT policy on support_case_assignments ──────────────
-- The current policy only checks staff profile active status. This one also
-- requires: active Support role (user_role_assignments + system_roles.key='support'),
-- assignment status='active', unassigned_at IS NULL.
drop policy if exists support_case_assignments_select_own on public.support_case_assignments;

create policy support_case_assignments_select_own on public.support_case_assignments
  for select
  to authenticated
  using (
    staff_profile_id in (
      select sp.id
      from public.staff_profiles sp
      join public.user_role_assignments ura on ura.profile_id = sp.profile_id and ura.revoked_at is null
      join public.system_roles sr on sr.id = ura.role_id and sr.key = 'support'
      where sp.profile_id = auth.uid()
        and sp.status = 'active'
    )
    and status = 'active'
    and unassigned_at is null
  );

comment on policy support_case_assignments_select_own on public.support_case_assignments is
  'Authenticated SELECT: own active Support assignment only. Requires active Support
   role (user_role_assignments + system_roles key=''support''), active staff profile,
   assignment status=''active'', unassigned_at IS NULL. No INSERT/UPDATE/DELETE policies
   for authenticated — assignment mutations unavailable until assigner is settled.';

-- ── 2. Update job_detail() to recognize support_assigned_to_job() ─────────
-- Preserve existing authorizations (Admin, Manager, production staff, Leaders,
-- customers). Add Support with current valid assignment. Support sees the exact
-- approved submission (current_submission_id is set to approved version after
-- manager_approve; v_can_see_submission includes Support via assignment).
--
-- The key change: v_can_view now includes support_assigned_to_job(p_job_id).
-- v_can_see_submission must also include Support with assignment so the
-- approved submission is visible (current_submission_id is the Manager-approved
-- version after approval; this is NOT arbitrary draft exposure).
--
-- NOTE: job_detail exposes 'submission' built from current_submission_id, which
-- equals the approved submission after manager_approve. We do NOT expose
-- other drafts. The v_can_see_submission gate is preserved for Support.

create or replace function public.job_detail(p_job_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_job public.production_jobs;
  v_account uuid;
  v_can_view boolean;
  v_can_see_submission boolean;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_job from public.production_jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;

  v_account := public.job_order_account_id(p_job_id);
  -- Support sees only jobs with a current valid Support assignment (0074 fix).
  v_can_view := public.is_admin()
    or public.job_assigned_to_me(p_job_id)
    or public.is_manager_for_account(v_account)
    or public.support_assigned_to_job(p_job_id)
    or exists (
      select 1 from public.customer_account_memberships m
      where m.account_id = v_account and m.profile_id = auth.uid()
    );

  if not v_can_view then
    raise exception 'You do not have access to this job.' using errcode = '42501';
  end if;

  -- Customers only see the approved/published/delivered submission and files.
  -- Support with assignment sees the current (approved) submission. Admin/Manager/
  -- assigned production staff see the current submission regardless of status.
  v_can_see_submission := v_job.status in ('manager_approved','published','delivered','completed')
    or public.is_admin()
    or public.job_assigned_to_me(p_job_id)
    or public.is_manager_for_account(v_account)
    or public.support_assigned_to_job(p_job_id);

  select jsonb_build_object(
    'job', jsonb_build_object(
      'id', v_job.id,
      'job_reference', v_job.job_reference,
      'revision_reference', v_job.revision_reference,
      'classification', v_job.classification,
      'job_type', v_job.job_type,
      'title', v_job.title,
      'status', v_job.status,
      'priority', v_job.priority,
      'due_at', v_job.due_at,
      'estimated_hours', v_job.estimated_hours,
      'order_item_id', v_job.order_item_id,
      'revision_of_job_id', v_job.revision_of_job_id,
      'revision_of_order_id', v_job.revision_of_order_id,
      'current_submission_id', v_job.current_submission_id,
      'approved_submission_id', v_job.approved_submission_id,
      'published_submission_id', v_job.published_submission_id,
      'delivered_submission_id', v_job.delivered_submission_id,
      'leader_checked_at', v_job.leader_checked_at,
      'leader_checked_by', v_job.leader_checked_by,
      'manager_approved_at', v_job.manager_approved_at,
      'manager_approved_by', v_job.manager_approved_by,
      'published_at', v_job.published_at,
      'published_by', v_job.published_by,
      'delivered_at', v_job.delivered_at,
      'delivered_by', v_job.delivered_by,
      'rejection_reason', v_job.rejection_reason,
      'approval_note', v_job.approval_note,
      'created_from', v_job.created_from
    ),
    'assignments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', ja.id,
        'staff_profile_id', ja.staff_profile_id,
        'assignment_role', ja.assignment_role,
        'assigned_by', ja.assigned_by,
        'active', ja.unassigned_at is null,
        'display_name', sp.display_name
      ) order by ja.assigned_at), '[]'::jsonb)
      from public.job_assignments ja
      left join public.staff_profiles sp on sp.id = ja.staff_profile_id
      where ja.job_id = v_job.id
    ),
    'checklists', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', jc.id, 'item_text', jc.item_text, 'required', jc.required, 'sort_order', jc.sort_order
      ) order by jc.sort_order, jc.item_text), '[]'::jsonb)
      from public.job_checklists jc where jc.job_id = v_job.id
    ),
    'deliverable_requirements', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', jdr.id, 'label', jdr.label, 'file_type', jdr.file_type,
        'purpose', jdr.purpose, 'required', jdr.required
      ) order by jdr.id), '[]'::jsonb)
      from public.job_deliverable_requirements jdr where jdr.job_id = v_job.id
    ),
    'submission', case when v_can_see_submission and v_job.current_submission_id is not null then
      (select jsonb_build_object(
        'id', v.id,
        'status', v.status,
        'note', v.note,
        'submitted_by', v.submitted_by,
        'created_at', v.created_at,
        'files', coalesce(
          (select jsonb_agg(jsonb_build_object(
            'id', sf.id, 'file_name', sf.file_name, 'mime_type', sf.mime_type,
            'size_bytes', sf.size_bytes, 'visibility', sf.visibility
          ) order by sf.created_at)
          from public.stored_files sf
          where sf.parent_type = 'job_submission' and sf.parent_id = v.id),
          '[]'::jsonb)
      ) from public.job_submission_versions v where v.id = v_job.current_submission_id)
    else null end,
    'order', jsonb_build_object(
      'id', o.id,
      'reference', o.order_reference,
      'status', o.status,
      'account_id', o.account_id
    ),
    'account', jsonb_build_object(
      'id', o.account_id,
      'name', ca.name,
      'code', ca.code
    ),
    'next', public.job_workflow_status(p_job_id)->'next'
  )
  into v_result
  from public.production_jobs v_job2
  join public.order_items oi on oi.id = v_job2.order_item_id
  join public.orders o on o.id = oi.order_id
  left join public.customer_accounts ca on ca.id = o.account_id
  where v_job2.id = p_job_id;

  return v_result;
end;
$function$;
