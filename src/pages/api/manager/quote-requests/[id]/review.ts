import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../../../lib/supabase/server';
import { getSession, requireRole } from '../../../../../lib/auth/session';
import { canReview, isValidTransition, REVIEW_STATUSES, type ReviewStatus } from '../../../../../lib/manager/review';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const PATCH: APIRoute = async ({ params, request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'manager', 'admin')) {
    return json(403, { error: 'Manager or admin access required.' });
  }

  const id = params.id;
  if (!id) return json(400, { error: 'Missing request id.' });

  const body = await request.json().catch(() => null);
  const next = body?.status as string | undefined;
  if (!next || !REVIEW_STATUSES.includes(next as ReviewStatus)) {
    return json(400, { error: 'Invalid status.' });
  }

  // Load the request with the caller's client (RLS) to read current state + assignment.
  const { data: current, error: loadError } = await supabase
    .from('quote_requests')
    .select('id, status, assigned_manager_profile_id, account_id')
    .eq('id', id)
    .maybeSingle();
  if (loadError) return json(500, { error: 'Could not load request.' });
  if (!current) return json(404, { error: 'Request not found.' });

  const isAdmin = ctx.roles.includes('admin');
  const assignedToMe = current.assigned_manager_profile_id === ctx.user.id;
  if (!canReview({ role: isAdmin ? 'admin' : 'manager', isAdmin, assignedToMe })) {
    return json(403, { error: 'You can only review requests assigned to you.' });
  }
  if (!isValidTransition(current.status as ReviewStatus, next as ReviewStatus)) {
    return json(400, { error: `Cannot move from ${current.status} to ${next}.` });
  }

  const { data: updated, error: updError } = await supabase
    .from('quote_requests')
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, status');
  if (updError) return json(500, { error: 'Could not update request.' });
  if (!updated || updated.length === 0) return json(409, { error: 'Request changed; reload and retry.' });

  // Audit the review (the status-change trigger notifies the customer).
  const admin = createAdminClient();
  await admin.from('activity_events').insert({
    actor_profile_id: ctx.user.id,
    action: 'quote_request.reviewed',
    entity_type: 'quote_request',
    entity_id: id,
    metadata: { from: current.status, to: next, note: body?.note ?? null, by: ctx.user.id },
  });

  return json(200, { ok: true, id, status: next });
};
