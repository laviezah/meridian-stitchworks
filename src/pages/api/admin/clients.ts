import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession, hasRole } from '../../../lib/auth/session';
import { listAccountsWithAssignments } from '../../../lib/admin/assignments';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !hasRole(ctx, 'admin')) return json(403, { error: 'Forbidden.' });
  try {
    const clients = await listAccountsWithAssignments(supabase);
    return json(200, { clients });
  } catch {
    return json(500, { error: 'Could not load clients.' });
  }
};
