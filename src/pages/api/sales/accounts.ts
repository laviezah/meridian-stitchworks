import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'senior_sales')) {
    return json(403, { error: 'Senior Sales access required.' });
  }

  const { data: assignments, error } = await supabase
    .from('senior_sales_assignments')
    .select(
      'id, account_id, assignment_type, status, assigned_at, ended_at, reason, ' +
      'customer_accounts(id, name, code, status)',
    )
    .eq('status', 'active')
    .order('assigned_at', { ascending: false });

  if (error) return json(500, { error: 'Could not load assignments.' });

  const rows = (assignments ?? []) as Array<{
    id: string;
    account_id: string;
    assignment_type: string;
    customer_accounts: { id: string; name: string; code: string; status: string } | null;
  }>;

  const accounts = rows.map((a) => ({
    assignmentId: a.id,
    accountId: a.account_id,
    name: a.customer_accounts?.name ?? 'Unknown account',
    code: a.customer_accounts?.code ?? null,
    accountStatus: a.customer_accounts?.status ?? null,
    assignmentType: a.assignment_type,
  }));

  return json(200, { accounts });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'senior_sales')) {
    return json(403, { error: 'Senior Sales access required.' });
  }

  const body = await request.json().catch(() => null);
  const accountId = body?.account_id;
  const channel = body?.channel;
  const summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
  const visibility = body?.visibility === 'customer_visible' ? 'customer_visible' : 'internal';
  const outcome = body?.outcome ?? null;
  const followUpAt = body?.follow_up_at ?? null;

  if (typeof accountId !== 'string' || !accountId) return json(400, { error: 'account_id is required.' });
  if (!['call', 'email', 'meeting', 'note'].includes(channel)) return json(400, { error: 'Invalid channel.' });
  if (!summary) return json(400, { error: 'summary is required.' });
  if (visibility !== 'internal' && visibility !== 'customer_visible') {
    return json(400, { error: 'Invalid visibility.' });
  }
  if (outcome !== null && !['open','follow_up','resolved','declined','escalated','no_response'].includes(outcome)) {
    return json(400, { error: 'Invalid outcome.' });
  }

  const { data: row, error } = await supabase
    .from('quote_request_interactions')
    .insert({
      account_id: accountId,
      quote_request_id: null,
      channel,
      direction: 'outbound',
      summary,
      visibility,
      outcome,
      follow_up_at: followUpAt,
    })
    .select('id')
    .single();

  if (error) return json(403, { error: 'Could not record interaction.' });
  return json(201, { ok: true, id: row.id });
};