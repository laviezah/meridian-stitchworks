// Order/Quote both-level denial coverage (PRP 002, task 3) — HTTP route denials (Level 1).
// Covers the cross-tenant/role denials NOT yet asserted at the HTTP layer:
//   - POST /api/quotes/request (submit): non-member accountId -> 403, no quote_request/items created
//   - GET /api/quote/[id] (view): non-owner -> 404, no data
//   - GET /api/manager/queue: non-manager -> 403; manager sees ONLY assigned accounts (no cross-tenant leak)
//   - POST /api/manager/quote-requests/[id]/quote/send: non-assigned manager -> 403, no send
// All four routes have correct ownership/role logic in source (verified); this locks the
// HTTP-layer denials so they cannot regress. The DB/RLS side is covered by rls-denial-suite.
//
// Requires: production build, .env.local keys, isolated TEST Supabase project.
import './lib/env.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const { createClient } = await import('@supabase/supabase-js');
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'OQBL-' + Date.now().toString(36);
const PW = 'TestPass123!';
const PORT = 4602; // distinct from quote-accept (4601) to avoid collision if run together
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkEmail = (n) => `oqbl-${n}-${Date.now()}@example.com`;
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

const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;

async function makeDraftQuote(accId, submitterId, adminId) {
  const ref = TAG + '-' + Math.random().toString(36).slice(2);
  const { data: qrRow, error: qre } = await admin.from('quote_requests').insert({
    account_id: accId, submitted_by_profile_id: submitterId, category: 'digitizing',
    status: 'submitted', contact_preference: 'email', reference: ref,
  }).select('id').single();
  if (qre) throw new Error('submit: ' + qre.message);
  const qr = qrRow.id;
  const { error: pe } = await admin.rpc('save_quote_draft', {
    p_request_id: qr, p_actor: adminId,
    p_lines: [{ description: 'Digitize logo', quantity: 2, unit_price: 50, service_category: 'digitizing' }],
    p_header: { turnaround_text: '1 week' },
  });
  if (pe) throw new Error('prepare: ' + pe.message);
  const { data: q } = await admin.from('quotes').select('id').eq('quote_request_id', qr).single();
  return { qr, quoteId: q.id };
}
const countFor = async (table, col, val) => (await admin.from(table).select('id').eq(col, val).data)?.length ?? 0;

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
let serverUp = false;
try {
  serverUp = await waitForServer();
  if (!serverUp) throw new Error('server did not start');
  console.log('\n=== Order/Quote both-level denial coverage (HTTP, Level 1) ===');

  const adminUser = await mkUser('admin');
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: await roleId('admin') });
  const cust1 = await mkUser('cust1'); // owns accA
  const cust2 = await mkUser('cust2'); // owns accB
  const mgr1 = await mkUser('mgr1');   // assigned to accA only
  const mgr2 = await mkUser('mgr2');   // assigned to accB only (NOT accA)

  const cust1c = await signInClient(cust1.email);
  const cust2c = await signInClient(cust2.email);
  const accA = (await cust1c.rpc('create_customer_account', { p_name: TAG + ' AcctA' })).data;
  const accB = (await cust2c.rpc('create_customer_account', { p_name: TAG + ' AcctB' })).data;
  if (!accA || !accB) throw new Error('account create failed');

  await admin.from('manager_client_assignments').insert([
    { manager_profile_id: mgr1.id, account_id: accA, assignment_type: 'primary', assigned_by: adminUser.id, status: 'active', ended_at: null },
    { manager_profile_id: mgr2.id, account_id: accB, assignment_type: 'primary', assigned_by: adminUser.id, status: 'active', ended_at: null },
  ]);
  await admin.from('user_role_assignments').insert([
    { profile_id: mgr1.id, role_id: await roleId('manager') },
    { profile_id: mgr2.id, role_id: await roleId('manager') },
  ]);

  const qA = await makeDraftQuote(accA, cust1.id, adminUser.id); // draft, ready to send
  const qB = await makeDraftQuote(accB, cust2.id, adminUser.id); // draft, for queue isolation

  const c1 = await login(cust1.email);
  const c2 = await login(cust2.email);
  const cm1 = await login(mgr1.email);
  const cm2 = await login(mgr2.email);

  // ── 1. Submit (Level 1): cross-tenant accountId -> 403, no row; own account -> 201 ──
  const accBBefore = await countFor('quote_requests', 'account_id', accB);
  const submitCross = await api('/api/quotes/request', { method: 'POST', cookie: c1, body: { category: 'digitizing', accountId: accB, items: [{ description: 'cross tenant', quantity: 1 }] } });
  ok('submit: non-member accountId -> 403', submitCross.status === 403, 'status=' + submitCross.status + ' ' + JSON.stringify(submitCross.body));
  ok('submit: cross-tenant created no quote_request in accB', (await countFor('quote_requests', 'account_id', accB)) === accBBefore,
    'before=' + accBBefore + ' after=' + (await countFor('quote_requests', 'account_id', accB)));
  const submitOwn = await api('/api/quotes/request', { method: 'POST', cookie: c1, body: { category: 'digitizing', accountId: accA, items: [{ description: 'own', quantity: 1 }] } });
  ok('submit: own account -> 201', submitOwn.status === 201, 'status=' + submitOwn.status);

  // ── 2. Quote view (Level 1): non-owner -> 404 (no data); owner -> 200 ──
  const viewCross = await api(`/api/quote/${qA.qr}`, { cookie: c2 });
  ok('view: non-owner GET /api/quote/[id] -> 404 (no data)', viewCross.status === 404, 'status=' + viewCross.status);
  const viewOwn = await api(`/api/quote/${qA.qr}`, { cookie: c1 });
  ok('view: owner GET own quote -> 200', viewOwn.status === 200 && !!viewOwn.body?.quote, 'status=' + viewOwn.status);

  // ── 3. Manager queue (Level 1): non-manager -> 403; manager sees ONLY assigned (no cross-tenant leak) ──
  const queueCust = await api('/api/manager/queue', { cookie: c1 });
  ok('queue: non-manager GET -> 403', queueCust.status === 403, 'status=' + queueCust.status);
  const queueM1 = await api('/api/manager/queue', { cookie: cm1 });
  const ids1 = (queueM1.body?.requests ?? []).map((r) => r.id);
  ok('queue: manager1 (assigned accA) -> 200', queueM1.status === 200, 'status=' + queueM1.status);
  ok('queue: manager1 sees accA request, NOT accB request (cross-tenant isolation)', ids1.includes(qA.qr) && !ids1.includes(qB.qr),
    'hasA=' + ids1.includes(qA.qr) + ' hasB=' + ids1.includes(qB.qr));

  // ── 4. Send (Level 1): non-assigned manager -> 403, no send; assigned manager -> 200 ──
  const sendBefore = (await admin.from('quote_requests').select('status').eq('id', qA.qr).single()).data?.status;
  const sendCross = await api(`/api/manager/quote-requests/${qA.qr}/quote/send`, { method: 'POST', cookie: cm2 });
  ok('send: non-assigned manager (mgr2) -> 403', sendCross.status === 403, 'status=' + sendCross.status + ' ' + JSON.stringify(sendCross.body));
  const sendAfter = (await admin.from('quote_requests').select('status').eq('id', qA.qr).single()).data?.status;
  ok('send: non-assigned attempt did not change qr status', sendAfter === sendBefore, 'before=' + sendBefore + ' after=' + sendAfter);
  const sendOk = await api(`/api/manager/quote-requests/${qA.qr}/quote/send`, { method: 'POST', cookie: cm1 });
  ok('send: assigned manager (mgr1) -> 200 quote_sent', sendOk.status === 200 && sendOk.body?.status === 'quote_sent', 'status=' + sendOk.status + ' ' + JSON.stringify(sendOk.body));

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error('ERROR:', e.message);
  process.exit(1);
} finally {
  server.kill();
  try {
    // cleanup (FK order)
    await admin.from('quote_request_items').delete().in('quote_request_id', [qA.qr, qB.qr]);
    await admin.from('quote_version_items').delete().in('quote_version_id', (await admin.from('quote_versions').select('id').in('quote_id', [qA.quoteId, qB.quoteId]).data ?? []).map((v) => v.id));
    await admin.from('quote_versions').delete().in('quote_id', [qA.quoteId, qB.quoteId]);
    await admin.from('quotes').delete().in('quote_request_id', [qA.qr, qB.qr]);
    await admin.from('quote_requests').delete().in('id', [qA.qr, qB.qr]);
    await admin.from('manager_client_assignments').delete().in('account_id', [accA, accB]);
    await admin.from('customer_account_memberships').delete().in('account_id', [accA, accB]);
    await admin.from('customer_accounts').delete().in('id', [accA, accB]);
    await admin.from('user_role_assignments').delete().in('profile_id', [adminUser.id, cust1.id, cust2.id, mgr1.id, mgr2.id]);
    for (const u of [adminUser, cust1, cust2, mgr1, mgr2]) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  } catch (e2) { console.warn('cleanup warn:', e2.message); }
}