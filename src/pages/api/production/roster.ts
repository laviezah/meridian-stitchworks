import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { json, requireUser, rpcErrorResponse } from '../../../lib/api/production';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const user = await requireUser(supabase);
  if (!user) return json(401, { error: 'Unauthorized.' });

  const url = new URL(request.url);
  const jobId = url.searchParams.get('job_id') ?? '';
  const assignmentRole = url.searchParams.get('assignment_role');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId)) {
    return json(400, { error: 'A valid job_id is required.' });
  }
  if (assignmentRole !== 'leader' && assignmentRole !== 'designer') {
    return json(400, { error: 'assignment_role must be leader or designer.' });
  }

  const { data, error } = await supabase.rpc('production_roster', {
    p_job_id: jobId,
    p_assignment_role: assignmentRole,
  });
  if (error) return rpcErrorResponse(error);
  return json(200, { staff: data ?? [], job_id: jobId, assignment_role: assignmentRole });
};
