import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../lib/supabase/server';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Action = 'accept' | 'decline' | 'revision';

/**
 * POST /api/quote/[id]/respond — customer responds to a sent quote.
 * id = quote_request id. Only the submitting customer may respond.
 *   accept  -> atomic accept_quote RPC (one order, idempotent on repeat/race).
 *   decline -> version declined, request declined, audit.
 *   revision-> current version superseded, new draft v2 (items copied),
 *              request back to under_review, manager notified, audit.
 */
export const POST: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { error: 'Unauthorized.' });

  const qrId = params.id;
  if (!qrId) return json(400, { error: 'Missing request id.' });

  const body = await request.json().catch(() => null);
  const action = body?.action as Action | undefined;
  if (action !== 'accept' && action !== 'decline' && action !== 'revision') {
    return json(400, { error: 'action must be accept, decline, or revision.' });
  }

  const admin = createAdminClient();

  if (action === 'accept') {
    const { data, error } = await admin.rpc('accept_quote', {
      p_request_id: qrId,
      p_actor: user.id,
    });
    if (error) {
      const msg = error.message ?? 'Could not accept the quote.';
      if (error.code === '42501') return json(403, { error: msg });
      if (error.code === 'P0002') return json(404, { error: msg });
      if (error.code === '22023' || error.code === '23514') return json(409, { error: msg });
      return json(500, { error: msg });
    }
    const r = data as Record<string, unknown>;
    return json(200, { ok: true, status: r?.status, order_id: r?.order_id, order_reference: r?.order_reference ?? null, idempotent: r?.idempotent ?? false });
  }

  // decline / revision: load the request + quote with the caller's client (RLS)
  // and verify ownership before mutating.
  const { data: req } = await supabase
    .from('quote_requests')
    .select('id, status, submitted_by_profile_id, account_id')
    .eq('id', qrId).maybeSingle();
  if (!req) return json(404, { error: 'Request not found.' });
  if (req.submitted_by_profile_id !== user.id) return json(403, { error: 'Only the submitting customer can respond.' });
  if (req.status !== 'quote_sent') return json(409, { error: `Quote is not in a sent state (currently ${req.status}).` });

  const { data: quote } = await supabase
    .from('quotes').select('id, current_version_id').eq('quote_request_id', qrId).maybeSingle();
  if (!quote?.current_version_id) return json(409, { error: 'No quote.' });

  if (action === 'decline') {
    const { error: ve } = await admin.from('quote_versions')
      .update({ status: 'declined' }).eq('id', quote.current_version_id);
    if (ve) return json(500, { error: 'Could not update quote.' });
    const { error: qre } = await admin.from('quote_requests')
      .update({ status: 'declined', updated_at: new Date().toISOString() }).eq('id', qrId);
    if (qre) return json(500, { error: 'Could not update request.' });
    await admin.from('activity_events').insert({
      actor_profile_id: user.id, action: 'quote.declined', entity_type: 'quote_request',
      entity_id: qrId, metadata: { quote_id: quote.id, version_id: quote.current_version_id, by: user.id },
    });
    return json(200, { ok: true, status: 'declined' });
  }

  // revision: supersede current, create new draft v2 (items copied), back to
  // manager, notify manager, audit. The manager then edits v2 via save_quote_draft.
  const { data: cur } = await admin.from('quote_versions')
    .select('id, version_number').eq('id', quote.current_version_id).single();
  const { data: items } = await admin.from('quote_version_items')
    .select('*').eq('quote_version_id', quote.current_version_id);
  const newNum = (cur?.version_number ?? 1) + 1;
  const { error: se } = await admin.from('quote_versions')
    .update({ status: 'superseded' }).eq('id', quote.current_version_id);
  if (se) return json(500, { error: 'Could not supersede quote.' });
  const { data: newVer } = await admin.from('quote_versions').insert({
    quote_id: quote.id, version_number: newNum, status: 'draft',
    subtotal: 0, discount: 0, shipping: 0, tax: 0, total: 0,
    created_by: req.submitted_by_profile_id,
    is_revision: true, // customer revision request -> RE-XXXX
  }).select('id').single();
  if (!newVer) return json(500, { error: 'Could not create revised version.' });
  if (items && items.length) {
    await admin.from('quote_version_items').insert(items.map((i: any) => ({
      quote_version_id: newVer.id, line_number: i.line_number,
      quote_request_item_id: i.quote_request_item_id, description: i.description,
      quantity: i.quantity, unit_price: i.unit_price, amount: i.amount,
      pricing_mode: i.pricing_mode, service_category: i.service_category, turnaround: i.turnaround,
    })));
  }
  await admin.from('quotes').update({ current_version_id: newVer.id }).eq('id', quote.id);
  await admin.from('quote_requests').update({ status: 'under_review', updated_at: new Date().toISOString() }).eq('id', qrId);
  const { data: reqFull } = await admin.from('quote_requests')
    .select('assigned_manager_profile_id').eq('id', qrId).single();
  if (reqFull?.assigned_manager_profile_id) {
    await admin.from('notifications').insert({
      recipient_profile_id: reqFull.assigned_manager_profile_id, event_key: 'quote.revision_requested',
      channel: 'in_app', status: 'queued', dedupe_key: `quote.revision:${qrId}:${newNum}`,
      payload: { reference: qrId, quote_id: quote.id, version: newNum },
    });
  }
  await admin.from('activity_events').insert({
    actor_profile_id: user.id, action: 'quote.revision_requested', entity_type: 'quote_request',
    entity_id: qrId,
    metadata: { quote_id: quote.id, from_version: cur?.version_number, to_version: newNum, by: user.id },
  });
  return json(200, { ok: true, status: 'under_review', new_version_id: newVer.id });
};