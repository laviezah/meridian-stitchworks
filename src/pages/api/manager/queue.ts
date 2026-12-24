import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

type QueueRow = {
  id: string; reference: string; account_id: string; category: string;
  status: string; assigned_manager_profile_id: string | null;
  created_at: string; requested_deadline: string | null;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  // RLS scopes the request list: a manager sees their managed accounts, an admin sees all.
  const { data: rows, error } = await supabase
    .from('quote_requests')
    .select('id, reference, account_id, category, status, assigned_manager_profile_id, created_at, requested_deadline')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return json(500, { error: 'Could not load queue.' });

  const requests = (rows ?? []) as QueueRow[];
  const ids = requests.map((r) => r.id);

  // Line-item counts via the admin client (trusted server; the request list itself is RLS-scoped above).
  const counts: Record<string, { itemCount: number; totalQuantity: number }> = {};
  if (ids.length) {
    const admin = createAdminClient();
    const { data: items } = await admin
      .from('quote_request_items')
      .select('quote_request_id, quantity')
      .in('quote_request_id', ids);
    for (const it of items ?? []) {
      const c = counts[it.quote_request_id] ?? { itemCount: 0, totalQuantity: 0 };
      c.itemCount += 1;
      c.totalQuantity += Number(it.quantity ?? 0);
      counts[it.quote_request_id] = c;
    }
  }

  // Workflow state (next actor/action + completed steps) in one batch RPC.
  // 0041 is service_role-only, hence the admin client. If the migration is not
  // yet applied, the queue still works with workflow: null (UI shows no next step).
  let workflows: Map<string, unknown> = new Map();
  if (ids.length) {
    const admin = createAdminClient();
    const { data: batch, error: wfError } = await admin.rpc('quote_workflow_status_batch', { p_ids: ids });
    if (wfError) {
      console.error('[manager/queue] workflow status unavailable:', wfError.message);
    } else {
      for (const w of (batch ?? []) as Array<{ request_id: string; workflow: unknown }>) {
        workflows.set(w.request_id, w.workflow);
      }
    }
  }

  return json(200, {
    requests: requests.map((r) => ({
      ...r,
      workflow: workflows.get(r.id) ?? null,
      ...(counts[r.id] ?? { itemCount: 0, totalQuantity: 0 }),
    })),
  });
};
