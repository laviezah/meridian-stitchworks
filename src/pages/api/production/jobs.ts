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
    .select('system_roles:key')
    .eq('profile_id', user.id)
    .is('revoked_at', null);
  const roles = new Set(((rolesRows ?? []) as Array<{ key: string }>).map((r) => r.key));

  // Role-scoped production queue. Managers/Admins use /api/manager/production
  // (their assigned accounts); Support sees the production queue for oversight;
  // production staff see only jobs with an active assignment to them.
  if (roles.has('manager') || roles.has('admin')) {
    return json(403, { error: 'Managers and admins use /api/manager/production.' });
  }

  if (roles.has('support')) {
    // Admin client so the full oversight queue is returned even if the role's
    // RLS is narrow; support never writes through this endpoint.
    const { data: jobs, error } = await admin
      .from('production_jobs')
      .select(
        'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note,created_at',
      )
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