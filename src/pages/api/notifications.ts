import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../lib/supabase/server';

export const prerender = false;

type NotifRow = {
  id: string; event_key: string; channel: string; status: string;
  payload: unknown; created_at: string; read_at: string | null;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * GET /api/notifications — retrieve the caller's notifications (read-only).
 *
 * This endpoint NEVER modifies state and NEVER marks anything read. Marking a
 * notification read is a separate operation: PATCH /api/notifications/[id]
 * (single) or PATCH /api/notifications (bulk mark many).
 * RLS scopes the select (a member sees their own; an admin sees all). The
 * column-level update grant on notifications is limited to read_at for the
 * mark-read endpoint, not this read path.
 */
export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  // RLS scopes this: a member sees their own notifications; an admin sees all.
  const { data: rows, error } = await supabase
      .from('notifications')
      .select('id, event_key, channel, status, payload, created_at, read_at')
      .eq('recipient_profile_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
  if (error) {
    // Server-side diagnostics only; the client still receives a generic 500.
    console.error('[api/notifications GET] load failed', error?.code, error?.message, error?.details, error?.hint);
    return json(500, { error: 'Could not load notifications.' });
  }

  const list = (rows ?? []) as NotifRow[];
  return json(200, {
    notifications: list.map((n) => ({ ...n, unread: !n.read_at })),
    unread: list.filter((n) => !n.read_at).length,
  });
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x: unknown): x is string => typeof x === 'string') : [];
  const all = Boolean(body?.all);

  let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('recipient_profile_id', user.id);
  if (!all) {
    if (ids.length === 0) return json(400, { error: 'Provide ids or all=true.' });
    q = q.in('id', ids);
  }
  const { data, error } = await q.select('id');
  if (error) return json(500, { error: 'Could not update notifications.' });
  return json(200, { updated: data?.length ?? 0 });
};
