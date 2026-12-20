import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Mark a single notification as read (sets read_at).
 *
 * - Authenticated required (401 otherwise).
 * - Ownership enforced twice: RLS policy notifications_update_own (recipient =
 *   auth.uid()) and an explicit recipient_profile_id = auth.uid() filter.
 * - Column-level grant restricts writes to read_at only (no payload/spoofing).
 * - 404 for missing OR non-owned ids (no existence leak; the user's client cannot
 *   read another user's row under RLS, so both cases collapse here).
 * - Idempotent: repeated calls just re-set read_at and succeed.
 */
export const PATCH: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const id = params.id;
  if (!id) return json(400, { error: 'Missing notification id.' });

  const { data, error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('recipient_profile_id', user.id)
    .select('id, read_at');
  if (error) return json(500, { error: 'Could not update notification.' });
  if (!data || data.length === 0) return json(404, { error: 'Notification not found or not accessible.' });

  return json(200, { ok: true, id: data[0].id, read_at: data[0].read_at });
};
