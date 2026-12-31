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
  const checklistResults = body?.checklist_results;
  if (!Array.isArray(checklistResults) || checklistResults.length > 100) {
    return json(400, { error: 'Provide the structured Leader checklist results.' });
  }
  for (const result of checklistResults) {
    if (
      !result ||
      typeof result !== 'object' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.checklist_id ?? '') ||
      !['pass', 'fail'].includes(result.result) ||
      (result.note !== undefined && (typeof result.note !== 'string' || result.note.length > 1000))
    ) {
      return json(400, { error: 'Each checklist result needs a valid item, Pass/Fail result and optional short note.' });
    }
  }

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