import type { APIRoute } from 'astro';
import { createAdminClient, createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async ({ cookies, request }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  const admin = createAdminClient();

  // Scope: the accounts this manager (or an admin) is assigned to. The admin
  // client is used only after this server-side authorization; rows are filtered
  // to the manager's own accounts before they reach the response.
  const { data: managerAssignments, error: assignmentError } = await admin
    .from('manager_client_assignments')
    .select('account_id')
    .eq('manager_profile_id', ctx.user.id)
    .eq('status', 'active');

  if (assignmentError) return json(500, { error: 'Could not load accounts.' });

  const accountIds = [...new Set((managerAssignments ?? []).map((a) => a.account_id))];
  if (!accountIds.length) return json(200, { jobs: [] });

  const { data: orders, error: ordersError } = await admin
    .from('orders')
    .select('id,order_reference,account_id')
    .in('account_id', accountIds);
  if (ordersError) return json(500, { error: 'Could not load orders.' });

  const orderIds = (orders ?? []).map((o) => o.id);
  if (!orderIds.length) return json(200, { jobs: [] });

  const { data: items, error: itemsError } = await admin
    .from('order_items')
    .select('id,order_id')
    .in('order_id', orderIds);
  if (itemsError) return json(500, { error: 'Could not load order items.' });

  const itemIds = (items ?? []).map((i) => i.id);
  if (!itemIds.length) return json(200, { jobs: [] });

  const { data: jobs, error: jobsError } = await admin
    .from('production_jobs')
    .select(
      'id,job_reference,revision_reference,classification,job_type,title,status,priority,due_at,created_at,order_item_id,current_submission_id,approved_submission_id,published_submission_id,delivered_submission_id,rejection_reason,approval_note',
    )
    .in('order_item_id', itemIds)
    .order('created_at', { ascending: false });
  if (jobsError) return json(500, { error: 'Could not load jobs.' });
  if (!jobs?.length) return json(200, { jobs: [] });

  const jobIds = jobs.map((j) => j.id);

  const [{ data: assignments }, { data: submissions }, { data: checklists }, { data: requirements }] =
    await Promise.all([
      admin
        .from('job_assignments')
        .select('id,job_id,staff_profile_id,assignment_role,assigned_by,unassigned_at')
        .in('job_id', jobIds),
      admin
        .from('job_submission_versions')
        .select('id,job_id,status,note,submitted_by,created_at')
        .in('job_id', jobIds),
      admin.from('job_checklists').select('id,job_id,item_text,required,sort_order').in('job_id', jobIds),
      admin
        .from('job_deliverable_requirements')
        .select('id,job_id,label,file_type,purpose,required')
        .in('job_id', jobIds),
    ]);

  const staffIds = [...new Set((assignments ?? []).map((a) => a.staff_profile_id))];
  const { data: staff } = staffIds.length
    ? await admin.from('staff_profiles').select('id,display_name,profile_id').in('id', staffIds)
    : { data: [] };
  const staffMap = new Map((staff ?? []).map((s) => [s.id, s]));

  const submissionIds = (submissions ?? []).map((s) => s.id);
  const { data: files } = submissionIds.length
    ? await admin
        .from('stored_files')
        .select('id,parent_id,file_name,mime_type,size_bytes,visibility')
        .in('parent_id', submissionIds)
        .eq('parent_type', 'job_submission')
    : { data: [] };
  const filesBySubmission = new Map<string, any[]>();
  for (const f of files ?? []) {
    const list = filesBySubmission.get(f.parent_id) ?? [];
    list.push(f);
    filesBySubmission.set(f.parent_id, list);
  }

  const orderMap = new Map((orders ?? []).map((o) => [o.id, o]));
  const itemMap = new Map((items ?? []).map((i) => [i.id, i]));
  const accountIds2 = [...new Set((orders ?? []).map((o) => o.account_id))];
  const { data: accounts } = accountIds2.length
    ? await admin.from('customer_accounts').select('id,name,code').in('id', accountIds2)
    : { data: [] };
  const accountMap = new Map((accounts ?? []).map((a) => [a.id, a]));

  const jobsOut = jobs.map((job) => {
    const order = orderMap.get(itemMap.get(job.order_item_id)?.order_id);
    const account = order ? accountMap.get(order.account_id) : null;
    const jobAssignments = (assignments ?? [])
      .filter((a) => a.job_id === job.id)
      .map((a) => ({
        id: a.id,
        staff_profile_id: a.staff_profile_id,
        assignment_role: a.assignment_role,
        assigned_by: a.assigned_by,
        active: a.unassigned_at === null,
        display_name: staffMap.get(a.staff_profile_id)?.display_name ?? null,
      }));
    const submission = (submissions ?? [])
      .filter((s) => s.job_id === job.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;

    return {
      id: job.id,
      job_reference: job.job_reference,
      revision_reference: job.revision_reference,
      classification: job.classification,
      job_type: job.job_type,
      title: job.title,
      status: job.status,
      priority: job.priority,
      due_at: job.due_at,
      created_at: job.created_at,
      order_reference: order?.order_reference ?? null,
      account_name: account?.name ?? null,
      assignments: jobAssignments,
      submission: submission
        ? {
            id: submission.id,
            status: submission.status,
            note: submission.note,
            submitted_by: submission.submitted_by,
            created_at: submission.created_at,
            files: (filesBySubmission.get(submission.id) ?? []).map((f) => ({
              id: f.id,
              file_name: f.file_name,
              mime_type: f.mime_type,
              size_bytes: f.size_bytes,
              visibility: f.visibility,
            })),
          }
        : null,
      checklists: (checklists ?? []).filter((c) => c.job_id === job.id),
      deliverable_requirements: (requirements ?? []).filter((r) => r.job_id === job.id),
      rejection_reason: job.rejection_reason,
      approval_note: job.approval_note,
    };
  });

  return json(200, { jobs: jobsOut });
};