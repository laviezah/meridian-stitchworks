import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../../lib/supabase/server';
import { getSession, requireRole } from '../../../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Line = {
  description: string; quantity?: number; unit_price: number;
  pricing_mode?: 'priced' | 'free_trial'; service_category?: 'digitizing' | 'vector_art' | 'patches';
  quote_request_item_id?: string | null;
};

/**
 * POST /api/manager/quote-requests/[id]/quote — prepare a draft quote.
 * Authorized: manager (assigned to the request) or admin. Creates one quote
 * + draft version v1 with line items and computes totals (single source of
 * truth: quote_version_items). Sets the request to ready_to_quote.
 * Writes use the server (admin) client after an explicit ownership check; the
 * request is read via the caller's client to confirm assignment.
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
  const turnaround_text: string | null = body?.turnaround_text ?? null;
  const terms: string | null = body?.terms ?? null;

  const admin = createAdminClient();
  const { data: req, error: reqErr } = await admin.from('quote_requests')
    .select('id, status, account_id, assigned_manager_profile_id').eq('id', qrId).maybeSingle();
  if (reqErr) return json(500, { error: 'Could not load request.' });
  if (!req) return json(404, { error: 'Request not found.' });
  const isAdmin = ctx.roles.includes('admin');
  const assignedToMe = req.assigned_manager_profile_id === ctx.user.id;
  if (!isAdmin && !assignedToMe) return json(403, { error: 'You can only prepare quotes for your assigned requests.' });

  // Validate lines and compute amounts.
  const prepared = lines.map((ln: Line, i: number) => {
    const qty = Number(ln.quantity ?? 1);
    const price = Number(ln.unit_price ?? 0);
    const mode = ln.pricing_mode ?? 'priced';
    const category = ln.service_category ?? 'digitizing';
    if (!Number.isFinite(qty) || qty <= 0) return null;
    if (!Number.isFinite(price) || price < 0) return null;
    if (mode === 'priced' && price <= 0) return null;
    if (mode === 'free_trial' && (price !== 0 || category !== 'digitizing')) return null;
    const amount = mode === 'free_trial' ? 0 : qty * price;
    return {
      line_number: i + 1,
      description: String(ln.description ?? '').slice(0, 500),
      quantity: qty,
      unit_price: mode === 'free_trial' ? 0 : price,
      amount,
      pricing_mode: mode,
      service_category: category,
      turnaround: turnaround_text,
      quote_request_item_id: ln.quote_request_item_id ?? null,
    };
  });
  if (prepared.some((p: unknown) => p === null)) return json(400, { error: 'Invalid line (check quantity/price/pricing mode).' });

  const subtotal = prepared.reduce((s: number, p: any) => s + p.amount, 0);

  // Create the quote (or reuse an existing draft) + version v1 (server client).
  const { data: existing } = await admin.from('quotes').select('id, current_version_id').eq('quote_request_id', qrId).maybeSingle();
  let quoteId = existing?.id;
  if (!quoteId) {
    const { data: q, error: qe } = await admin.from('quotes').insert({ quote_request_id: qrId, created_by: ctx.user.id }).select('id').single();
    if (qe) return json(500, { error: 'Could not create quote.' });
    quoteId = q.id;
  }
  const versionNum = 1;
  const { data: ver, error: ve } = await admin.from('quote_versions').insert({
    quote_id: quoteId, version_number: versionNum, status: 'draft',
    subtotal, discount: 0, shipping: 0, tax: 0, total: subtotal,
    turnaround_text, terms, created_by: ctx.user.id,
  }).select('id').single();
  if (ve) return json(500, { error: 'Could not create quote version.' });

  const items = prepared.map((p: any) => ({ ...p, quote_version_id: ver.id }));
  const { error: ie } = await admin.from('quote_version_items').insert(items);
  if (ie) return json(500, { error: 'Could not add quote line items.' });

  await admin.from('quotes').update({ current_version_id: ver.id }).eq('id', quoteId);
  await admin.from('quote_requests').update({ status: 'ready_to_quote', updated_at: new Date().toISOString() }).eq('id', qrId);

  await admin.from('activity_events').insert({
    actor_profile_id: ctx.user.id, action: 'quote.prepared', entity_type: 'quote_request',
    entity_id: qrId, metadata: { quote_id: quoteId, version_id: ver.id, version_number: versionNum, total: subtotal },
  });

  return json(201, { quote_id: quoteId, version_id: ver.id, version_number: versionNum, subtotal, total: subtotal });
};
