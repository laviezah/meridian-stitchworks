// Durable regression: anonymous /portal/orders must redirect to /login with the
// return destination, and an authenticated customer must receive 200.
//
// Guards against a stale/misconfigured server (or an unauthenticated render
// path) surfacing HTTP 500 instead of a login redirect. Starts the built test
// server over HTTP, seeds isolated data via the service-role admin client, and
// signs in through the real /api/auth/login route.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import './lib/env.mjs';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) {
  console.error('Missing Supabase env (SUPABASE_URL / keys). Provide via .env.test.local or CI secrets.');
  process.exit(2);
}

const PORT = 4601;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'E2E-PORTAL-' + Date.now().toString(36);
const PASSWORD = 'TestPass123!';

const { createClient } = await import('@supabase/supabase-js');
const admin = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

async function waitForServer(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${BASE}/`); if (r.ok) return true; } catch {}
    await sleep(400);
  }
  return false;
}

const mkEmail = (n) => `msw-portal-${n}-${Date.now()}@example.com`;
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
  const r = await fetch(`${BASE}/api/auth/login/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!r.ok) throw new Error('login failed ' + email + ': ' + r.status);
  const cookies = r.headers.getSetCookie?.() ?? [];
  return cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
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

const server = spawn('node', ['dist/server/entry.mjs'], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});

const users = {};
try {
  if (!(await waitForServer())) throw new Error('preview server did not start');

  users.cust1 = await mkUser('cust1');
  users.cust2 = await mkUser('cust2');
  users.admin = await mkUser('admin');
  users.mgr1 = await mkUser('mgr1');

  const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
  const adminRole = await roleId('admin');
  const mgrRole = await roleId('manager');
  await admin.from('user_role_assignments').insert([
    { profile_id: users.admin.id, role_id: adminRole },
    { profile_id: users.mgr1.id, role_id: mgrRole },
  ]);

  const cust1 = await signInClient(users.cust1.email);
  const cust2 = await signInClient(users.cust2.email);
  const accA = (await cust1.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
  const accB = (await cust2.rpc('create_customer_account', { p_name: TAG + ' B' })).data;
  if (!accA || !accB) throw new Error('account create failed');

  // Verify both accounts with an authenticated admin session.
  const adminSession = await signInClient(users.admin.email);
  for (const acc of [accA, accB]) {
    const { error: verr } = await adminSession.rpc('admin_set_business_verification', {
      p_account_id: acc, p_status: 'verified', p_reason: 'portal-auth regression fixture',
    });
    if (verr) throw new Error('fixture verification: ' + verr.message);
  }

  // Assign mgr1 to the account so the quote request is routed to them.
  await admin.from('manager_client_assignments').insert({
    manager_profile_id: users.mgr1.id, account_id: accA, assignment_type: 'primary',
    assigned_by: users.admin.id, status: 'active', ended_at: null,
  });

  // Build a prior quote-first order so the portal orders list has real content
  // (quote request -> manager quote -> send -> customer accept).
  const mgrCookie = await login(users.mgr1.email);
  const { data: qr, error: qre } = await cust1.from('quote_requests').insert({
    account_id: accA, submitted_by_profile_id: users.cust1.id, category: 'patches',
    status: 'submitted', contact_preference: 'email', reference: TAG + '-Q',
  }).select('id').single();
  if (qre) throw new Error('quote request: ' + qre.message);
  const prep = await api(`/api/manager/quote-requests/${qr.id}/quote`, { method: 'POST', cookie: mgrCookie, body: { lines: [{ description: 'Patch digitizing', quantity: 10, unit_price: 2.5, service_category: 'patches' }], turnaround_text: '1 week' } });
  if (prep.status !== 201) throw new Error('manager quote: ' + prep.status + ' ' + JSON.stringify(prep.body));
  const send = await api(`/api/manager/quote-requests/${qr.id}/quote/send`, { method: 'POST', cookie: mgrCookie });
  if (send.status !== 200) throw new Error('send quote: ' + send.status);
  const cust1Cookie = await login(users.cust1.email);
  const acc = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: cust1Cookie, body: { action: 'accept' } });
  if (acc.status !== 200) throw new Error('accept: ' + acc.status + ' ' + JSON.stringify(acc.body));
  const parentId = acc.body?.order_id;

  console.log('\n=== Anonymous portal access ===');
  const anonOrders = await fetch(`${BASE}/portal/orders`, { redirect: 'manual' });
  const loc = anonOrders.headers.get('location') ?? '';
  ok('anonymous /portal/orders -> 302', anonOrders.status === 302, 'got ' + anonOrders.status);
  ok('redirect targets /login', loc.startsWith('/login'), 'location=' + loc);
  ok('return destination preserved', loc.includes('next=') && decodeURIComponent(loc).includes('/portal/orders'), 'location=' + loc);
  const anonLogin = await fetch(`${BASE}/login`, { redirect: 'manual' });
  ok('/login -> 200', anonLogin.status === 200, 'got ' + anonLogin.status);

  console.log('\n=== Authenticated customer access ===');
  const authed = await fetch(`${BASE}/portal/orders`, { headers: { cookie: cust1Cookie }, redirect: 'manual' });
  ok('authenticated /portal/orders -> 200', authed.status === 200, 'got ' + authed.status);
  const body = await authed.text();
  ok('orders page renders (heading present)', /<h1/i.test(body) && /orders?/i.test(body), 'len=' + body.length);
  ok('no server error on authenticated page', !/<title>\s*500|internal server error/i.test(body), '');
  ok('orders list shows the prior order (no load error)', body.includes(parentId.slice(0, 8)) && !body.includes('We could not load your orders') && /data-repeat=/.test(body), 'len=' + body.length);

  console.log('\n=== Cross-customer access ===');
  const otherOrder = await fetch(`${BASE}/portal/orders/${'00000000-0000-0000-0000-000000000000'}`, { headers: { cookie: cust1Cookie }, redirect: 'manual' });
  ok('unknown order for customer -> not 200', otherOrder.status !== 200, 'got ' + otherOrder.status);
} catch (e) {
  fail++;
  console.log('  FAIL harness:', e.message);
} finally {
  server.kill('SIGTERM');
  // Clean up the users this run created.
  for (const u of Object.values(users)) {
    if (u?.id) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}