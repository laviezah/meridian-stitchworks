import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../../../lib/supabase/server';
import { getSession, requireRole } from '../../../../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * POST /api/manager/quote-requests/[id]/quote/send — send the current draft.
 * Authorized: assigned manager or admin. Sets the current version to 'sent',
 * the request to 'quote_sent' (which notifies the customer), and audits.
 * Writes use the server (admin) client after an explicit ownership check.
 */
export const POST: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) return json(403, { error: 'Manager or admin access required.' });

  const qrId = params.id;
  if (!qrId) return json(400, { error: 'Missing request id.' });

  const admin = createAdminClient();
  const { data: req } = await admin.from('quote_requests').select('id, status, assigned_manager_profile_id').eq('id', qrId).maybeSingle();
  if (!req) return json(404, { error: 'Request not found.' });
  const isAdmin = ctx.roles.includes('admin');
  if (!isAdmin && req.assigned_manager_profile_id !== ctx.user.id) return json(403, { error: 'You can only send quotes for your assigned requests.' });

  const { data: quote } = await admin.from('quotes').select('id, current_version_id').eq('quote_request_id', qrId).maybeSingle();
  if (!quote?.current_version_id) return json(400, { error: 'No quote to send. Prepare a draft first.' });

  const { data: ver } = await admin.from('quote_versions').select('id, status').eq('id', quote.current_version_id).single();
  if (!ver) return json(404, { error: 'Version not found.' });
  if (ver.status !== 'draft') return json(409, { error: `Version is already '${ver.status}'.` });

  const { error: ue } = await admin.from('quote_versions').update({ status: 'sent' }).eq('id', ver.id);
  if (ue) return json(500, { error: 'Could not send quote.' });
  const { error: qre } = await admin.from('quote_requests').update({ status: 'quote_sent', updated_at: new Date().toISOString() }).eq('id', qrId);
  if (qre) return json(500, { error: 'Could not update request.' });

  await admin.from('activity_events').insert({
    actor_profile_id: ctx.user.id, action: 'quote.sent', entity_type: 'quote_request',
    entity_id: qrId, metadata: { quote_id: quote.id, version_id: ver.id, by: ctx.user.id },
  });

  return json(200, { ok: true, status: 'quote_sent' });
};
