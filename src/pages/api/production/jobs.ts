import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { json, requireUser } from '../../../lib/api/production';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const user = await requireUser(supabase);
  if (!user) return json(401, { error: 'Unauthorized.' });

  const { data: rolesRows } = await supabase
    .from('user_role_assignments')
    .select('system_roles!inner(key)')
    .eq('profile_id', user.id)
    .is('revoked_at', null);
  const roles = new Set(((rolesRows ?? []) as Array<{ system_roles: { key: string } }>).map((r) => r.system_roles.key));

  // Role-scoped production queue. Managers/Admins use /api/manager/production
  // (their assigned accounts); Support sees the production queue for oversight;
  // production staff see only jobs with an active assignment to them.
  if (roles.has('manager') || roles.has('admin')) {
    return json(403, { error: 'Managers and admins use /api/manager/production.' });
  }

  if (roles.has('support')) {
    // Support sees only its authorized cases: jobs actively assigned to its
    // own staff profile OR jobs it has acted on (published/delivered via the
    // support RPCs, recorded in workflow_events). It cannot list or read
    // unrelated production jobs.
    const { data: supportStaff, error: staffErr } = await supabase
      .from('staff_profiles')
      .select('id')
      .eq('profile_id', user.id)
      .eq('status', 'active')
      .limit(1);
    if (staffErr) return json(500, { error: `Staff profile lookup failed: ${staffErr.message}` });
    const supportStaffId = supportStaff?.[0]?.id ?? null;

    const assignedJobIds = new Set<string>();
    if (supportStaffId) {
      const { data: supportAssignments, error: assignErr } = await supabase
        .from('support_case_assignments')
        .select('job_id')
        .eq('staff_profile_id', supportStaffId)
        .is('unassigned_at', null)
        .eq('status', 'active');
      if (assignErr) return json(500, { error: `Assignment lookup failed: ${assignErr.message}` });
      for (const a of (supportAssignments ?? []) as Array<{ job_id: string }>) {
        assignedJobIds.add(a.job_id);
      }
    }

    // Jobs the support has acted on (published/delivered) — its authorized
    // action history, not an unrestricted queue. Errors must surface, never
    // silently become an empty queue.
    const { data: supportActions, error: eventsErr } = await supabase
      .from('workflow_events')
      .select('entity_id')
      .eq('entity_type', 'production_job')
      .eq('actor_profile_id', user.id)
      .in('event_type', ['job.published', 'job.delivered']);
    if (eventsErr) return json(500, { error: `Workflow event lookup failed: ${eventsErr.message}` });
    for (const e of (supportActions ?? []) as Array<{ entity_id: string }>) {
      assignedJobIds.add(e.entity_id);
    }
    const supportJobIds = [...assignedJobIds];
    if (!supportJobIds.length) return json(200, { jobs: [] });

    const { data: jobs, error } = await supabase
      .from('production_jobs')
      .select(
        'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note,created_at',
      )
      .in('id', supportJobIds)
      .order('created_at', { ascending: false });
    if (error) return json(500, { error: error.message });
    return json(200, { jobs: jobs ?? [] });
  }

  const { data: staffRow } = await supabase
    .from('staff_profiles')
    .select('id')
    .eq('profile_id', user.id)
    .eq('status', 'active')
    .limit(1);
  const myStaff = staffRow?.[0]?.id ?? null;
  if (!myStaff) return json(200, { jobs: [] });

  const { data: assignments } = await supabase
    .from('job_assignments')
    .select('job_id')
    .eq('staff_profile_id', myStaff)
    .is('unassigned_at', null);
  const jobIds = [...new Set(((assignments ?? []) as Array<{ job_id: string }>).map((a) => a.job_id))];
  if (!jobIds.length) return json(200, { jobs: [] });

  const { data: jobs, error } = await supabase
    .from('production_jobs')
    .select(
      'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note,created_at',
    )
    .in('id', jobIds)
    .order('created_at', { ascending: false });
  if (error) return json(500, { error: error.message });
  return json(200, { jobs: jobs ?? [] });
};