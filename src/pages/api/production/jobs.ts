import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { json, requireUser } from '../../../lib/api/production';

export const prerender = false;

export const GET: APIRoute = async ({ cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const user = await requireUser(supabase);
  if (!user) return json(401, { error: 'Unauthorized.' });

  const { data: jobs, error } = await supabase
    .from('production_jobs')
    .select(
      'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,revision_of_job_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note,created_at',
    )
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) return json(500, { error: error.message });
  return json(200, { jobs: jobs ?? [] });
};