// Repeat-ordering E2E: real Astro routes over HTTP with real signed-in sessions.
// Seeds an isolated customer/account/quote/order, then verifies the customer-facing
// repeat flow: new independent order, parent lineage, item/spec lineage, normal
// pricing, idempotency, cross-customer rejection, invalid parents, and that the
// original order is not modified.
//
// Requires: built test server (npm run build / prepare-test-build) and the test
// Supabase project (tests/lib/env.mjs, fail-closed; never production).
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import './lib/env.mjs';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) {
  console.error('Missing Supabase env (SUPABASE_URL / keys).');
  process.exit(2);
}

const PORT = 4601;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'REP-' + Date.now().toString(36);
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
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const signInClient = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
async function login(email) {
  const r = await fetch(`${BASE}/api/auth/login/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'TestPass123!' }) });
  if (!r.ok) throw new Error('login failed ' + email + ': ' + r.status);
  const cookies = r.headers.getSetCookie?.() ?? [];
  return cookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}
async function api(path, { method = 'GET', body, cookie } = {}) {
  const u = path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, {
    method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let jsonb = null; try { jsonb = await res.json(); } catch {}
  return { status: res.status, body: jsonb };
}

let cust1, cust2, mgr1, adminUser;
const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' } });
let serverUp = false;
try {
  serverUp = await waitForServer();
  if (!serverUp) throw new Error('test server did not start');

  cust1 = await mkUser('cust1');
  cust2 = await mkUser('cust2');
  mgr1 = await mkUser('mgr1');
  const adminUser = await mkUser('admin');

  const roleId = async (key) => (await admin.from('system_roles').select('id').eq('key', key).single()).data.id;
  const mgrRole = await roleId('manager'), adminRole = await roleId('admin');
  await admin.from('user_role_assignments').insert([
    { profile_id: mgr1.id, role_id: mgrRole },
    { profile_id: adminUser.id, role_id: adminRole },
  ]);

  const c1 = await signInClient(cust1.email);
  const c2 = await signInClient(cust2.email);
  const a1 = await signInClient(adminUser.email);

  const accA = (await c1.rpc('create_customer_account', { p_name: TAG + ' A' })).data;
  ok('customer account created', !!accA);
  const { error: verr } = await a1.rpc('admin_set_business_verification', { p_account_id: accA, p_status: 'verified', p_reason: 'repeat E2E fixture' });
  ok('source account verified', !verr, verr?.message ?? '');

  // Establish normal (non-zero) pricing for the category before quoting/repeating.
  const { error: pre } = await a1.rpc('set_customer_price_arrangement', { p_account_id: accA, p_service_category: 'patches', p_unit_price: 2.5, p_is_active: true, p_reason: 'repeat E2E fixture' });
  ok('customer price arrangement set (2.5/patch)', !pre, pre?.message ?? '');

  // Assign mgr1 to the account so the quote request is routed to them.
  const { error: ae } = await admin.from('manager_client_assignments').insert({
    manager_profile_id: mgr1.id, account_id: accA, assignment_type: 'primary',
    assigned_by: adminUser.id, status: 'active', ended_at: null,
  });
  ok('manager assigned to account', !ae, ae?.message ?? '');

  // Build a quote-first order for cust1 (quote request -> manager quote -> accept).
  const { data: qr, error: qre } = await c1.from('quote_requests').insert({
    account_id: accA, submitted_by_profile_id: cust1.id, category: 'patches',
    status: 'submitted', contact_preference: 'email', reference: TAG + '-Q',
  }).select('id').single();
  ok('quote request created', !qre && !!qr, qre?.message ?? '');
  if (qr) {
    const m1 = await login(mgr1.email);
    const prep = await api(`/api/manager/quote-requests/${qr.id}/quote`, { method: 'POST', cookie: m1, body: { lines: [{ description: 'Patch digitizing', quantity: 10, unit_price: 2.5, service_category: 'patches' }], turnaround_text: '1 week' } });
    ok('manager prepares quote -> 201 total 25', prep.status === 201 && prep.body?.total === 25, JSON.stringify(prep.body));
    const send = await api(`/api/manager/quote-requests/${qr.id}/quote/send`, { method: 'POST', cookie: m1 });
    ok('manager sends quote -> 200', send.status === 200, JSON.stringify(send.body));
    const c1cookie = await login(cust1.email);
    const acc = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: c1cookie, body: { action: 'accept' } });
    ok('customer accepts -> converted_to_order', acc.status === 200 && acc.body?.status === 'converted_to_order', JSON.stringify(acc.body));
    var parentId = acc.body?.order_id;
  }
  ok('parent order id obtained', !!parentId);

  if (parentId) {
    const { data: parent } = await admin.from('orders').select('id, total, origin, parent_order_id').eq('id', parentId).single();
    const { data: parentItems } = await admin.from('order_items').select('id, quote_version_item_id, quantity, unit_price, amount').eq('order_id', parentId);
    ok('parent is a quote order', parent?.origin === 'quote');
    const c1cookie = await login(cust1.email);

    // 1. Valid repeat with a new idempotency key.
    const r1 = await api(`/api/orders/${parentId}/repeat`, { method: 'POST', cookie: c1cookie, body: { idempotency_key: TAG + '-k1' } });
    ok('repeat -> 201', r1.status === 201, JSON.stringify(r1.body));
    const newOrder = r1.body?.order;
    ok('repeat has a new order id', !!newOrder?.order_id && newOrder.order_id !== parentId, JSON.stringify(newOrder?.order_id));
        const { data: newRow } = await admin.from('orders').select('parent_order_id, origin, total').eq('id', newOrder?.order_id).single();
    ok('repeat references the parent order', newRow?.parent_order_id === parentId, JSON.stringify(newRow?.parent_order_id));
    ok('repeat origin is repeat', newOrder?.origin === 'repeat', JSON.stringify(newOrder?.origin));
    ok('repeat total equals parent total (normal pricing)', eq(newOrder?.total, parent?.total), `new=${newOrder?.total} parent=${parent?.total}`);

    const { data: newItems } = await admin.from('order_items').select('quote_version_item_id, quantity, unit_price').eq('order_id', newOrder?.order_id);
    const { data: parentItems3 } = await admin.from('order_items').select('quote_version_item_id, quantity, unit_price').eq('order_id', parentId);
    const sig = (arr) => (arr ?? []).map((r) => `${r.quantity}:${r.unit_price}`).sort();
    ok('repeat items preserve parent quantities/prices', eq(sig(newItems), sig(parentItems3)), JSON.stringify({ new: sig(newItems), parent: sig(parentItems3) }));
    console.log('  info repeat item quote_version_item_id:', JSON.stringify((newItems ?? []).map((r) => r.quote_version_item_id)));

    // 2. Idempotency: same key returns the same order, no duplicate.
    const r2 = await api(`/api/orders/${parentId}/repeat`, { method: 'POST', cookie: c1cookie, body: { idempotency_key: TAG + '-k1' } });
    const { count: keyCount } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('idempotency_key', TAG + '-k1');
    const { data: keyOrder } = await admin.from('orders').select('id').eq('idempotency_key', TAG + '-k1').limit(1).maybeSingle();
    ok('same idempotency key -> idempotent, single order', r2.body?.order?.idempotent === true && (keyCount ?? 0) === 1 && keyOrder?.id === r2.body?.order?.order_id, JSON.stringify({ first: newOrder?.order_id, second: r2.body?.order?.order_id, db: keyOrder?.id, count: keyCount }));

    // 2b. New intentional repeat with a NEW key -> a new independent order
    // (not idempotent), still referencing the same parent.
    const r3 = await api(`/api/orders/${parentId}/repeat`, { method: 'POST', cookie: c1cookie, body: { idempotency_key: TAG + '-k4' } });
    const newOrder2 = r3.body?.order;
    const { data: newRow2 } = await admin.from('orders').select('id, parent_order_id, origin, total').eq('id', newOrder2?.order_id).single();
    ok('new intentional repeat (new key) -> new order', r3.status === 201 && newOrder2?.order_id !== newOrder?.order_id && newRow2?.parent_order_id === parentId && newRow2?.origin === 'repeat', JSON.stringify({ status: r3.status, first: newOrder?.order_id, second: newOrder2?.order_id }));
    const { count: repeatCount } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('parent_order_id', parentId).eq('origin', 'repeat');
    ok('two repeat orders exist for the parent after two new keys', (repeatCount ?? 0) === 2, 'count=' + repeatCount);

    // 3. Cross-customer access: cust2 cannot repeat cust1's order.
    const c2cookie = await login(cust2.email);
    const bad = await api(`/api/orders/${parentId}/repeat`, { method: 'POST', cookie: c2cookie, body: { idempotency_key: TAG + '-k2' } });
    ok('other customer cannot repeat -> 403/404', bad.status === 403 || bad.status === 404, 'got ' + bad.status);

    // 4. Invalid parent.
    const inv = await api(`/api/orders/00000000-0000-0000-0000-000000000000/repeat`, { method: 'POST', cookie: c1cookie, body: { idempotency_key: TAG + '-k3' } });
    ok('invalid parent -> 404', inv.status === 404, 'got ' + inv.status);

    // 5. Original order not modified.
    const { data: parentAfter } = await admin.from('orders').select('id, total, status, parent_order_id, origin').eq('id', parentId).single();
    const { data: parentItemsAfter } = await admin.from('order_items').select('id, quote_version_item_id, quantity, unit_price, amount').eq('order_id', parentId);
    ok('original order unchanged', eq(parentAfter?.total, parent?.total) && eq(parentAfter?.parent_order_id, null) && eq(parentAfter?.origin, 'quote') && eq(parentItemsAfter, parentItems));

    // 6. Missing idempotency key is rejected.
    const noKey = await api(`/api/orders/${parentId}/repeat`, { method: 'POST', cookie: c1cookie, body: {} });
    ok('missing idempotency key -> 400', noKey.status === 400, 'got ' + noKey.status);

    // 7. Quote-accept audit: repeated acceptance is idempotent and adds no
    // duplicate quote.accepted event; a failed acceptance creates no order/event.
    const { count: acceptEvents } = await admin.from('activity_events').select('id', { count: 'exact', head: true })
      .eq('action', 'quote.accepted').eq('entity_id', qr.id);
    ok('one quote.accepted event after first accept', (acceptEvents ?? 0) === 1, 'count=' + acceptEvents);
    const reaccept = await api(`/api/quote/${qr.id}/respond`, { method: 'POST', cookie: c1cookie, body: { action: 'accept' } });
    ok('repeated accept is idempotent', reaccept.status === 200 && reaccept.body?.idempotent === true, JSON.stringify(reaccept.body));
    const { count: acceptEvents2 } = await admin.from('activity_events').select('id', { count: 'exact', head: true })
      .eq('action', 'quote.accepted').eq('entity_id', qr.id);
    ok('repeated accept adds no duplicate event', (acceptEvents2 ?? 0) === 1, 'count=' + acceptEvents2);

    const { data: qr2, error: q2re } = await c1.from('quote_requests').insert({
      account_id: accA, submitted_by_profile_id: cust1.id, category: 'patches',
      status: 'submitted', contact_preference: 'email', reference: TAG + '-Q2',
    }).select('id').single();
    ok('second (unsent) quote request created', !q2re && !!qr2, q2re?.message ?? '');
    if (qr2) {
      const failed = await api(`/api/quote/${qr2.id}/respond`, { method: 'POST', cookie: c1cookie, body: { action: 'accept' } });
      ok('failed acceptance -> 409', failed.status === 409, 'got ' + failed.status);
      const { count: badOrders } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('quote_id', (await admin.from('quotes').select('id').eq('quote_request_id', qr2.id).single()).data?.id).maybeSingle();
      ok('failed acceptance leaves no order', (badOrders ?? 0) === 0, 'count=' + badOrders);
      const { count: badEvents } = await admin.from('activity_events').select('id', { count: 'exact', head: true })
        .eq('action', 'quote.accepted').eq('entity_id', qr2.id);
      ok('failed acceptance leaves no quote.accepted event', (badEvents ?? 0) === 0, 'count=' + badEvents);
    }
  }
} catch (e) {
  fail++; console.log('  FAIL harness:', e.message);
} finally {
  server.kill('SIGTERM');
  // Clean up the tagged users (cascades their rows).
  for (const u of [cust1, cust2, mgr1, adminUser].filter(Boolean)) {
    try { await admin.auth.admin.deleteUser(u.id); } catch {}
  }
  console.log(`\n# repeat-order-e2e: ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}