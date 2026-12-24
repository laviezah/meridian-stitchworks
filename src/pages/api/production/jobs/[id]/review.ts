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
  const decision = body?.decision;
  if (decision !== 'approve' && decision !== 'return') {
    return json(400, { error: 'decision must be approve or return.' });
  }
  const reasons = Array.isArray(body?.reasons) ? body.reasons : [];
  const note = typeof body?.note === 'string' ? body.note : '';
  const checklistResults = body?.checklist_results ?? null;

  const { data, error } = await supabase.rpc('leader_review_job', {
    p_job_id: id,
    p_decision: decision,
    p_reasons: reasons,
    p_note: note,
    p_checklist_results: checklistResults,
  });
  if (error) return rpcErrorResponse(error);
  return json(200, { result: data });
};