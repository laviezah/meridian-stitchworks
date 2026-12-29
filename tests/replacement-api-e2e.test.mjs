// Replacement Ordering — HTTP interface E2E: the customer portal request API
// and the manager review API, plus page rendering. Seeds a prior quote-first
// order, then exercises /api/replacements/request and
// /api/manager/replacements over HTTP with real sessions.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import './lib/env.mjs';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const PORT = 4603;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'E2E-REAPI-' + Date.now().toString(36);
const PASSWORD = 'TestPass123!';

const { createClient } = await import('@supabase/supabase-js');
const admin = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

async function waitForServer(t = 30000) { const t0 = Date.now(); while (Date.now() - t0 < t) { try { if ((await fetch(`${BASE}/`)).ok) return true; } catch {} await sleep(400); } return false; }
const mkEmail = (n) => `msw-reapi-${n}-${Date.now()}@example.com`;
async function mkUser(n) { const e = mkEmail(n); const { data, error } = await admin.auth.admin.createUser({ email: e, password: PASSWORD, email_confirm: true }); if (error) throw new Error('createUser ' + n + ': ' + error.message); return { email: e, id: data.user.id }; }
const signInClient = async (e) => { const c = createClient(URL, ANON, { auth: { persistSession: false } }); const { error } = await c.auth.signInWithPassword({ email: e, password: PASSWORD }); if (error) throw new Error('signin ' + e); return c; };
async function login(email) { const r = await fetch(`${BASE}/api/auth/login/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) }); if (!r.ok) throw new Error('login ' + email + ' ' + r.status); return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter(Boolean).join('; '); }
async function api(path, { method = 'GET', body, cookie } = {}) { const u = path.endsWith('/') ? path : path + '/'; const res = await fetch(`${BASE}${u}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await res.json(); } catch {} return { status: res.status, body: j }; }

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
const users = {};
try {
  if (!(await waitForServer())) throw new Error('server did not start');
  users.cust1 = await mkUser('cust1'); users.mgr1 = await mkUser('mgr1'); users.mgr2 = await mkUser('mgr2'); users.admin = await mkUser('admin');
  const roleId = async (k) => (await admin.from('system_roles').select('id').eq('key', k).single()).data.id;
  const mgrRole = await roleId('manager'), adminRole = await roleId('admin');
  await admin.from('user_role_assignments').insert([{ profile_id: users.mgr1.id, role_id: mgrRole }, { profile_id: users.mgr2.id, role_id: mgrRole }, { profile_id: users.admin.id, role_id: adminRole }]);
  const cust1 = await signInClient(users.cust1.email);
  const mgr1c = await signInClient(users.mgr1.email);
  const adminSession = await signInClient(users.admin.email);
  const accA = (await cust1.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
  await adminSession.rpc('admin_set_business_verification', { p_account_id: accA, p_status: 'verified', p_reason: 'api fixture' });
  await adminSession.rpc('set_customer_price_arrangement', { p_account_id: accA, p_service_category: 'patches', p_unit_price: 2.5, p_is_active: true, p_reason: 'api fixture' });
  await admin.from('manager_client_assignments').insert({ manager_profile_id: users.mgr1.id, account_id: accA, assignment_type: 'primary', assigned_by: users.admin.id, status: 'active', ended_at: null });
  // prior quote-first parent order
  const { data: qr } = await cust1.from('quote_requests').insert({ account_id: accA, submitted_by_profile_id: users.cust1.id, category: 'patches', status: 'submitted', contact_preference: 'email', reference: TAG + '-Q' }).select('id').single();
  const m1 = await login(users.mgr1.email);
  const prep = await api(`/api/manager/quote-requests/${qr.id}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Patch digitizing', quantity: 10, unit_price: 2.5, service_category: 'patches' }], turnaround_text: '1 week' } });
  const send = await api(`/api/manager/quote-requests/${qr.id}/quote/send`, { method: 'POST', cookie: m1 });
  const c1 = await login(users.cust1.email);
  const acc = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: c1, body: { action: 'accept' } });
  const parentId = acc.body?.order_id;

  console.log('\n=== Anonymous gate ===');
  ok('anon POST /api/replacements/request -> 401', (await api('/api/replacements/request', { method: 'POST', body: { parent_order_id: parentId, reason: 'Anon reason here', idempotency_key: 'k-anon' } })).status === 401);
  ok('anon GET /api/manager/replacements -> 401', (await api('/api/manager/replacements')).status === 401);

  console.log('\n=== Customer request via API ===');
  const rq = await api('/api/replacements/request', { method: 'POST', cookie: c1, body: { parent_order_id: parentId, reason: 'Defective stitching on the left chest', idempotency_key: TAG + '-a1' } });
  ok('customer request -> 201 pending', rq.status === 201 && rq.body?.status === 'pending' && !!rq.body?.request_id, JSON.stringify(rq.body ?? rq));
  const reqId = rq.body?.request_id;
  ok('missing reason -> 400', (await api('/api/replacements/request', { method: 'POST', cookie: c1, body: { parent_order_id: parentId, reason: '  ', idempotency_key: TAG + '-a2' } })).status === 400);
  ok('invalid parent -> 404', (await api('/api/replacements/request', { method: 'POST', cookie: c1, body: { parent_order_id: '00000000-0000-0000-0000-000000000000', reason: 'Valid reason here', idempotency_key: TAG + '-a3' } })).status === 404);

  console.log('\n=== Customer cannot approve via API ===');
  const selfDec = await api('/api/manager/replacements', { method: 'POST', cookie: c1, body: { request_id: reqId, decision: 'approved' } });
  ok('customer decide via API -> 403', selfDec.status === 403, JSON.stringify(selfDec.body));

  console.log('\n=== Manager review via API ===');
  const list = await api('/api/manager/replacements', { cookie: m1 });
  ok('manager lists pending request', list.status === 200 && (list.body?.requests ?? []).some((r) => r.id === reqId), JSON.stringify((list.body?.requests ?? []).length));
  const appr = await api('/api/manager/replacements', { method: 'POST', cookie: m1, body: { request_id: reqId, decision: 'approved' } });
  ok('manager approve -> 200 + replacement', appr.status === 200 && appr.body?.status === 'approved' && !!appr.body?.replacement_order_id, JSON.stringify(appr.body ?? appr));
  const replacementId = appr.body?.replacement_order_id;
  const { data: ro } = await admin.from('orders').select('id, total').eq('id', replacementId).single();
  ok('replacement is zero-charge', ro?.total === 0, JSON.stringify(ro));
  const reAppr = await api('/api/manager/replacements', { method: 'POST', cookie: m1, body: { request_id: reqId, decision: 'approved' } });
  ok('re-approve idempotent', reAppr.status === 200 && reAppr.body?.idempotent === true && reAppr.body?.replacement_order_id === replacementId, JSON.stringify(reAppr.body ?? reAppr));
  const { data: rel } = await admin.from('order_relationships').select('original_order_id').eq('replacement_order_id', replacementId).single();
  ok('replacement linked to parent', rel?.original_order_id === parentId, JSON.stringify(rel));

  console.log('\n=== Pages render ===');
  ok('portal replacements page 200 (authenticated)', (await api('/portal/replacements', { cookie: c1 })).status === 200);
  ok('manager replacements page 200 (authenticated)', (await api('/manager/replacements', { cookie: m1 })).status === 200);
} catch (e) {
  fail++; console.log('  FAIL harness:', e.message);
} finally {
  server.kill('SIGTERM');
  for (const u of Object.values(users)) if (u?.id) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}