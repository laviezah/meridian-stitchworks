// End-to-end quote → order workflow (round 40).
// Covers the automated path the manager queue now surfaces:
//   submit -> DB trigger auto-assign + workflow event + notification
//   -> GET /api/manager/queue returns workflow.next + completed_steps
//   -> prepare/send quote -> customer accept -> OR order + conversion event + notification
//   -> idempotent replay (one order, one conversion event)
//   -> queue shows the completed workflow with no manager action required.
//
// Requires: production build, .env.local keys, isolated TEST Supabase project.
import './lib/env.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const { createClient } = await import('@supabase/supabase-js');
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
// Direct DB assertions use a postgres connection (owner) so workflow_events and
// notifications — which are intentionally not readable by end users — are
// verified at the persistence layer, not through the authenticated API surface.
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
await db.connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const TAG = 'WF-' + Date.now().toString(36);
const PW = 'TestPass123!';
const PORT = 4603; // distinct from the other e2e servers (4601/4602)
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkEmail = (n) => `wf-${n}-${Date.now()}@example.com`;
async function mkUser(n) {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const signInClient = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
async function login(email) {
  const r = await fetch(`${BASE}/api/auth/login/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  if (!r.ok) throw new Error('login failed ' + email + ' ' + r.status);
  const cookies = r.headers.getSetCookie?.() ?? [];
  return cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}
async function api(path, { method = 'GET', body, cookie } = {}) {
  const u = path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}
async function waitForServer(t = 30000) { const t0 = Date.now(); while (Date.now() - t0 < t) { try { const r = await fetch(`${BASE}/`); if (r.ok) return true; } catch {} await sleep(400); } return false; }
const countFor = async (table, col, val) => { const r = await admin.from(table).select('id').eq(col, val); if (r.error) console.log('COUNT ERROR', table, r.error.message); return r.data?.length ?? 0; };

const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'inherit' });
let serverUp = false;
let adminUser, cust, mgr, acc, reqId;
try {
  serverUp = await waitForServer();
  if (!serverUp) throw new Error('server did not start');
  console.log('\n=== End-to-end quote → order workflow ===');

  adminUser = await mkUser('admin');
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: await roleId('admin') });
  cust = await mkUser('cust');
  mgr = await mkUser('mgr');
  await admin.from('user_role_assignments').insert({ profile_id: mgr.id, role_id: await roleId('manager') });

  const custc = await signInClient(cust.email);
  acc = (await custc.rpc('create_customer_account', { p_name: TAG + ' Acct' })).data;
  if (!acc) throw new Error('account create failed');
  await admin.from('manager_client_assignments').insert({
    manager_profile_id: mgr.id, account_id: acc, assignment_type: 'primary',
    assigned_by: adminUser.id, status: 'active', ended_at: null,
  });

  const cm = await login(mgr.email);
  const cc = await login(cust.email);

  // ── 0. Establish a business-verified customer before quote acceptance.
  //    The gate (can_create_order) requires status=verified; new accounts
  //    start pending (0084). Verification is decided through the existing
  //    admin RPC (admin_set_business_verification) by the admin role. Fixture
  //    setup only - the app gate is not weakened.
  const adminClient = await signInClient(adminUser.email);
  const verifyRes = await adminClient.rpc('admin_set_business_verification', {
    p_account_id: acc,
    p_status: 'verified',
    p_reason: 'workflow e2e setup: verified customer',
  });
  ok('setup: admin verifies the customer business account', !!verifyRes.data, verifyRes.error?.message ?? '');
  ok('setup: verification status is now verified', (await admin.from('customer_business_verifications').select('status').eq('account_id', acc).single()).data?.status === 'verified',
    'status=' + (await admin.from('customer_business_verifications').select('status').eq('account_id', acc).single()).data?.status);

  // ── 1. Submit: 201 + sequential QT + auto-assignment + workflow event + notification ──
  const submit = await api('/api/quotes/request', {
    method: 'POST', cookie: cc,
    body: { category: 'digitizing', accountId: acc, items: [{ description: 'Workflow e2e logo', quantity: 2 }] },
  });
  ok('submit -> 201', submit.status === 201, 'status=' + submit.status + ' ' + JSON.stringify(submit.body));
  
  ok('submit returns sequential QT reference', /^QT-\d{4}$/.test(submit.body?.reference ?? ''), 'ref=' + submit.body?.reference);
  reqId = submit.body?.id;
  if (!reqId) throw new Error('no request id');

  const reqRow = (await admin.from('quote_requests').select('id, status, assigned_manager_profile_id, reference').eq('id', reqId).single()).data;
  ok('trigger auto-assigned the request to the manager', reqRow?.assigned_manager_profile_id === mgr.id, 'assigned=' + reqRow?.assigned_manager_profile_id);
  ok('request status is submitted', reqRow?.status === 'submitted', 'status=' + reqRow?.status);

  const evTypes = (await q('select event_type from workflow_events where entity_type=$1 and entity_id=$2', ['quote_request', reqId])).map((e) => e.event_type);
  ok('workflow event quote.request.created logged', evTypes.includes('quote.request.created'), 'events=' + evTypes.join(','));

  const assignNotif = (await q('select id from notifications where recipient_profile_id=$1 and event_key=$2 and dedupe_key=$3', [mgr.id, 'quote_request.new', `quote_request.new:${reqId}:${mgr.id}`]))[0];
  ok('assignee notification quote_request.new sent (idempotent key)', !!assignNotif);
  const adminNotif = (await q('select id from notifications where recipient_profile_id=$1 and event_key=$2 and dedupe_key=$3', [adminUser.id, 'quote_request.new', `quote_request.new:${reqId}:${adminUser.id}`]))[0];
  ok('owner/admin notified quote_request.new', !!adminNotif);

  // ── 2. Manager queue surfaces workflow next-step + completed steps ──
  const queue = await api('/api/manager/queue', { cookie: cm });
  const qRow = (queue.body?.requests ?? []).find((r) => r.id === reqId);
  ok('queue -> 200 and includes the request', queue.status === 200 && !!qRow, 'status=' + queue.status);
  ok('queue workflow.next.actor is manager', qRow?.workflow?.next?.actor === 'manager', 'next=' + JSON.stringify(qRow?.workflow?.next));
  ok('queue workflow.next.action is review/send quote', qRow?.workflow?.next?.action === 'review requirements and send a quote', 'action=' + qRow?.workflow?.next?.action);
  ok('queue completed_steps includes request submitted', (qRow?.workflow?.completed_steps ?? []).some((s) => s.step === 'quote.request.created'));
  ok('queue completed_steps includes manager assigned', (qRow?.workflow?.completed_steps ?? []).some((s) => s.step === 'quote.request.assigned'));

  // ── 3. Prepare + send quote (manager) ──
  const { error: draftErr } = await admin.rpc('save_quote_draft', {
    p_request_id: reqId, p_actor: adminUser.id,
    p_lines: [{ description: 'Digitize logo', quantity: 2, unit_price: 50, service_category: 'digitizing' }],
    p_header: { turnaround_text: '1 week' },
  });
  ok('manager prepares quote draft', !draftErr, draftErr?.message ?? '');
  const queueDraft = await api('/api/manager/queue', { cookie: cm });
  const qRowDraft = (queueDraft.body?.requests ?? []).find((r) => r.id === reqId);
  ok('queue next action is finalize/send when ready_to_quote',
    qRowDraft?.workflow?.next?.actor === 'manager' && qRowDraft?.workflow?.next?.action === 'finalize and send the quote to the client',
    'next=' + JSON.stringify(qRowDraft?.workflow?.next));
  const send = await api(`/api/manager/quote-requests/${reqId}/quote/send`, { method: 'POST', cookie: cm });
  ok('send -> 200 quote_sent', send.status === 200 && send.body?.status === 'quote_sent', 'status=' + send.status + ' ' + JSON.stringify(send.body));

  const afterSend = (await admin.from('quote_requests').select('status').eq('id', reqId).single()).data;
  ok('request status is quote_sent after send', afterSend?.status === 'quote_sent', 'status=' + afterSend?.status);
  const queue2 = await api('/api/manager/queue', { cookie: cm });
  const qRow2 = (queue2.body?.requests ?? []).find((r) => r.id === reqId);
  ok('queue next actor is customer after send', qRow2?.workflow?.next?.actor === 'customer', 'next=' + JSON.stringify(qRow2?.workflow?.next));
  ok('queue next action is client acceptance', qRow2?.workflow?.next?.action === 'accept the quote to convert to an order', 'action=' + qRow2?.workflow?.next?.action);

  // ── 4. Customer accepts: OR order + conversion event + manager notification ──
  const accept = await api(`/api/quote/${reqId}/respond`, { method: 'POST', cookie: cc, body: { action: 'accept' } });
  ok('customer accept -> 200', accept.status === 200, 'status=' + accept.status + ' ' + JSON.stringify(accept.body));
  ok('accept returns order_reference OR-xxxx', /^OR-\d{4}$/.test(accept.body?.order_reference ?? ''), 'ref=' + accept.body?.order_reference);
  ok('accept returns order_id', !!accept.body?.order_id);
  const orderRef = accept.body?.order_reference;

  const order = (await admin.from('orders').select('id, order_reference, quote_id, account_id, status').eq('order_reference', orderRef).single()).data;
  const quoteId = (await admin.from('quotes').select('id').eq('quote_request_id', reqId).single()).data?.id;
  ok('order exists with the returned OR reference', !!order && order.quote_id === quoteId, 'order=' + order?.id + ' quote=' + quoteId);
  ok('order belongs to the request account', !!order && order.account_id === acc, 'account=' + order?.account_id);
  ok('order status confirmed', order?.status === 'confirmed', 'status=' + order?.status);

  const reqFinal = (await admin.from('quote_requests').select('status').eq('id', reqId).single()).data;
  ok('request status converted_to_order', reqFinal?.status === 'converted_to_order', 'status=' + reqFinal?.status);

  const conv = await q('select id from workflow_events where entity_type=$1 and entity_id=$2 and event_type=$3', ['quote_request', reqId, 'quote.converted_to_order']);
  ok('quote.converted_to_order workflow event logged once', conv.length === 1, 'count=' + conv.length);

  const acceptNotif = (await q('select id from notifications where recipient_profile_id=$1 and event_key=$2 and dedupe_key=$3', [mgr.id, 'quote.accepted', `quote.accepted:${reqId}`]))[0];
  ok('manager notified quote.accepted with the OR reference', !!acceptNotif);

  // ── 5. Idempotent replay: same order, no duplicates ──
  const replay = await api(`/api/quote/${reqId}/respond`, { method: 'POST', cookie: cc, body: { action: 'accept' } });
  ok('replay accept -> 200 idempotent', replay.status === 200 && replay.body?.idempotent === true, 'status=' + replay.status + ' ' + JSON.stringify(replay.body));
  ok('replay returns the same order_reference', !!orderRef && replay.body?.order_reference === orderRef, 'got=' + replay.body?.order_reference);
  ok('replay created no second order', !!orderRef && (await countFor('orders', 'quote_id', quoteId)) === 1);
  ok('replay created no second conversion event', (await q('select id from workflow_events where entity_type=$1 and entity_id=$2 and event_type=$3', ['quote_request', reqId, 'quote.converted_to_order'])).length === 1);

  // ── 6. Queue reflects the completed workflow ──
  const queue3 = await api('/api/manager/queue', { cookie: cm });
  const qRow3 = (queue3.body?.requests ?? []).find((r) => r.id === reqId);
  ok('queue next actor is system after conversion', qRow3?.workflow?.next?.actor === 'system', 'next=' + JSON.stringify(qRow3?.workflow?.next));
  ok('queue next action is none after conversion', qRow3?.workflow?.next?.action === 'none', 'action=' + qRow3?.workflow?.next?.action);
  ok('queue completed_steps includes order created', (qRow3?.workflow?.completed_steps ?? []).some((s) => s.step === 'quote.converted_to_order'));
  ok('queue completed_steps has at least 3 steps', (qRow3?.workflow?.completed_steps ?? []).length >= 3, 'count=' + (qRow3?.workflow?.completed_steps ?? []).length);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exitCode = fail === 0 ? 0 : 1;
} catch (e) {
  console.error('ERROR:', e.message);
  process.exitCode = 1;
} finally {
  server.kill();
  try {
    if (reqId) {
      const quoteId2 = (await admin.from('quotes').select('id').eq('quote_request_id', reqId).data ?? [])[0]?.id;
      const orderIds = quoteId2 ? (await admin.from('orders').select('id').eq('quote_id', quoteId2).data ?? []).map((o) => o.id) : [];
      if (orderIds.length) await admin.from('order_items').delete().in('order_id', orderIds);
      if (orderIds.length) await admin.from('orders').delete().in('id', orderIds);
      const versionIds = quoteId2 ? (await admin.from('quote_versions').select('id').eq('quote_id', quoteId2).data ?? []).map((v) => v.id) : [];
      if (versionIds.length) await admin.from('quote_version_items').delete().in('quote_version_id', versionIds);
      if (quoteId2) await admin.from('quote_versions').delete().eq('quote_id', quoteId2);
      if (quoteId2) await admin.from('quotes').delete().eq('id', quoteId2);
      await q('delete from workflow_events where entity_type=$1 and entity_id=$2', ['quote_request', reqId]);
      await q('delete from notifications where dedupe_key like $1', ['quote_request.new:' + reqId + ':%']);
      await q('delete from notifications where dedupe_key like $1', ['quote.request.assigned:' + reqId]);
      await q('delete from notifications where dedupe_key=$1', ['quote.accepted:' + reqId]);
      await q('delete from activity_events where entity_type=$1 and entity_id=$2', ['quote_request', reqId]);
      await admin.from('quote_request_items').delete().eq('quote_request_id', reqId);
      await admin.from('quote_requests').delete().eq('id', reqId);
    }
    await admin.from('manager_client_assignments').delete().eq('account_id', acc);
    await admin.from('customer_account_memberships').delete().eq('account_id', acc);
    await admin.from('customer_accounts').delete().eq('id', acc);
    await admin.from('user_role_assignments').delete().in('profile_id', [adminUser.id, cust.id, mgr.id]);
    for (const u of [adminUser, cust, mgr]) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  } catch (e2) { console.warn('cleanup warn:', e2.message); }
  finally { await db.end().catch(() => {}); }
}