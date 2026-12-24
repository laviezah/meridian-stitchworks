import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../../lib/supabase/server';
import { json } from '../../../../lib/api/production';

export const prerender = false;

type OrderItem = {
  id: string;
  service_category: string | null;
  description: string | null;
  quantity: number | null;
};

type JobRow = {
  id: string;
  job_reference: string;
  revision_reference: string | null;
  classification: string;
  job_type: string;
  title: string;
  status: string;
  priority: string | null;
  due_at: string | null;
  order_item_id: string;
  revision_of_job_id: string | null;
  current_submission_id: string | null;
  approved_submission_id: string | null;
  published_submission_id: string | null;
  delivered_submission_id: string | null;
  rejection_reason: unknown;
  approval_note: string | null;
};

export const GET: APIRoute = async ({ params, cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const orderId = params.id;
  if (!orderId) return json(400, { error: 'A valid order id is required.' });

  const { data: itemsData, error: itemsError } = await supabase
    .from('order_items')
    .select('id, service_category, description, quantity')
    .eq('order_id', orderId);
  if (itemsError) return json(500, { error: itemsError.message });
  const items = (itemsData ?? []) as OrderItem[];
  if (items.length === 0) return json(404, { error: 'Order not found.' });

  const { data: jobsData, error } = await supabase
    .from('production_jobs')
    .select(
      'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,order_item_id,revision_of_job_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note',
    )
    .in('order_item_id', items.map((item) => item.id))
    .order('created_at', { ascending: true });

  if (error) return json(500, { error: error.message });
  const jobRows = (jobsData ?? []) as JobRow[];

  const submissionIds = jobRows
    .map((job) => job.approved_submission_id ?? job.published_submission_id ?? job.delivered_submission_id ?? job.current_submission_id)
    .filter((id): id is string => Boolean(id));

  let files: Array<Record<string, unknown>> = [];
  if (submissionIds.length > 0) {
    const { data: fileRows, error: fileError } = await supabase
      .from('stored_files')
      .select('id,file_name,mime_type,size_bytes,visibility,created_at')
      .eq('parent_type', 'job_submission')
      .in('parent_id', submissionIds);
    if (!fileError) files = (fileRows ?? []) as Array<Record<string, unknown>>;
  }

  return json(200, {
    order_id: orderId,
    items: items.map((item) => ({
      id: item.id,
      service_category: item.service_category,
      description: item.description,
      quantity: item.quantity,
      jobs: jobRows.filter((job) => job.order_item_id === item.id),
    })),
    files,
  });
};