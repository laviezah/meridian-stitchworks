// Replacement Ordering E2E: customer request (reason + valid parent) -> staff
// review/authorization -> restricted zero-charge creation via the existing
// create_replacement_order RPC. Covers authorization (customer cannot approve
// self, unauthorized staff cannot approve), idempotency, duplicate requests,
// lineage, audit, zero charge, and rejection. Cleans up its own data.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import './lib/env.mjs';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const PORT = 4602;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'E2E-REP-' + Date.now().toString(36);
const PASSWORD = 'TestPass123!';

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

const mkEmail = (n) => `msw-rep-${n}-${Date.now()}@example.com`;
async function mkUser(n) {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const signInClient = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
async function login(email) {
  const r = await fetch(`${BASE}/api/auth/login/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  if (!r.ok) throw new Error('login failed ' + email + ': ' + r.status);
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}
async function api(path, { method = 'GET', body, cookie } = {}) {
  const u = path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
const users = {};
try {
  if (!(await waitForServer())) throw new Error('server did not start');

  users.cust1 = await mkUser('cust1');
  users.cust2 = await mkUser('cust2');
  users.mgr1 = await mkUser('mgr1');
  users.mgr2 = await mkUser('mgr2');
  users.admin = await mkUser('admin');

  const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
  const mgrRole = await roleId('manager'), adminRole = await roleId('admin');
  await admin.from('user_role_assignments').insert([
    { profile_id: users.mgr1.id, role_id: mgrRole },
    { profile_id: users.mgr2.id, role_id: mgrRole },
    { profile_id: users.admin.id, role_id: adminRole },
  ]);

  const cust1 = await signInClient(users.cust1.email);
  const cust2 = await signInClient(users.cust2.email);
  const mgr1c = await signInClient(users.mgr1.email);
  const adminSession = await signInClient(users.admin.email);

  const accA = (await cust1.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
  if (!accA) throw new Error('account create failed');
  const { error: verr } = await adminSession.rpc('admin_set_business_verification', { p_account_id: accA, p_status: 'verified', p_reason: 'replacement E2E fixture' });
  if (verr) throw new Error('verify: ' + verr.message);
  await adminSession.rpc('set_customer_price_arrangement', { p_account_id: accA, p_service_category: 'patches', p_unit_price: 2.5, p_is_active: true, p_reason: 'replacement E2E fixture' });
  await admin.from('manager_client_assignments').insert({ manager_profile_id: users.mgr1.id, account_id: accA, assignment_type: 'primary', assigned_by: users.admin.id, status: 'active', ended_at: null });

  // Build a prior quote-first order (parent) for accA.
  const { data: qr, error: qre } = await cust1.from('quote_requests').insert({ account_id: accA, submitted_by_profile_id: users.cust1.id, category: 'patches', status: 'submitted', contact_preference: 'email', reference: TAG + '-Q' }).select('id').single();
  if (qre) throw new Error('quote request: ' + qre.message);
  const m1 = await login(users.mgr1.email);
  const prep = await api(`/api/manager/quote-requests/${qr.id}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Patch digitizing', quantity: 10, unit_price: 2.5, service_category: 'patches' }], turnaround_text: '1 week' } });
  if (prep.status !== 201) throw new Error('manager quote: ' + prep.status);
  const send = await api(`/api/manager/quote-requests/${qr.id}/quote/send`, { method: 'POST', cookie: m1 });
  if (send.status !== 200) throw new Error('send: ' + send.status);
  const c1 = await login(users.cust1.email);
  const acc = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: c1, body: { action: 'accept' } });
  if (acc.status !== 200) throw new Error('accept: ' + acc.status);
  const parentId = acc.body?.order_id;
  if (!parentId) throw new Error('no parent order');
  ok('prior quote-first parent order exists', true, parentId);

  const zeroChargeCount = async () => (await admin.from('orders').select('id', { count: 'exact', head: true }).eq('account_id', accA).eq('total', 0)).count;

  console.log('\n=== Customer request ===');
  const req1 = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Defective stitching on the left chest', p_idempotency_key: TAG + '-r1' });
  ok('valid request -> pending', !req1.error && req1.data?.status === 'pending' && !!req1.data?.request_id, JSON.stringify(req1.data ?? req1.error?.message));
  const req1Id = req1.data?.request_id;
  ok('request creates no order yet', (await zeroChargeCount()) === 0, 'zeroCharge=' + (await zeroChargeCount()));

  const missReason = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: '   ', p_idempotency_key: TAG + '-bad-reason' });
  ok('missing/blank reason rejected', !!missReason.error, JSON.stringify(missReason.error?.message ?? missReason.data));

  const badParent = await cust1.rpc('request_replacement', { p_parent_order_id: '00000000-0000-0000-0000-000000000000', p_reason: 'Valid reason here', p_idempotency_key: TAG + '-bad-parent' });
  ok('invalid parent rejected', !!badParent.error, JSON.stringify(badParent.error?.message ?? badParent.data));

  const cross = await cust2.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Trying another account order', p_idempotency_key: TAG + '-cross' });
  ok('other customer cannot request -> 403/401', !!cross.error, JSON.stringify(cross.error?.message ?? cross.data));

  const req1b = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Defective stitching on the left chest', p_idempotency_key: TAG + '-r1' });
  ok('same request key idempotent', !req1b.error && req1b.data?.idempotent === true && req1b.data?.request_id === req1Id, JSON.stringify(req1b.data ?? req1b.error?.message));

  const dupPending = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Another reason for same order', p_idempotency_key: TAG + '-r3' });
  ok('duplicate pending request rejected', !!dupPending.error, JSON.stringify(dupPending.error?.message ?? dupPending.data));

  console.log('\n=== Authorization (customer cannot approve; unauthorized staff cannot) ===');
  const selfApprove = await cust1.rpc('decide_replacement_request', { p_request_id: req1Id, p_decision: 'approved' });
  ok('customer cannot approve own request', !!selfApprove.error, JSON.stringify(selfApprove.error?.message ?? selfApprove.data));

  const mgr2c = await signInClient(users.mgr2.email);
  const unauthApprove = await mgr2c.rpc('decide_replacement_request', { p_request_id: req1Id, p_decision: 'approved' });
  ok('unauthorized staff cannot approve', !!unauthApprove.error, JSON.stringify(unauthApprove.error?.message ?? unauthApprove.data));

  console.log('\n=== Rejection then authorized approval ===');
  const rejected = await mgr1c.rpc('decide_replacement_request', { p_request_id: req1Id, p_decision: 'rejected' });
  ok('authorized manager rejects -> rejected, no order', !rejected.error && rejected.data?.status === 'rejected' && (await zeroChargeCount()) === 0, JSON.stringify(rejected.data ?? rejected.error?.message));

  const req2 = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Second request: embroidery misalignment', p_idempotency_key: TAG + '-r2' });
  ok('new request after rejection -> pending', !req2.error && req2.data?.status === 'pending', JSON.stringify(req2.data ?? req2.error?.message));
  const req2Id = req2.data?.request_id;

  const approved = await mgr1c.rpc('decide_replacement_request', { p_request_id: req2Id, p_decision: 'approved' });
  ok('authorized manager approves -> replacement created', !approved.error && approved.data?.status === 'approved' && !!approved.data?.replacement_order_id, JSON.stringify(approved.data ?? approved.error?.message));
  const replacementId = approved.data?.replacement_order_id;

  const { data: replOrder } = await admin.from('orders').select('id, total, status, account_id').eq('id', replacementId).single();
  ok('replacement order is zero-charge', replOrder?.total === 0, JSON.stringify(replOrder));
  const { data: rel } = await admin.from('order_relationships').select('original_order_id, reason, authorized_by').eq('replacement_order_id', replacementId).single();
  ok('replacement linked to parent with reason + authorizer', rel?.original_order_id === parentId && rel?.reason === 'Second request: embroidery misalignment' && rel?.authorized_by === users.mgr1.id, JSON.stringify(rel));
  const { count: auditEvents } = await admin.from('activity_events').select('id', { count: 'exact', head: true }).eq('action', 'order.replacement_created').eq('entity_id', replacementId);
  ok('replacement creation audited', (auditEvents ?? 0) === 1, 'count=' + auditEvents);
  const { count: reqAudit } = await admin.from('activity_events').select('id', { count: 'exact', head: true }).eq('action', 'replacement.approved').eq('entity_id', req2Id);
  ok('decision audited', (reqAudit ?? 0) === 1, 'count=' + reqAudit);

  const reApprove = await mgr1c.rpc('decide_replacement_request', { p_request_id: req2Id, p_decision: 'approved' });
  ok('re-approval idempotent (no second order)', !reApprove.error && reApprove.data?.idempotent === true && reApprove.data?.replacement_order_id === replacementId && (await zeroChargeCount()) === 1, JSON.stringify(reApprove.data ?? reApprove.error?.message));

  console.log('\n=== Request idempotency / duplicate after rejection ===');
  const req2b = await cust1.rpc('request_replacement', { p_parent_order_id: parentId, p_reason: 'Second request: embroidery misalignment', p_idempotency_key: TAG + '-r2' });
  ok('request key idempotent after decision', !req2b.error && req2b.data?.idempotent === true && req2b.data?.request_id === req2Id, JSON.stringify(req2b.data ?? req2b.error?.message));
} catch (e) {
  fail++;
  console.log('  FAIL harness:', e.message);
} finally {
  server.kill('SIGTERM');
  for (const u of Object.values(users)) if (u?.id) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}