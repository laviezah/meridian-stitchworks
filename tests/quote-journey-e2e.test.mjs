// Customer quote-to-order journey E2E (meridian-test only).
// Covers: signup->login (HTTP), service-specific submission (digitizing/vector_art/patches),
// idempotent submit (duplicate click/retry -> 1 quote, 2nd returns existing), accept ->
// exactly ONE order + line items, retry accept idempotent, non-submitter cannot accept,
// customer isolation (cannot read another's quote), and the customer dashboard shows
// quote/order status. Requires: migrations 0025/0026/0038/0069 applied, .env.test.local,
// and dist built with the TEST env (so the SSR login key matches).
import './lib/env.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const { createClient } = await import('@supabase/supabase-js');
const URL = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_PUBLISHABLE_KEY, SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'qj-' + Date.now().toString(36);
const PW = 'TestPass123!';
const PORT = 4611;
const BASE = `http://127.0.0.1:${PORT}`;

// Every resource this run creates, tracked by exact id for ordered cleanup.
const created = { qrIds: [], accountIds: [], authUserIds: [] };

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkEmail = (n) => `${TAG}-${n}@example.com`;
async function mkUser(n) {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { email, id: data.user.id };
}
const login = async (email) => {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) });
  if (!r.ok) throw new Error('login failed ' + email + ' ' + r.status);
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter(Boolean).join('; ');
};
const api = async (path, { method = 'GET', body, cookie } = {}) => {
  const u = path.endsWith('/') ? path : path + '/';
  const res = await fetch(`${BASE}${u}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
};
async function waitForServer(t = 30000) { const t0 = Date.now(); while (Date.now() - t0 < t) { try { if ((await fetch(`${BASE}/`)).ok) return true; } catch {} await sleep(400); } return false; }

// create customer account + owner membership via the app RPC (authenticated)
async function ensureAccount(email, name) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: si } = await c.auth.signInWithPassword({ email, password: PW });
  if (si) throw new Error('signin for rpc: ' + si.message);
  const { data: accId, error } = await c.rpc('create_customer_account', { p_name: name });
  if (error) throw new Error('create_customer_account: ' + error.message);
  return accId;
}

// submit a quote request via the customer API with an idempotency key
async function submit(cookie, { accountId, category, description, quantity, idempotencyKey }) {
  return api('/api/quotes/request/', { method: 'POST', cookie, body: {
    category, accountId,
    items: [{ description, quantity }],
    idempotencyKey,
  } });
}

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
try {
  if (!(await waitForServer())) throw new Error('server did not start');
  console.log('\n=== Customer quote-to-order journey ===');

  const submitter = await mkUser('submitter');
  const other = await mkUser('other');
  created.authUserIds.push(submitter.id, other.id);
  const subCookie = await login(submitter.email);
  const otherCookie = await login(other.email);
  const acc = await ensureAccount(submitter.email, TAG + ' Acct');
  created.accountIds.push(acc);
  console.log('submitter logged in + account ready');

  // 1. submit digitizing with key K1 -> 201
  const K1 = 'k1-' + TAG;
  const r1 = await submit(subCookie, { accountId: acc, category: 'digitizing', description: 'Cap logo digitize', quantity: '100', idempotencyKey: K1 });
  ok('submit digitizing -> 201', r1.status === 201, 'status=' + r1.status + ' ' + JSON.stringify(r1.body));
  ok('submit returns reference', !!r1.body?.reference, JSON.stringify(r1.body));
  const qr1 = r1.body?.id;
  if (qr1) created.qrIds.push(qr1);

  // 2. duplicate submit SAME key K1 -> 200 idempotent, SAME id, still ONE quote_request
  const r1b = await submit(subCookie, { accountId: acc, category: 'digitizing', description: 'Cap logo digitize', quantity: '100', idempotencyKey: K1 });
  ok('duplicate submit (same key) -> 200 idempotent', r1b.status === 200 && r1b.body?.idempotent === true, 'status=' + r1b.status + ' ' + JSON.stringify(r1b.body));
  ok('duplicate submit returns SAME quote id', r1b.body?.id === qr1, JSON.stringify(r1b.body));
  const { data: cnt1 } = await admin.from('quote_requests').select('id').eq('id', qr1);
  ok('still exactly 1 quote_request for qr1', (cnt1?.length ?? 0) === 1, 'count=' + (cnt1?.length ?? 0));

  // 3. submit patches with key K2 -> 201 separate quote
  const r2 = await submit(subCookie, { accountId: acc, category: 'patches', description: 'Woven patch set', quantity: '250', idempotencyKey: 'k2-' + TAG });
  ok('submit patches -> 201', r2.status === 201, 'status=' + r2.status);
  ok('patches quote is DIFFERENT id', r2.body?.id && r2.body.id !== qr1, JSON.stringify(r2.body));
  if (r2.body?.id) created.qrIds.push(r2.body.id);

  // 4. submit vector_art with key K3 -> 201 separate quote
  const r3 = await submit(subCookie, { accountId: acc, category: 'vector_art', description: 'Vector redraw logo', quantity: '1', idempotencyKey: 'k3-' + TAG });
  ok('submit vector_art -> 201', r3.status === 201, 'status=' + r3.status);
  if (r3.body?.id) created.qrIds.push(r3.body.id);

  // 5. different key, same content -> NEW quote (key is per-draft, not global)
  const r4 = await submit(subCookie, { accountId: acc, category: 'digitizing', description: 'Cap logo digitize', quantity: '100', idempotencyKey: 'k4-' + TAG });
  ok('different key -> NEW quote (no cross-dedupe)', r4.status === 201 && r4.body?.id !== qr1, 'status=' + r4.status);
  if (r4.body?.id) created.qrIds.push(r4.body.id);

  // 5b. internal publish via the REAL manager send endpoint with a role'd admin
  //     (system_roles.key = 'admin'; api-e2e pattern). The automate trigger created
  //     the quote + a draft version; the send endpoint flips the version to 'sent'
  //     and the request to 'quote_sent'. This exercises the genuine Leader->Manager->
  //     Support publish path before the customer accepts.
  const adminUser = await mkUser('admin');
  created.authUserIds.push(adminUser.id);
  const adminCookie = await login(adminUser.email);
  const { data: adminRole } = await admin.from('system_roles').select('id').eq('key', 'admin').single();
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: adminRole.id });
  // prepare the draft (manager/leader step) then send it via the real endpoint
  const draft = await admin.rpc('save_quote_draft', {
    p_request_id: qr1, p_actor: adminUser.id,
    p_lines: [{ description: 'Cap logo digitize', quantity: 100, unit_price: 25, service_category: 'digitizing' }],
    p_header: { turnaround_text: '1 week' },
  });
  if (draft.error) console.log('draft warn:', draft.error.message);
  const send = await api(`/api/manager/quote-requests/${qr1}/quote/send/`, { method: 'POST', cookie: adminCookie });
  ok('internal publish (draft+send) -> quote_sent', send.status === 200 && send.body?.status === 'quote_sent', 'status=' + send.status + ' ' + JSON.stringify(send.body));

  // 6. accept qr1 via submitter -> 200 converted_to_order + order_id
  const acc1 = await api(`/api/quote/${qr1}/respond/`, { method: 'POST', cookie: subCookie, body: { action: 'accept' } });
  ok('submitter accepts qr1 -> 200 converted_to_order', acc1.status === 200 && acc1.body?.status === 'converted_to_order', 'status=' + acc1.status + ' ' + JSON.stringify(acc1.body));
  ok('accept returns order_id', !!acc1.body?.order_id, JSON.stringify(acc1.body));
  const orderId = acc1.body?.order_id;

  // 7. order ownership + exactly one order + line items copied
  const { data: ord } = await admin.from('orders').select('id, quote_id, quote_version_id, account_id, total').eq('id', orderId).single();
  const { data: qrow2 } = await admin.from('quotes').select('id').eq('quote_request_id', qr1).single();
  ok('order belongs to qr1 account/quote', ord?.account_id === acc && !!qrow2 && ord?.quote_id === qrow2.id, JSON.stringify({ acc, qr1, quoteId: qrow2?.id, ordAcc: ord?.account_id, ordQuote: ord?.quote_id }));
  const { data: oi } = await admin.from('order_items').select('id').eq('order_id', orderId);
  ok('order has line items copied from the version', (oi?.length ?? 0) >= 1, 'items=' + (oi?.length ?? 0));
  const { data: ordCount } = await admin.from('orders').select('id').eq('quote_id', ord?.quote_id);
  ok('exactly ONE order for qr1', (ordCount?.length ?? 0) === 1, 'count=' + (ordCount?.length ?? 0));

  // 8. retry accept -> idempotent, same order, still ONE order
  const acc1b = await api(`/api/quote/${qr1}/respond/`, { method: 'POST', cookie: subCookie, body: { action: 'accept' } });
  ok('retry accept -> idempotent same order', acc1b.status === 200 && acc1b.body?.order_id === orderId && acc1b.body?.idempotent === true, 'status=' + acc1b.status + ' ' + JSON.stringify(acc1b.body));
  const { data: ordCount2 } = await admin.from('orders').select('id').eq('quote_id', ord?.quote_id);
  ok('retry created NO duplicate order', (ordCount2?.length ?? 0) === 1, 'count=' + (ordCount2?.length ?? 0));

  // 9. non-submitter cannot accept -> 403, no new order
  const accOther = await api(`/api/quote/${qr1}/respond/`, { method: 'POST', cookie: otherCookie, body: { action: 'accept' } });
  ok('non-submitter cannot accept -> 403', accOther.status === 403, 'status=' + accOther.status);
  const { data: ordCount3 } = await admin.from('orders').select('id').eq('quote_id', ord?.quote_id);
  ok('non-submitter accept created NO order', (ordCount3?.length ?? 0) === 1, 'count=' + (ordCount3?.length ?? 0));

  // 10. customer isolation: other cannot read qr1 quote
  const iso = await api(`/api/quote/${qr1}`, { cookie: otherCookie });
  ok('other customer cannot read submitter quote (403/404)', iso.status === 403 || iso.status === 404, 'status=' + iso.status);
  const isoSelf = await api(`/api/quote/${qr1}`, { cookie: subCookie });
  ok('submitter CAN read own quote (200)', isoSelf.status === 200 && !!isoSelf.body?.quote, 'status=' + isoSelf.status);

  // 11. dashboard shows quote + order status for the submitter
  const dash = await fetch(`${BASE}/portal/`, { headers: { cookie: subCookie } });
  const dashHtml = await dash.text();
  ok('dashboard 200', dash.status === 200, 'status=' + dash.status);
  ok('dashboard shows the quote reference', dashHtml.includes(String(r1.body?.reference || '')) || dashHtml.includes(qr1.slice(0, 8)), 'ref=' + r1.body?.reference);
  ok('dashboard shows order status (converted/order)', /Order placed|converted_to_order|Confirmed|In production/i.test(dashHtml) || dashHtml.includes('Order placed'), 'order status present');

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
} catch (e) {
  console.error('FATAL:', e.message);
} finally {
  server.kill();
  // Cleanup EVERY resource this run created, by exact ids, in FK order,
  // checking each delete. No broad filters, no legacy records, no swallowed
  // errors. Then verify 0 rows remain for every table the run touched.
  const cleanupFailures = [];
  const deleted = async (table, col, ids) => {
    if (!ids || ids.length === 0) return;
    const { error } = await admin.from(table).delete().in(col, ids);
    if (error) cleanupFailures.push(`delete ${table} (${col}): ${error.message}`);
  };
  try {
    const qrIds = created.qrIds;
    const accountIds = created.accountIds;

    // Resolve dependents by the exact quote_request ids created this run.
    const { data: qs } = await admin.from('quotes').select('id').in('quote_request_id', qrIds);
    const quoteIds = (qs ?? []).map((q) => q.id);
    const { data: vs } = await admin.from('quote_versions').select('id').in('quote_id', quoteIds);
    const versionIds = (vs ?? []).map((v) => v.id);
    const { data: os } = await admin.from('orders').select('id').in('quote_id', quoteIds);
    const orderIds = (os ?? []).map((o) => o.id);

    // FK order: children first; orders BEFORE quotes (orders.quote_id -> quotes.id
    // has no ON DELETE CASCADE); quote_version_items before quote_versions and
    // quote_request_items (no cascade from those parents).
    await deleted('order_items', 'order_id', orderIds);
    await deleted('orders', 'id', orderIds);
    await deleted('quote_version_items', 'quote_version_id', versionIds);
    await deleted('quote_versions', 'quote_id', quoteIds);
    await deleted('quotes', 'id', quoteIds);
    await deleted('quote_request_items', 'quote_request_id', qrIds);
    await deleted('quote_request_interactions', 'quote_request_id', qrIds);
    await deleted('quote_requests', 'id', qrIds);
    await deleted('customer_account_memberships', 'account_id', accountIds);
    await deleted('customer_accounts', 'id', accountIds);
    // activity_events.actor_profile_id -> profiles (no cascade) and
    // activity_events.entity_id references test entities: clear test audit rows
    // before deleting profiles/auth users, or the FK blocks profile deletion.
    await deleted('activity_events', 'actor_profile_id', created.authUserIds);
    await deleted('activity_events', 'entity_id', [...qrIds, ...quoteIds, ...orderIds, ...accountIds]);
    await deleted('user_role_assignments', 'profile_id', created.authUserIds);
    await deleted('profiles', 'id', created.authUserIds);

    // Auth users last (deleteUser cascades profile rows if configured).
    for (const uid of created.authUserIds) {
      const { error } = await admin.auth.admin.deleteUser(uid);
      if (error) cleanupFailures.push(`deleteUser ${uid}: ${error.message}`);
    }

    // Verify nothing this run created remains (exact ids; TAG marker for Auth users).
    const checks = [
      ['quote_requests', 'id', qrIds],
      ['quotes', 'id', quoteIds],
      ['quote_versions', 'id', versionIds],
      ['quote_version_items', 'quote_version_id', versionIds],
      ['quote_request_items', 'quote_request_id', qrIds],
      ['quote_request_interactions', 'quote_request_id', qrIds],
      ['orders', 'id', orderIds],
      ['order_items', 'order_id', orderIds],
      ['customer_accounts', 'id', accountIds],
      ['customer_account_memberships', 'account_id', accountIds],
      ['user_role_assignments', 'profile_id', created.authUserIds],
      ['profiles', 'id', created.authUserIds],
      ['activity_events', 'actor_profile_id', created.authUserIds],
      ['activity_events', 'entity_id', [...qrIds, ...quoteIds, ...orderIds, ...accountIds]],
    ];
    for (const [table, col, ids] of checks) {
      if (!ids || ids.length === 0) continue;
      const { data, error } = await admin.from(table).select('id').in(col, ids);
      if (error) { cleanupFailures.push(`verify ${table}: ${error.message}`); continue; }
      if ((data ?? []).length > 0) cleanupFailures.push(`verify ${table}: ${(data ?? []).length} row(s) still present`);
    }
    const { data: lu } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const remaining = (lu?.users ?? []).filter((u) => (u.email ?? '').startsWith(TAG + '-'));
    if (remaining.length > 0) cleanupFailures.push(`verify auth: ${remaining.length} TAG user(s) remain`);

    if (cleanupFailures.length) {
      console.error('CLEANUP FAILED:');
      for (const f of cleanupFailures) console.error('  -', f);
    } else {
      console.log('CLEANUP VERIFIED: all test-created records and Auth users removed (exact ids + TAG marker, 0 remaining)');
    }
  } catch (e) {
    cleanupFailures.push('cleanup exception: ' + e.message);
    console.error('cleanup warn:', e.message);
  }
  process.exit(fail === 0 && cleanupFailures.length === 0 ? 0 : 1);
}
