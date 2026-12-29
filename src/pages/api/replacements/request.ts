import type { APIRoute } from 'astro';
import { createSupabaseServerClient } from '../../../lib/supabase/server';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function statusForError(message: string): number {
  if (message.includes('not found')) return 404;
  if (message.includes('Unauthorized') || message.includes('Authentication')) return 403;
  if (message.includes('already exists') || message.includes('pending')) return 409;
  return 400;
}

/**
 * POST /api/replacements/request — customer creates a pending replacement
 * request (reason + valid parent order). The RPC re-checks ownership, the
 * reason length, duplicate pending requests and idempotency server-side.
 */
export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const body = await request.json().catch(() => null);
  const parentOrderId = body?.parent_order_id;
  const reason = body?.reason;
  const key = body?.idempotency_key;
  if (typeof parentOrderId !== 'string' || parentOrderId.trim() === '') return json(400, { error: 'parent_order_id is required.' });
  if (typeof reason !== 'string' || reason.trim().length < 5) return json(400, { error: 'A reason of at least 5 characters is required.' });
  if (typeof key !== 'string' || key.trim() === '') return json(400, { error: 'idempotency_key is required.' });

  const { data, error } = await supabase.rpc('request_replacement', {
    p_parent_order_id: parentOrderId,
    p_reason: reason,
    p_idempotency_key: key,
  });
  if (error) return json(statusForError(error.message), { error: error.message });
  return json(201, data);
};