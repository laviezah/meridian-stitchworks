import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { getSession } from '../../../lib/auth/session';

export const prerender = false;

// Lightweight session check used by client components to gate authenticated flows
// (e.g. the public quote form) without exposing the full user object.
export const GET: APIRoute = async ({ cookies, request }) => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const userClient = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(userClient);
  if (!ctx.user) return json(401, { error: 'Unauthorized' });

  return json(200, { user: { id: ctx.user.id } });
};
