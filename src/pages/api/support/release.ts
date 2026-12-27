import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'support', 'manager', 'admin')) {
    return json(403, { error: 'Support, manager or admin access required.' });
  }

  const body = await request.json().catch(() => null);
  const assignmentId = body?.assignment_id;
  const reason = body?.reason ?? null;

  if (typeof assignmentId !== 'string' || !assignmentId) {
    return json(400, { error: 'assignment_id is required.' });
  }

  const { data, error } = await supabase.rpc('support_release_quote_request', {
    p_assignment_id: assignmentId,
    p_reason: reason,
  });

  if (error) return json(409, { error: error.message });
  return json(200, { ok: true, result: data });
};