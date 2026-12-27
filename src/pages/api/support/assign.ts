import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  const body = await request.json().catch(() => null);
  const requestId = body?.request_id;
  const staffProfileId = body?.staff_profile_id;
  const reason = body?.reason ?? null;

  if (typeof requestId !== 'string' || !requestId) return json(400, { error: 'request_id is required.' });
  if (typeof staffProfileId !== 'string' || !staffProfileId) {
    return json(400, { error: 'staff_profile_id is required.' });
  }

  const { data, error } = await supabase.rpc('support_assign_quote_request', {
    p_request_id: requestId,
    p_staff_profile_id: staffProfileId,
    p_reason: reason,
  });

  if (error) return json(409, { error: error.message });
  return json(201, { ok: true, result: data });
};