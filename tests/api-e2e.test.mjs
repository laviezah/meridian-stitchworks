// Authenticated API E2E: exercises the REAL Astro routes over HTTP with real
// signed-in sessions (cookie-based), for the notification API (GET read-only +
// PATCH /api/notifications/[id]) and the Manager review flow (Round 11 C/D).
//
// Starts the built server (node dist/server/entry.mjs), seeds isolated,
// uniquely-tagged test data via the service-role admin client, signs in through
// POST /api/auth/login, and asserts behavior. Cleans up its own data.
//
// Requires: a production build (npm run build) and .env.local with Supabase keys.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import './lib/env.mjs';

const ROOT = process.cwd();
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) {
  console.error('Missing Supabase env (SUPABASE_URL / keys). Provide via .env.local locally or CI secrets in CI.');
  process.exit(2);
}

const PORT = 4599;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'E2E-' + Date.now().toString(36);

const { createClient } = await import('@supabase/supabase-js');
const admin = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function waitForServer(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${BASE}/`); if (r.ok) return true; } catch {}
    await sleep(400);
  }
  return false;
}

// --- seed users ---
const mkEmail = (n) => `msw-e2e-${n}-${Date.now()}@example.com`;
async function mkUser(n) {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const users = {};
for (const n of ['cust1', 'cust2', 'mgr1', 'mgr2', 'admin', 'digitizer']) users[n] = await mkUser(n);

const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
const mgrRole = await roleId('manager'), adminRole = await roleId('admin'), prodRole = await roleId('production');
await admin.from('user_role_assignments').insert([
  { profile_id: users.mgr1.id, role_id: mgrRole },
  { profile_id: users.mgr2.id, role_id: mgrRole },
  { profile_id: users.admin.id, role_id: adminRole },
  { profile_id: users.digitizer.id, role_id: prodRole },
]);

// accounts (via RPC as each customer) 
const signInClient = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const cust1 = await signInClient(users.cust1.email);
const accA = (await cust1.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
const cust2 = await signInClient(users.cust2.email);
const accB = (await cust2.rpc('create_customer_account', { p_name: TAG + ' B' })).data;
if (!accA || !accB) throw new Error('account create failed');

// Fixture: the test exercises notifications/manager flows, not business
// verification. Verify both accounts with an authenticated admin session so the
// quote-accept path is not blocked by a pending verification in this fixture.
// (admin_set_business_verification requires an authenticated admin, not the
// service-role client.)
const adminSession = await signInClient(users.admin.email);
for (const acc of [accA, accB]) {
  const { error: verr } = await adminSession.rpc('admin_set_business_verification', { p_account_id: acc, p_status: 'verified', p_reason: 'E2E fixture verification' });
  if (verr) throw new Error('fixture verification: ' + verr.message);
}

// Confirm identity groups for testing automatic welcome trial
const { data: groupsA } = await admin.from('customer_identity_group_members').select('group_id').eq('account_id', accA);
const { data: groupsB } = await admin.from('customer_identity_group_members').select('group_id').eq('account_id', accB);
const groupIds = [...(groupsA ?? []), ...(groupsB ?? [])].map(g => g.group_id);
if (groupIds.length > 0) {
  await admin.from('customer_identity_groups').update({ status: 'confirmed' }).in('id', groupIds);
}

await admin.from('manager_client_assignments').insert([
  { manager_profile_id: users.mgr1.id, account_id: accA, assignment_type: 'primary', assigned_by: users.admin.id, status: 'active', ended_at: null },
  { manager_profile_id: users.mgr2.id, account_id: accB, assignment_type: 'primary', assigned_by: users.admin.id, status: 'active', ended_at: null },
]);

// submit a quote request for accA as cust1 (trigger assigns mgr1 + notifies)
const ref = 'MSW-E2E-' + Date.now().toString(36);
const { data: qr, error: qre } = await cust1.from('quote_requests').insert({
  account_id: accA, submitted_by_profile_id: users.cust1.id, category: 'patches',
  status: 'submitted', contact_preference: 'email', reference: ref,
}).select('id, reference, assigned_manager_profile_id').single();
if (qre) throw new Error('submit: ' + qre.message);
const { data: qrAdmin } = await admin.from('quote_requests').select('assigned_manager_profile_id').eq('id', qr.id).single();
const assignedMgr = qrAdmin?.assigned_manager_profile_id;

// an extra notification for cust2 (to test isolation) and one for mgr1
const { data: notifsIns, error: niErr } = await admin.from('notifications').insert([
  { recipient_profile_id: users.cust1.id, event_key: 'test.cust1', channel: 'in_app', status: 'queued', dedupe_key: 'test.cust1:' + users.cust1.id, payload: {} },
  { recipient_profile_id: users.cust2.id, event_key: 'test.other', channel: 'in_app', status: 'queued', dedupe_key: 'test.other:' + users.cust2.id, payload: {} },
  { recipient_profile_id: users.mgr1.id, event_key: 'test.mgr', channel: 'in_app', status: 'queued', dedupe_key: 'test.mgr:' + users.mgr1.id, payload: {} },
]).select('id,event_key');
if (niErr) throw new Error('notif insert: ' + niErr.message);
const cust1Nid = notifsIns.find((n) => n.event_key === 'test.cust1').id;
const { data: cust2Notifs } = await admin.from('notifications').select('id').eq('recipient_profile_id', users.cust2.id);
const cust2Nid = cust2Notifs[0].id;

// --- login helper (sets cookies via the real /api/auth/login route) ---
async function login(email) {
  const r = await fetch(`${BASE}/api/auth/login/`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'TestPass123!' }),
  });
  if (!r.ok) throw new Error('login failed ' + email + ': ' + r.status);
  const cookies = r.headers.getSetCookie?.() ?? [];
  const jar = cookies.map((c) => c.split(';')[0]).filter(Boolean);
  return jar.join('; ');
}

async function api(path, { method = 'GET', body, cookie } = {}) {
  const u = path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}

// --- start server ---
const server = spawn('node', ['dist/server/entry.mjs'], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
let serverUp = false;
try {
  serverUp = await waitForServer();
  if (!serverUp) throw new Error('preview server did not start');

  console.log('\n=== Notifications: GET read-only + ownership (Part 1) ===');
  const anon = await api('/api/notifications');
  ok('unauth GET /api/notifications -> 401', anon.status === 401, 'got ' + anon.status);
  const unauthPatch = await api(`/api/notifications/${cust1Nid}`, { method: 'PATCH', cookie: '' });
  ok('unauth PATCH /api/notifications/[id] -> 401', unauthPatch.status === 401, 'got ' + unauthPatch.status);

  const c1 = await login(users.cust1.email);
  const list = await api('/api/notifications', { cookie: c1 });
  ok('auth GET /api/notifications -> 200', list.status === 200, 'got ' + list.status);
  const ids = (list.body?.notifications ?? []).map((n) => n.id);
  ok('GET returns only own notifications (no cust2 id)', !ids.includes(cust2Nid));
  ok('GET includes cust1 notification', ids.includes(cust1Nid));
  // GET is read-only: read_at must still be null after GET
  const { data: afterGet } = await admin.from('notifications').select('read_at').eq('id', cust1Nid).single();
  ok('GET does not mark read (read_at still null)', afterGet?.read_at === null, 'read_at=' + afterGet?.read_at);

  console.log('\n=== Mark-read: PATCH /api/notifications/[id] ===');
  const markOwn = await api(`/api/notifications/${cust1Nid}`, { method: 'PATCH', cookie: c1 });
  ok('PATCH own notification -> 200', markOwn.status === 200, 'got ' + markOwn.status + ' ' + JSON.stringify(markOwn.body));
  const { data: afterMark } = await admin.from('notifications').select('read_at').eq('id', cust1Nid).single();
  ok('own notification read_at set', !!afterMark?.read_at);

  const markOther = await api(`/api/notifications/${cust2Nid}`, { method: 'PATCH', cookie: c1 });
  ok('PATCH another user\'s notification -> 404 (denied)', markOther.status === 404, 'got ' + markOther.status);
  const { data: otherUntouched } = await admin.from('notifications').select('read_at').eq('id', cust2Nid).single();
  ok('other user\'s notification NOT modified', otherUntouched?.read_at === null);

  const rep1 = await api(`/api/notifications/${cust1Nid}`, { method: 'PATCH', cookie: c1 });
  const rep2 = await api(`/api/notifications/${cust1Nid}`, { method: 'PATCH', cookie: c1 });
  ok('repeated mark-read -> 200 both times (idempotent)', rep1.status === 200 && rep2.status === 200, `${rep1.status}/${rep2.status}`);

  const bad = await api('/api/notifications/00000000-0000-0000-0000-000000000000', { method: 'PATCH', cookie: c1 });
  ok('PATCH invalid id -> 404', bad.status === 404, 'got ' + bad.status);

  console.log('\n=== Manager review flow (Round 11 C/D, authenticated) ===');
  const m1 = await login(users.mgr1.email);
  const m2 = await login(users.mgr2.email);
  const cu = await login(users.cust1.email);

  const queue = await api('/api/manager/queue', { cookie: m1 });
  ok('manager1 GET /api/manager/queue -> 200', queue.status === 200, 'got ' + queue.status);
  ok('manager1 queue includes assigned request', (queue.body?.requests ?? []).some((r) => r.id === qr.id));

  // valid transition submitted -> under_review
  const valid = await api(`/api/manager/quote-requests/${qr.id}/review`, { method: 'PATCH', cookie: m1, body: { status: 'under_review', note: 'e2e' } });
  ok('manager1 valid transition -> 200', valid.status === 200, 'got ' + valid.status + ' ' + JSON.stringify(valid.body));
  const { data: afterRev } = await admin.from('quote_requests').select('status').eq('id', qr.id).single();
  ok('status persisted as under_review', afterRev?.status === 'under_review', 'got ' + afterRev?.status);
  // customer notified on status change
  const { data: custNotif } = await admin.from('notifications')
    .select('id').eq('recipient_profile_id', users.cust1.id)
    .eq('event_key', 'quote_request.status_changed').eq('dedupe_key', `quote_request.status:${qr.id}:under_review`).maybeSingle();
  ok('customer notified on status change', !!custNotif);
  // audit record
  const { data: audit } = await admin.from('activity_events')
    .select('id').eq('action', 'quote_request.reviewed').eq('entity_id', qr.id).maybeSingle();
  ok('review audited in activity_events', !!audit);

  // invalid transition from under_review -> submitted (not allowed)
  const invalid = await api(`/api/manager/quote-requests/${qr.id}/review`, { method: 'PATCH', cookie: m1, body: { status: 'submitted' } });
  ok('manager1 invalid transition -> 400', invalid.status === 400, 'got ' + invalid.status);

  // other manager (mgr2, not assigned to accA) -> denied
  const otherMgr = await api(`/api/manager/quote-requests/${qr.id}/review`, { method: 'PATCH', cookie: m2, body: { status: 'closed' } });
  ok('manager2 (not assigned) -> denied (403/404)', otherMgr.status === 403 || otherMgr.status === 404, 'got ' + otherMgr.status);
  const { data: still } = await admin.from('quote_requests').select('status').eq('id', qr.id).single();
  ok('status unchanged after other-manager attempt', still?.status === 'under_review');

  // customer cannot review -> denied
  const custReview = await api(`/api/manager/quote-requests/${qr.id}/review`, { method: 'PATCH', cookie: cu, body: { status: 'closed' } });
  ok('customer review -> denied (403/404)', custReview.status === 403 || custReview.status === 404, 'got ' + custReview.status);

  console.log('\n=== Manager quote workflow (Part 3) ===');
  const mkReq = async () => {
    const r = await cust1.from('quote_requests').insert({
      account_id: accA, submitted_by_profile_id: users.cust1.id, category: 'patches',
      status: 'submitted', contact_preference: 'email', reference: 'MSW-E2E-Q' + Math.random().toString(36).slice(2),
    }).select('id').single();
    return r.data.id;
  };
  // prepare draft
  const prep = await api(`/api/manager/quote-requests/${qr.id}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Patch digitizing', quantity: 10, unit_price: 2.5, service_category: 'patches' }], turnaround_text: '1 week' } });
  ok('manager prepare draft -> 201', prep.status === 201, 'got ' + prep.status + ' ' + JSON.stringify(prep.body));
  ok('draft total = 25', prep.body?.total === 25, 'got ' + prep.body?.total);
  ok('request -> ready_to_quote', (await admin.from('quote_requests').select('status').eq('id', qr.id).single()).data?.status === 'ready_to_quote');
  // send
  const send = await api(`/api/manager/quote-requests/${qr.id}/quote/send`, { method: 'POST', cookie: m1 });
  ok('manager send -> 200', send.status === 200, 'got ' + send.status);
  ok('request -> quote_sent', (await admin.from('quote_requests').select('status').eq('id', qr.id).single()).data?.status === 'quote_sent');
  const { data: qrow } = await admin.from('quotes').select('id, current_version_id').eq('quote_request_id', qr.id).single();
  const { data: verst } = await admin.from('quote_versions').select('status').eq('id', qrow.current_version_id).single();
  ok('version status sent', verst?.status === 'sent', 'got ' + verst?.status);
  ok('customer notified on send', !!(await admin.from('notifications').select('id').eq('recipient_profile_id', users.cust1.id).eq('event_key', 'quote_request.status_changed').eq('dedupe_key', `quote_request.status:${qr.id}:quote_sent`).maybeSingle()).data);
  // customer views own quote
  const view = await api(`/api/quote/${qr.id}`, { cookie: cu });
  ok('customer views own quote -> 200 total 25', view.status === 200 && view.body?.quote?.quote_versions?.[0]?.total === 25, 'got ' + view.status + ' ' + JSON.stringify(view.body?.quote?.quote_versions?.[0]?.total));
  // customer accepts -> order created
  const acc = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: cu, body: { action: 'accept' } });
  ok('customer accept -> converted_to_order', acc.status === 200 && acc.body?.status === 'converted_to_order', 'got ' + acc.status + ' ' + JSON.stringify(acc.body));
  ok('order created from accepted items', !!(await admin.from('orders').select('id').eq('quote_id', qrow.id).maybeSingle()).data);
  ok('audit quote.accepted', !!(await admin.from('activity_events').select('id').eq('action', 'quote.accepted').eq('entity_id', qr.id).maybeSingle()).data);
  // decline on qr2
  const qr2 = await mkReq();
  await api(`/api/manager/quote-requests/${qr2}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'X', quantity: 1, unit_price: 10, service_category: 'patches' }] } });
  await api(`/api/manager/quote-requests/${qr2}/quote/send`, { method: 'POST', cookie: m1 });
  const dec = await api(`/api/quote/${qr2}/respond`, { method: 'POST', cookie: cu, body: { action: 'decline' } });
  ok('customer decline -> declined', dec.status === 200 && dec.body?.status === 'declined', 'got ' + dec.status);
  // revision on qr3
  const qr3 = await mkReq();
  await api(`/api/manager/quote-requests/${qr3}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Y', quantity: 2, unit_price: 5, service_category: 'patches' }] } });
  await api(`/api/manager/quote-requests/${qr3}/quote/send`, { method: 'POST', cookie: m1 });
  const rev = await api(`/api/quote/${qr3}/respond`, { method: 'POST', cookie: cu, body: { action: 'revision' } });
  ok('customer revision -> under_review', rev.status === 200 && rev.body?.status === 'under_review', 'got ' + rev.status + ' ' + JSON.stringify(rev.body));
  const { data: q3 } = await admin.from('quotes').select('id, current_version_id').eq('quote_request_id', qr3).single();
  const { data: cur } = await admin.from('quote_versions').select('version_number, status').eq('id', q3.current_version_id).single();
  ok('revision created new draft v2', cur?.version_number === 2 && cur?.status === 'draft', 'got v' + cur?.version_number + '/' + cur?.status);
  ok('manager notified on revision', !!(await admin.from('notifications').select('id').eq('recipient_profile_id', users.mgr1.id).eq('event_key', 'quote.revision_requested').maybeSingle()).data);
  // permission: customer cannot respond to a non-owned request (qr belongs to cust1; use cust2 token)
  const cu2 = await login(users.cust2.email);
  const badResp = await api(`/api/quote/${qr2}/respond`, { method: 'POST', cookie: cu2, body: { action: 'accept' } });
  ok('non-owner customer cannot respond -> denied', badResp.status === 403 || badResp.status === 404, 'got ' + badResp.status);

  console.log('\n=== Manager quote v2: edit draft, shipping, free trial, idempotent accept ===');
  const mkReqCat = async (category) => {
    const r = await cust1.from('quote_requests').insert({
      account_id: accA, submitted_by_profile_id: users.cust1.id, category,
      status: 'submitted', contact_preference: 'email', reference: 'MSW-E2E-V2' + Math.random().toString(36).slice(2),
    }).select('id').single();
    return r.data.id;
  };

  // A. Edit an existing draft: replaces lines, recomputes totals, keeps v1 draft.
  const qrE1 = await mkReqCat('patches');
  const p1 = await api(`/api/manager/quote-requests/${qrE1}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'One', quantity: 1, unit_price: 10, service_category: 'patches' }] } });
  ok('edit setup: prepare v1 -> 201 total 10', p1.status === 201 && p1.body?.total === 10, 'got ' + p1.status + ' ' + JSON.stringify(p1.body));
  const p1b = await api(`/api/manager/quote-requests/${qrE1}/quote`, { method: 'POST', cookie: m1, body: { lines: [
    { description: 'One', quantity: 2, unit_price: 5, service_category: 'patches' },
    { description: 'Two', quantity: 1, unit_price: 7, service_category: 'patches' },
  ] } });
  ok('edit draft -> 200 (not a new version)', p1b.status === 200 && p1b.body?.is_new === false, 'got ' + p1b.status + ' ' + JSON.stringify(p1b.body));
  ok('edit draft total = 17', p1b.body?.total === 17, 'got ' + p1b.body?.total);
  const { data: v1 } = await admin.from('quote_versions').select('id, version_number, status').eq('id', p1.body.version_id).single();
  ok('edit keeps same version v1 draft', v1?.version_number === 1 && v1?.status === 'draft', 'got v' + v1?.version_number + '/' + v1?.status);
  ok('edit replaced lines (2 items)', (await admin.from('quote_version_items').select('id').eq('quote_version_id', p1.body.version_id)).data?.length === 2);

  // B. Shipping: On us zeroes the charge; chargeable adds it.
  const qrE2 = await mkReqCat('patches');
  const s1 = await api(`/api/manager/quote-requests/${qrE2}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Item', quantity: 1, unit_price: 20, service_category: 'patches' }], shipping_mode: 'on_us', shipping: 100 } });
  ok('on_us shipping -> total 20, shipping 0', s1.status === 201 && s1.body?.total === 20 && s1.body?.shipping === 0, 'got ' + s1.status + ' ' + JSON.stringify(s1.body));
  const qrE3 = await mkReqCat('patches');
  const s2 = await api(`/api/manager/quote-requests/${qrE3}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Item', quantity: 1, unit_price: 20, service_category: 'patches' }], shipping_mode: 'chargeable', shipping: 100 } });
  ok('chargeable shipping -> total 120', s2.status === 201 && s2.body?.total === 120, 'got ' + s2.status + ' ' + JSON.stringify(s2.body));

  // C. Free trial: digitizing OK (automatic grant); vector/patches rejected; after
  // the automatic is used, a new free trial needs a discretionary reason.
  const qrE4 = await mkReqCat('digitizing');
  const ft1 = await api(`/api/manager/quote-requests/${qrE4}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Free digitizing', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' }] } });
  const autoGrant = await admin.from('trial_grants').select('id').eq('grant_type', 'automatic_welcome').eq('account_id', accA).maybeSingle();
  ok('free trial digitizing -> 201 total 0 + automatic grant', ft1.status === 201 && ft1.body?.total === 0 && !!autoGrant.data, 'got ' + ft1.status + ' ' + JSON.stringify(ft1.body));
  const qrE5 = await mkReqCat('vector_art');
  const ft2 = await api(`/api/manager/quote-requests/${qrE5}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Free vector', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'vector_art' }] } });
  ok('free trial vector_art -> 400 rejected', ft2.status === 400, 'got ' + ft2.status + ' ' + JSON.stringify(ft2.body));
  const qrE6 = await mkReqCat('patches');
  const ft3 = await api(`/api/manager/quote-requests/${qrE6}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Free patch', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'patches' }] } });
  ok('free trial patches -> 400 rejected', ft3.status === 400, 'got ' + ft3.status + ' ' + JSON.stringify(ft3.body));
  const qrE7 = await mkReqCat('digitizing');
  const ft4 = await api(`/api/manager/quote-requests/${qrE7}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Free digitizing 2', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' }] } });
  ok('free trial after automatic used, no reason -> 400', ft4.status === 400, 'got ' + ft4.status + ' ' + JSON.stringify(ft4.body));
  const qrE8 = await mkReqCat('digitizing');
  const ft5 = await api(`/api/manager/quote-requests/${qrE8}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Discretionary free', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' }], discretionary_reason: 'Customer asked; discussed' } });
  ok('free trial with discretionary reason -> 400 rejected (no discretionary path)', ft5.status === 400, 'got ' + ft5.status + ' ' + JSON.stringify(ft5.body));

  // E. Bypass: a PROVISIONAL (unconfirmed identity) account must NOT receive any
  //    free trial — no automatic welcome (requires confirmed identity) and no
  //    discretionary grant (removed in Part 4). This proves the confirmed-only gate.
  const cust3 = await mkUser('cust3');
  users.cust3 = cust3;
  const cust3c = await signInClient(cust3.email);
  const accC = (await cust3c.rpc('create_customer_account', { p_name: TAG + ' C' })).data;
  await admin.from('manager_client_assignments').insert({
    manager_profile_id: users.mgr1.id, account_id: accC, assignment_type: 'primary',
    assigned_by: users.admin.id, status: 'active', ended_at: null,
  });
  const mkReqC = async () => (await cust3c.from('quote_requests').insert({
    account_id: accC, submitted_by_profile_id: cust3.id, category: 'digitizing',
    status: 'submitted', contact_preference: 'email', reference: 'MSW-E2E-BYP' + Math.random().toString(36).slice(2),
  }).select('id').single()).data.id;
  const qrB1 = await mkReqC();
  const bt = await api(`/api/manager/quote-requests/${qrB1}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Free digitizing provisional', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' }] } });
  const autoGrantC = await admin.from('trial_grants').select('id').eq('grant_type', 'automatic_welcome').eq('account_id', accC).maybeSingle();
  ok('provisional account free trial -> 400 (no automatic grant without confirmed identity)', bt.status === 400, 'got ' + bt.status + ' ' + JSON.stringify(bt.body));
  ok('provisional account got no automatic welcome grant', !autoGrantC.data, 'got ' + JSON.stringify(autoGrantC.data));
  const qrB2 = await mkReqC();
  const dt = await api(`/api/manager/quote-requests/${qrB2}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Discretionary provisional', quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: 'digitizing' }], discretionary_reason: 'Manual review approved' } });
  ok('provisional account free trial WITH discretionary reason -> 400 rejected (no discretionary)', dt.status === 400, 'got ' + dt.status + ' ' + JSON.stringify(dt.body));

  // D. Idempotent accept: a repeat/race accept returns the same order, one order total.
  const qrE9 = await mkReqCat('patches');
  await api(`/api/manager/quote-requests/${qrE9}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Accept me', quantity: 3, unit_price: 4, service_category: 'patches' }] } });
  await api(`/api/manager/quote-requests/${qrE9}/quote/send`, { method: 'POST', cookie: m1 });
  const a1 = await api(`/api/quote/${qrE9}/respond`, { method: 'POST', cookie: cu, body: { action: 'accept' } });
  const a2 = await api(`/api/quote/${qrE9}/respond`, { method: 'POST', cookie: cu, body: { action: 'accept' } });
  const { data: q9 } = await admin.from('quotes').select('id').eq('quote_request_id', qrE9).single();
  const { data: ordCount } = await admin.from('orders').select('id').eq('quote_id', q9.id);
  ok('first accept -> converted_to_order', a1.status === 200 && a1.body?.status === 'converted_to_order', 'got ' + a1.status + ' ' + JSON.stringify(a1.body));
  ok('second accept -> 200 idempotent, same order', a2.status === 200 && a2.body?.idempotent === true && a2.body?.order_id === a1.body?.order_id, 'got ' + a2.status + ' ' + JSON.stringify(a2.body));
  ok('exactly one order for the quote', (ordCount ?? []).length === 1, 'got ' + (ordCount ?? []).length);

  // E. Admin client-assignment + unassigned queue (Round 20).
  {
    const cust4 = await mkUser('cust4');
    users.cust4 = cust4;
    const c4 = await signInClient(cust4.email);
    const accX = (await c4.rpc('create_customer_account', { p_name: TAG + ' X' })).data;
    ok('setup: unassigned accX created', !!accX);
    const adm = await login(users.admin.email);
    ok('non-admin (cust1) cannot GET unassigned queue -> 403', (await api('/api/admin/unassigned-clients/', { cookie: c1 })).status === 403);
    ok('non-admin (cust1) cannot GET assignments -> 403', (await api(`/api/admin/clients/${accX}/assignment/`, { cookie: c1 })).status === 403);
    const q0 = await api('/api/admin/unassigned-clients/', { cookie: adm });
    ok('admin GET unassigned queue -> 200', q0.status === 200);
    ok('queue includes unassigned accX', (q0.body?.queue ?? []).some((a) => a.account_id === accX));
    ok('queue excludes assigned accA', !(q0.body?.queue ?? []).some((a) => a.account_id === accA));
    const cl = await api('/api/admin/clients/', { cookie: adm });
    ok('admin GET clients -> 200', cl.status === 200);
    ok('clients list shows accX unassigned', (cl.body?.clients ?? []).some((c) => c.account_id === accX && c.is_unassigned === true));
    const assign = await api(`/api/admin/clients/${accX}/assignment/`, { method: 'POST', cookie: adm, body: { managerProfileId: users.mgr1.id, assignmentType: 'primary' } });
    ok('admin POST assign mgr1 to accX -> 201', assign.status === 201, 'got ' + assign.status + ' ' + JSON.stringify(assign.body));
    const assignId = assign.body?.assignmentId;
    ok('assign wrote an audit event', assignId ? !!(await admin.from('activity_events').select('id').eq('action', 'manager_client_assignment.create').eq('entity_id', assignId).maybeSingle()).data : false);
    ok('duplicate primary assign -> 409', (await api(`/api/admin/clients/${accX}/assignment/`, { method: 'POST', cookie: adm, body: { managerProfileId: users.mgr2.id, assignmentType: 'primary' } })).status === 409);
    ok('non-admin cannot assign -> 403', (await api(`/api/admin/clients/${accX}/assignment/`, { method: 'POST', cookie: c1, body: { managerProfileId: users.mgr1.id, assignmentType: 'primary' } })).status === 403);
    const q1 = await api('/api/admin/unassigned-clients/', { cookie: adm });
    ok('queue excludes accX after assign', !(q1.body?.queue ?? []).some((a) => a.account_id === accX));
    const end = await api(`/api/admin/clients/${accX}/assignment/`, { method: 'PATCH', cookie: adm, body: { assignmentId: assignId, action: 'end' } });
    ok('admin PATCH end assignment -> 200', end.status === 200, 'got ' + end.status + ' ' + JSON.stringify(end.body));
    ok('end wrote an audit event', !!(await admin.from('activity_events').select('id').eq('action', 'manager_client_assignment.end').eq('entity_id', assignId).maybeSingle()).data);
    const q2 = await api('/api/admin/unassigned-clients/', { cookie: adm });
    ok('queue includes accX after end', (q2.body?.queue ?? []).some((a) => a.account_id === accX));
  }
} catch (e) {
  console.error('E2E error:', e.message);
  fail++;
} finally {
  server.kill('SIGTERM');
  // cleanup: remove tagged test rows, then the users
  try {
    const testUserIds = Object.values(users).map((u) => u.id);
    const taggedAccts = (await admin.from('customer_accounts').select('id').like('name', TAG + '%')).data ?? [];
    await admin.from('quote_requests').delete().eq('reference', ref);
    await admin.from('trial_grants').delete().in('account_id', taggedAccts.map((a) => a.id));
    await admin.from('customer_accounts').delete().like('name', TAG + '%');
    await admin.from('notifications').delete().in('recipient_profile_id', testUserIds);
    await admin.from('manager_client_assignments').delete().in('manager_profile_id', [users.mgr1.id, users.mgr2.id]);
    await admin.from('user_role_assignments').delete().in('profile_id', testUserIds);
    await admin.from('profiles').delete().in('id', testUserIds);
  } catch (e) { console.warn('cleanup rows warn:', e.message); }
  try {
    for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id);
  } catch (e) { console.warn('cleanup users warn:', e.message); }
}

console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
