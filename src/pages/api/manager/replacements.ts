import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const STAFF_ERROR = /Unauthorized|Authentication required/;

/**
 * GET /api/manager/replacements — pending replacement requests visible to the
 * caller (Admin, or an active Manager for the account, enforced by RLS).
 * POST /api/manager/replacements — { request_id, decision: 'approved'|'rejected' }
 * decides via the RPC, which derives the actor from the session (auth.uid()) so
 * a customer cannot approve their own request.
 */
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const { data, error } = await supabase
    .from('replacement_requests')
    .select('id, account_id, parent_order_id, reason, status, requested_by_profile_id, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) return json(500, { error: 'Could not load replacement requests.' });
  return json(200, { requests: data ?? [] });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const body = await request.json().catch(() => null);
  const requestId = body?.request_id;
  const decision = body?.decision;
  if (typeof requestId !== 'string' || requestId.trim() === '') return json(400, { error: 'request_id is required.' });
  if (decision !== 'approved' && decision !== 'rejected') return json(400, { error: "decision must be 'approved' or 'rejected'." });

  const { data, error } = await supabase.rpc('decide_replacement_request', {
    p_request_id: requestId,
    p_decision: decision,
  });
  if (error) {
    const status = STAFF_ERROR.test(error.message) ? 403 : 400;
    return json(status, { error: error.message });
  }
  return json(200, data);
};