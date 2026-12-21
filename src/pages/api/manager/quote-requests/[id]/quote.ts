import type { APIRoute } from 'astro';
import { createAdminClient } from '../../../../../lib/supabase/server';
import { createSupabaseServerClient } from '../../../../../lib/supabase/server';
import { getSession, requireRole } from '../../../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Map a Postgres exception from save_quote_draft to an HTTP status + message. */
function rpcError(error: { message?: string; code?: string } | null) {
  const msg = error?.message ?? 'Could not prepare the quote.';
  switch (error?.code) {
    case '42501': return json(403, { error: msg });
    case 'P0002': return json(404, { error: msg });
    case '22023':
    case '23514':
    case '23505': return json(400, { error: msg });
    default: return json(500, { error: msg });
  }
}

/**
 * POST /api/manager/quote-requests/[id]/quote — create or edit a draft quote
 * via the atomic save_quote_draft RPC (migration 0018).
 * Authorized: assigned manager or admin. Handles multi-line pricing (Priced /
 * Digitizing-only Free trial), per-line turnaround, discount, shipping
 * (chargeable / On us), tax, terms and expiry; totals are computed in the DB.
 * Writes use the service client; authorization is enforced inside the RPC.
 */
export const POST: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }
  const qrId = params.id;
  if (!qrId) return json(400, { error: 'Missing request id.' });

  const body = await request.json().catch(() => null);
  const lines = Array.isArray(body?.lines) ? body.lines : null;
  if (!lines || lines.length === 0) return json(400, { error: 'Provide at least one line.' });

  const header = {
    discount: body?.discount ?? 0,
    shipping_mode: body?.shipping_mode ?? 'chargeable',
    shipping: body?.shipping ?? 0,
    tax: body?.tax ?? 0,
    terms: body?.terms ?? null,
    expires_at: body?.expires_at ?? null,
    turnaround_text: body?.turnaround_text ?? null,
  };

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('save_quote_draft', {
    p_request_id: qrId,
    p_actor: ctx.user.id,
    p_lines: lines,
    p_header: header,
    p_discretionary_reason: body?.discretionary_reason ?? null,
  });
  if (error) return rpcError(error);

  const r = data as Record<string, unknown>;
  return r?.is_new ? json(201, { ok: true, ...r }) : json(200, { ok: true, ...r });
};