import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { json, requireUser } from '../../../lib/api/production';

export const prerender = false;

const BUSINESS_TIME_ZONE = 'America/Chicago';

function getBusinessDayBounds(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = (date: Date) =>
    Object.fromEntries(
      formatter
        .formatToParts(date)
        .filter((part) => part.type !== 'literal')
        .map((part) => [part.type, Number(part.value)]),
    );

  const current = parts(now);
  const wallMidnight = Date.UTC(current.year, current.month - 1, current.day);
  const nextWallMidnight = wallMidnight + 24 * 60 * 60 * 1000;

  const offsetAtWallMidnight = (wallTime: number) => {
    const local = parts(new Date(wallTime));
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    return localAsUtc - wallTime;
  };

  const day = [
    String(current.year).padStart(4, '0'),
    String(current.month).padStart(2, '0'),
    String(current.day).padStart(2, '0'),
  ].join('-');

  return {
    day,
    start: new Date(wallMidnight - offsetAtWallMidnight(wallMidnight)).toISOString(),
    end: new Date(nextWallMidnight - offsetAtWallMidnight(nextWallMidnight)).toISOString(),
  };
}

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

  const requestedScope = new URL(request.url).searchParams.get('scope');

  // Managers/Admins use their separate client-scoped operational queue.
  if (roles.has('manager') || roles.has('admin')) {
    return json(403, { error: 'Managers and admins use /api/manager/production.' });
  }

  if (roles.has('support')) {
    // Support has its own explicit case scope, separate from production staff.
    const history = requestedScope === 'history';
    const fn = history ? 'support_authorized_job_history' : 'support_authorized_jobs';
    const { data: authorizedJobs, error: authzErr } = await supabase.rpc(fn);
    if (authzErr) {
      if (authzErr.code === '42501') return json(200, { jobs: [], scope: history ? 'history' : 'active' });
      return json(500, { error: `Authorization lookup failed: ${authzErr.message}` });
    }
    return json(200, { jobs: authorizedJobs ?? [], scope: history ? 'history' : 'active' });
  }

  const scope = requestedScope ?? 'today';
  if (scope !== 'today' && scope !== 'all') {
    return json(400, { error: 'scope must be today or all.' });
  }

  const assignmentRole = roles.has('leader') ? 'leader' : 'designer';
  const { data: staffRow } = await supabase
    .from('staff_profiles')
    .select('id')
    .eq('profile_id', user.id)
    .eq('status', 'active')
    .limit(1);
  const myStaff = staffRow?.[0]?.id ?? null;
  if (!myStaff) return json(200, { jobs: [], scope, assignment_role: assignmentRole });

  const { data: assignments } = await supabase
    .from('job_assignments')
    .select('job_id')
    .eq('staff_profile_id', myStaff)
    .eq('assignment_role', assignmentRole)
    .is('unassigned_at', null);
  const jobIds = [...new Set(((assignments ?? []) as Array<{ job_id: string }>).map((a) => a.job_id))];
  if (!jobIds.length) {
    const { day } = getBusinessDayBounds();
    return json(200, { jobs: [], scope, assignment_role: assignmentRole, day, time_zone: BUSINESS_TIME_ZONE });
  }

  let query = supabase
    .from('production_jobs')
    .select(
      'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note,created_at',
    )
    .in('id', jobIds)
    .order('created_at', { ascending: false });

  const day = getBusinessDayBounds();
  if (scope === 'today') {
    query = query.gte('created_at', day.start).lt('created_at', day.end);
  }

  const { data: jobs, error } = await query;
  if (error) return json(500, { error: error.message });
  return json(200, {
    jobs: jobs ?? [],
    scope,
    assignment_role: assignmentRole,
    day: day.day,
    time_zone: BUSINESS_TIME_ZONE,
  });
};
