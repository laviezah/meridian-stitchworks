import type { APIRoute } from 'astro';
import { createSupabaseServerClient, createAdminClient } from '../../../lib/supabase/server';
import { getSession, requireRole } from '../../../lib/auth/session';

export const prerender = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const STATUSES = ['unverified', 'pending', 'verified', 'needs_info', 'rejected', 'no_record'];
const NEEDS_REVIEW = ['no_record', 'unverified', 'pending', 'needs_info'];
const IDENTITY_STATUSES = ['provisional', 'confirmed', 'none'];

type BusinessVerificationQueueRow = {
  account_id: string;
  name: string | null;
  owner_email: string | null;
  business_name: string | null;
  verification_status: string;
  order_count: number;
  group_status: string | null;
  provenance: string;
};

export const GET: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'admin')) return json(403, { error: 'Admin access required.' });

  const url = new URL(request.url);
  const rawStatus = url.searchParams.get('status') ?? 'needs_review';
  const wantsAllStatuses = rawStatus === 'all';
  const statusList = rawStatus
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((s) => (s === 'needs_review' ? NEEDS_REVIEW : [s]));
  const statusSet = new Set(statusList);
  if (!wantsAllStatuses && statusList.some((s) => !STATUSES.includes(s))) {
    return json(400, { error: 'Invalid status filter.' });
  }

  const orders = url.searchParams.get('orders') ?? 'all';
  if (!['all', 'with', 'without'].includes(orders)) return json(400, { error: 'Invalid orders filter.' });

  const identity = url.searchParams.get('identity') ?? 'all';
  if (!['all', ...IDENTITY_STATUSES].includes(identity)) return json(400, { error: 'Invalid identity filter.' });

  const provenance = url.searchParams.get('provenance') ?? 'all';
  if (!['all', 'test_created', 'legacy', 'uncertain'].includes(provenance)) {
    return json(400, { error: 'Invalid provenance filter.' });
  }

  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();

  const admin = createAdminClient();
  const { data: rows, error } = await admin.rpc('admin_business_verification_queue');
  if (error) return json(400, { error: error.message });

  const queue = (rows ?? []).filter((item: BusinessVerificationQueueRow) => {
    if (!wantsAllStatuses && !statusSet.has(item.verification_status)) return false;
    if (orders === 'with' && item.order_count === 0) return false;
    if (orders === 'without' && item.order_count > 0) return false;
    if (identity !== 'all') {
      const groupStatus = item.group_status ?? 'none';
      if (groupStatus !== identity) return false;
    }
    if (provenance !== 'all' && item.provenance !== provenance) return false;
    if (q) {
      const haystack = [item.name, item.owner_email, item.account_id, item.business_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const count = (predicate: (item: (typeof rows)[number]) => boolean) =>
    (rows ?? []).filter(predicate).length;

  const counts = {
    total: rows?.length ?? 0,
    no_record: count((i) => i.verification_status === 'no_record'),
    unverified: count((i) => i.verification_status === 'unverified'),
    pending: count((i) => i.verification_status === 'pending'),
    needs_info: count((i) => i.verification_status === 'needs_info'),
    rejected: count((i) => i.verification_status === 'rejected'),
    verified: count((i) => i.verification_status === 'verified'),
    with_orders: count((i) => i.order_count > 0),
    without_orders: count((i) => i.order_count === 0),
    test_created: count((i) => i.provenance === 'test_created'),
    legacy: count((i) => i.provenance === 'legacy'),
    uncertain: count((i) => i.provenance === 'uncertain'),
  };

  return json(200, { queue, meta: { total: rows?.length ?? 0, counts, filters: { status: statusList, orders, identity, provenance, q } } });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const supabase = createSupabaseServerClient(cookies, request.headers.get('cookie'));
  const ctx = await getSession(supabase);
  if (!ctx.user || !requireRole(ctx, 'admin')) return json(403, { error: 'Admin access required.' });

  const body = await request.json().catch(() => null);
  const accountId = typeof body?.account_id === 'string' ? body.account_id.trim() : '';
  const status = typeof body?.status === 'string' ? body.status.trim() : '';
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

  if (!accountId) return json(400, { error: 'account_id is required.' });
  if (!STATUSES.includes(status)) return json(400, { error: 'Invalid verification status.' });
  if (status !== 'verified' && !reason) {
    return json(400, { error: 'A reason is required for pending, needs_info or rejected.' });
  }

  const { data, error } = await supabase.rpc('admin_set_business_verification', {
    p_account_id: accountId,
    p_status: status,
    p_reason: reason || null,
  });

  if (error) {
    if (error.code === '28000') return json(401, { error: 'Sign in required.' });
    if (error.code === '42501') return json(403, { error: error.message });
    if (error.code === '22023') return json(400, { error: error.message });
    return json(400, { error: error.message });
  }
  return json(200, { ok: true, verification: data });
};