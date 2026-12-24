import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../../../lib/supabase/server';
import { json, jobId, requireUser, rpcErrorResponse } from '../../../../../lib/api/production';

export const prerender = false;

export const GET: APIRoute = async ({ params, cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const user = await requireUser(supabase);
  if (!user) return json(401, { error: 'Unauthorized.' });

  const id = jobId(params);
  if (!id) return json(400, { error: 'A valid job id is required.' });

  const { data, error } = await supabase.rpc('job_detail', { p_job_id: id });
  if (error) {
    if (error.code === '42501') return json(403, { error: error.message });
    if (error.code === 'P0002') return json(404, { error: error.message });
    return json(500, { error: error.message });
  }
  return json(200, { job: data });
};