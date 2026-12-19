import type { APIRoute } from 'astro';
import { randomUUID } from 'node:crypto';
import { createSupabaseServerClient } from '../../../lib/supabase/server';
import { createAdminClient } from '../../../lib/supabase/server';
import { getSession } from '../../../lib/auth/session';

export const prerender = false;

const CATEGORIES = ['digitizing', 'vector_art', 'patches'] as const;

export const POST: APIRoute = async ({ request, cookies }) => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const userClient = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(userClient);
  if (!ctx.user) return json(401, { error: 'Sign in to submit a request.' });

  // Must be a customer with a membership (staff cannot submit customer requests).
  const { data: memberships } = await userClient
    .from('customer_account_memberships')
    .select('account_id')
    .eq('profile_id', ctx.user.id);
  if (!memberships?.length) return json(403, { error: 'No customer account found.' });
  const memberAccounts = memberships as Array<{ account_id: string }>;

  const body = await request.json().catch(() => null);
  const category = body?.category as string | undefined;
  if (!CATEGORIES.includes(category as any)) return json(400, { error: 'Invalid category.' });

  const items = body?.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 20) {
    return json(400, { error: 'Provide between 1 and 20 line items.' });
  }
  for (const it of items) {
    if (typeof it?.description !== 'string' || !it.description.trim()) {
      return json(400, { error: 'Every line item needs a description.' });
    }
    const qty = Number(it.quantity ?? 1);
    if (!Number.isFinite(qty) || qty <= 0) return json(400, { error: 'Quantity must be greater than 0.' });
  }

  // Resolve account: client-supplied (must be theirs) or the single membership.
  let accountId: string = body?.accountId;
  if (!accountId) {
    if (memberAccounts.length > 1) {
      return json(400, { error: 'Multiple accounts found; specify accountId.' });
    }
    accountId = memberAccounts[0].account_id;
  }
  const allowed = new Set(memberAccounts.map((m) => m.account_id));
  if (!allowed.has(accountId)) return json(403, { error: 'Account not found.' });

  const reference = 'MSW-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();

  const { data: created, error: reqError } = await userClient
    .from('quote_requests')
    .insert({
      account_id: accountId,
      submitted_by_profile_id: ctx.user.id,
      category,
      status: 'submitted',
      contact_preference: body?.contactPreference ?? null,
      requested_deadline: body?.requestedDeadline ?? null,
      project_notes: body?.projectNotes ?? null,
      reference,
    })
    .select('id, reference')
    .single();

  if (reqError || !created) return json(500, { error: 'Could not save the request.' });

  const rows = items.map((it: any, i: number) => ({
    quote_request_id: created.id,
    line_number: i + 1,
    description: it.description.trim(),
    quantity: Number(it.quantity ?? 1),
    specifications: it.specifications ?? {},
  }));

  const { error: itemsError } = await userClient.from('quote_request_items').insert(rows);
  if (itemsError) {
    await userClient.from('quote_requests').delete().eq('id', created.id);
    return json(500, { error: 'Could not save line items.' });
  }

  // Re-parent uploaded files via the server-checked attach_artwork() RPC
  // (validates uploader ownership + request-account membership).
  const fileIds: string[] = Array.isArray(body?.fileIds) ? body.fileIds : [];
  if (fileIds.length) {
    const { error: fileError } = await userClient.rpc('attach_artwork', {
      p_file_ids: fileIds,
      p_quote_request_id: created.id,
    });
    if (fileError) {
      // Non-fatal: the request stands; files remain staged.
      console.warn('[quote] attach_artwork failed:', fileError.message);
    }
  }

  // Audit event (server-side append).
  const admin = createAdminClient();
  await admin.from('activity_events').insert({
    actor_profile_id: ctx.user.id,
    action: 'quote_request.submitted',
    entity_type: 'quote_request',
    entity_id: created.id,
    metadata: { reference, category, accountId, itemCount: items.length },
  });

  return json(201, { id: created.id, reference: created.reference });
};
