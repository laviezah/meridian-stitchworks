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
  const note = typeof body?.note === 'string' ? body.note : '';
  const checklist = Array.isArray(body?.checklist) ? body.checklist.filter((v: unknown): v is string => typeof v === 'string') : [];
  const fileIds = Array.isArray(body?.file_ids)
    ? body.file_ids.filter((v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v))
    : [];
  if (fileIds.length === 0) return json(400, { error: 'At least one deliverable file id is required.' });

  const { data, error } = await supabase.rpc('submit_job_work', {
    p_job_id: id,
    p_note: note,
    p_checklist: checklist,
    p_file_ids: fileIds,
  });
  if (error) return rpcErrorResponse(error);
  return json(200, { submission: data });
};