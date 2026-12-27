import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'support', 'manager', 'admin')) {
    return json(403, { error: 'Support, manager or admin access required.' });
  }

  const { data, error } = await supabase.rpc('support_authorized_quote_requests');
  if (error) return json(500, { error: 'Could not load the shared queue.' });

  return json(200, { requests: data });
};