import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../../../lib/supabase/server';
import { json, jobId, requireUser, rpcErrorResponse } from '../../../../../lib/api/production';

export const prerender = false;

export const POST: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const user = await requireUser(supabase);
  if (!user) return json(401, { error: 'Unauthorized.' });

  const id = jobId(params);
  if (!id) return json(400, { error: 'A valid job id is required.' });

  const body = await request.json().catch(() => null);
  const staffProfileId = body?.staff_profile_id;
  const role = body?.assignment_role;
  if (typeof staffProfileId !== 'string' || !/^[0-9a-f-]{36}$/i.test(staffProfileId)) {
    return json(400, { error: 'A valid staff profile id is required.' });
  }
  if (role !== 'leader' && role !== 'designer') {
    return json(400, { error: 'assignment_role must be leader or designer.' });
  }

  const { data, error } = await supabase.rpc('assign_production_job', {
    p_job_id: id,
    p_staff_profile_id: staffProfileId,
    p_assignment_role: role,
  });
  if (error) return rpcErrorResponse(error);
  return json(200, { assignment: data });
};