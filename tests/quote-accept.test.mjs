// Quote Acceptance tail (Part 7) — exercises the REAL respond.ts accept route over
// HTTP (session-derived p_actor, error mapping) plus the accept_quote RPC directly.
// Covers: successful accept + correct order ownership/line items; retry returns the
// existing Order (idempotent, no duplicate); non-submitter cannot accept (403, no order)
// and cannot call the service-only RPC with a forged actor; expired quote cannot be
// accepted (409, no order); concurrent acceptance produces exactly ONE Order.
//
// Requires: migrations 0025/0026 applied, .env.local keys, production build.
import './lib/env.mjs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const { createClient } = await import('@supabase/supabase-js');
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing Supabase env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'ACC-' + Date.now().toString(36);
const PW = 'TestPass123!';
const PORT = 4601;
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

const mkEmail = (n) => `acc-${n}-${Date.now()}@example.com`;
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

async function makeQuote(accId, submitterId, adminId, { expiresAt = null } = {}) {
  const ref = TAG + '-' + Math.random().toString(36).slice(2);
  const { data: qrRow, error: qre } = await admin.from('quote_requests').insert({
    account_id: accId, submitted_by_profile_id: submitterId, category: 'digitizing',
    status: 'submitted', contact_preference: 'email', reference: ref,
  }).select('id').single();
  if (qre) throw new Error('submit: ' + qre.message);
  const qr = qrRow.id;
  const header = { turnaround_text: '1 week' }; if (expiresAt) header.expires_at = expiresAt;
  const { error: pe } = await admin.rpc('save_quote_draft', {
    p_request_id: qr, p_actor: adminId,
    p_lines: [{ description: 'Digitize logo', quantity: 2, unit_price: 50, service_category: 'digitizing' }],
    p_header: header,
  });
  if (pe) throw new Error('prepare: ' + pe.message);
  const { data: q } = await admin.from('quotes').select('id').eq('quote_request_id', qr).single();
  const { data: v } = await admin.from('quote_versions').select('id, status, total').eq('quote_id', q.id).order('version_number', { ascending: false }).limit(1).single();
  // send
  await admin.from('quote_versions').update({ status: 'sent' }).eq('id', v.id);
  await admin.from('quote_requests').update({ status: 'quote_sent' }).eq('id', qr);
  return { qr, quoteId: q.id, v1: v.id, total: Number(v.total) };
}
async function orderCountForQuote(quoteId) {
  const { data } = await admin.from('orders').select('id').eq('quote_id', quoteId);
  return data?.length ?? 0;
}

const server = spawn('node', ['dist/server/entry.mjs'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'ignore' });
let serverUp = false;
try {
  serverUp = await waitForServer();
  if (!serverUp) throw new Error('server did not start');
  console.log('\n=== Quote Acceptance tail (Part 7) ===');

  const submitter = await mkUser('submitter');
  const other = await mkUser('other');
  const adminUser = await mkUser('admin');
  const adminRole = await roleId('admin');
  await admin.from('user_role_assignments').insert({ profile_id: adminUser.id, role_id: adminRole });

  // a manager assigned to the account (for the order-creation-restriction check)
  const mgr = await mkUser('mgr');
  const mgrRole = await roleId('manager');
  await admin.from('user_role_assignments').insert({ profile_id: mgr.id, role_id: mgrRole });

  // submitter's account
  const subClient = await signInClient(submitter.email);
  const acc = (await subClient.rpc('create_customer_account', { p_name: TAG + ' Acct' })).data;
  if (!acc) throw new Error('account create failed');

  // Round 67: business verification is required before Order creation. Verify
  // the happy-path account so the acceptance tests exercise the verified gate;
  // a separate unverified account proves the gate below.
  const { error: verr } = await admin.from('customer_business_verifications').upsert(
    { account_id: acc, status: 'verified', decided_by: adminUser.id, decided_at: new Date().toISOString() },
    { onConflict: 'account_id' },
  );
  if (verr) throw new Error('verify account failed: ' + verr.message);

  // manager assigned to the account (would pass the OLD orders_insert WITH CHECK; 0027 blocks the insert)
  await admin.from('manager_client_assignments').insert({ manager_profile_id: mgr.id, account_id: acc, assignment_type: 'primary', assigned_by: adminUser.id, status: 'active', ended_at: null });
  const mgrClient = await signInClient(mgr.email);

  const q1 = await makeQuote(acc, submitter.id, adminUser.id);            // normal, no expiry
  const q2 = await makeQuote(acc, submitter.id, adminUser.id, { expiresAt: '2020-01-01T00:00:00Z' }); // expired
  const q3 = await makeQuote(acc, submitter.id, adminUser.id);            // for concurrency
  const q0 = await makeQuote(acc, submitter.id, adminUser.id);            // for order-restriction proof (unaccepted)

  const subCookie = await login(submitter.email);
  const otherCookie = await login(other.email);
  const accept = (qr, cookie) => api(`/api/quote/${qr}/respond/`, { method: 'POST', cookie, body: { action: 'accept' } });

  // 1. successful accept via API (session-derived p_actor)
  const r1 = await accept(q1.qr, subCookie);
  ok('submitter accepts -> 200 converted_to_order', r1.status === 200 && r1.body?.status === 'converted_to_order', JSON.stringify(r1.body));
  ok('accept returns an order_id', !!r1.body?.order_id, JSON.stringify(r1.body));
  ok('first accept not idempotent', r1.body?.idempotent === false, 'idempotent=' + r1.body?.idempotent);
  // order ownership correctness
  const { data: ord } = await admin.from('orders').select('id, quote_id, quote_version_id, account_id, total').eq('id', r1.body.order_id).single();
  ok('order belongs to the correct quote/account/version',
    ord?.quote_id === q1.quoteId && ord?.quote_version_id === q1.v1 && ord?.account_id === acc && Number(ord.total) === q1.total,
    JSON.stringify(ord));
  const { data: ver } = await admin.from('quote_versions').select('status').eq('id', q1.v1).single();
  ok('accepted version status = accepted', ver?.status === 'accepted', ver?.status);
  const { data: req1 } = await admin.from('quote_requests').select('status').eq('id', q1.qr).single();
  ok('request status = converted_to_order', req1?.status === 'converted_to_order', req1?.status);
  const { data: oi } = await admin.from('order_items').select('id').eq('order_id', r1.body.order_id);
  ok('order line items copied from the accepted version', (oi?.length ?? 0) === 1, 'items=' + oi?.length);

  // 2. retry returns the existing Order (idempotent, no duplicate)
  const r2 = await accept(q1.qr, subCookie);
  ok('retry accept -> 200 same order (idempotent)', r2.status === 200 && r2.body?.order_id === r1.body.order_id && r2.body?.idempotent === true, JSON.stringify(r2.body));
  ok('retry created no duplicate order', (await orderCountForQuote(q1.quoteId)) === 1, 'count=' + (await orderCountForQuote(q1.quoteId)));

  // 3. non-submitter cannot accept (403, no order)
  const r3 = await accept(q1.qr, otherCookie);
  ok('non-submitter cannot accept -> 403', r3.status === 403, 'status=' + r3.status + ' ' + JSON.stringify(r3.body));
  ok('non-submitter accept created no order', (await orderCountForQuote(q1.quoteId)) === 1, 'count=' + (await orderCountForQuote(q1.quoteId)));

  // 3b. direct RPC forgery: authenticated non-submitter calling the service-only RPC -> denied
  const otherClient = await signInClient(other.email);
  const forged = await otherClient.rpc('accept_quote', { p_request_id: q1.qr, p_actor: submitter.id });
  ok('authenticated non-submitter cannot call accept_quote RPC directly (service-only / actor mismatch)',
    !!forged.error, forged.error?.message || 'UNEXPECTED SUCCESS');

  // 3c. order creation restriction (0027), on a FRESH unaccepted quote q0:
  // the direct insert must leave the count at ZERO; then the legitimate accept
  // creates exactly ONE Order with correct references/items; a retry returns it.
  const mgrIns0 = await mgrClient.from('orders').insert({ quote_id: q0.quoteId, quote_version_id: q0.v1, account_id: acc, total: 999, status: 'confirmed' }).select('id');
  ok('manager cannot INSERT an Order directly (0027; only accept_quote/definer creates Orders)',
    !!mgrIns0.error || (mgrIns0.data && mgrIns0.data.length === 0),
    mgrIns0.error?.message || JSON.stringify(mgrIns0.data));
  ok('direct manager insert left Order count at ZERO (before acceptance)',
    (await orderCountForQuote(q0.quoteId)) === 0, 'count=' + (await orderCountForQuote(q0.quoteId)));

  const r0 = await accept(q0.qr, subCookie);
  ok('valid quote accept -> 200 converted_to_order', r0.status === 200 && r0.body?.status === 'converted_to_order', JSON.stringify(r0.body));
  ok('exactly ONE Order exists after legitimate accept', (await orderCountForQuote(q0.quoteId)) === 1, 'count=' + (await orderCountForQuote(q0.quoteId)));
  const { data: ord0 } = await admin.from('orders').select('id, quote_id, quote_version_id, account_id, total').eq('id', r0.body.order_id).single();
  ok('Order references correct quote/version/account/total',
    ord0?.quote_id === q0.quoteId && ord0?.quote_version_id === q0.v1 && ord0?.account_id === acc && Number(ord0.total) === q0.total,
    JSON.stringify(ord0));
  const { data: v0items } = await admin.from('quote_version_items').select('id, description').eq('quote_version_id', q0.v1);
  const { data: oi0 } = await admin.from('order_items').select('quote_version_item_id, description').eq('order_id', r0.body.order_id);
  ok('Order Items match the accepted version (ids + descriptions)',
    (oi0?.length ?? 0) === (v0items?.length ?? 0) && (v0items ?? []).every(vi => (oi0 ?? []).some(oi => oi.quote_version_item_id === vi.id && oi.description === vi.description)),
    `order_items=${oi0?.length} version_items=${v0items?.length}`);
  const r0b = await accept(q0.qr, subCookie);
  ok('retry returns the SAME Order (idempotent, no duplicate)',
    r0b.status === 200 && r0b.body?.order_id === r0.body.order_id && r0b.body?.idempotent === true && (await orderCountForQuote(q0.quoteId)) === 1,
    JSON.stringify(r0b.body));

  // 3d. order line-item restriction (0028): manager cannot INSERT/UPDATE order_items directly
  const { data: q0ois } = await admin.from('order_items').select('id').eq('order_id', r0.body.order_id);
  const mgrInsOI = await mgrClient.from('order_items').insert({ order_id: r0.body.order_id, quote_version_item_id: v0items?.[0]?.id, description: 'injected', quantity: 1, unit_price: 1, amount: 1, service_category: 'digitizing' }).select('id');
  ok('manager cannot INSERT an Order Item directly (0028; only accept_quote/definer creates them)',
    !!mgrInsOI.error || (mgrInsOI.data && mgrInsOI.data.length === 0),
    mgrInsOI.error?.message || JSON.stringify(mgrInsOI.data));
  if (q0ois?.[0]) {
    const mgrUpdOI = await mgrClient.from('order_items').update({ unit_price: 0.01 }).eq('id', q0ois[0].id).select('id');
    ok('manager cannot UPDATE an Order Item directly (0028)',
      !!mgrUpdOI.error || (mgrUpdOI.data && mgrUpdOI.data.length === 0),
      mgrUpdOI.error?.message || JSON.stringify(mgrUpdOI.data));
  }
  ok('order line items still match the accepted version after blocked attempts',
    (await admin.from('order_items').select('id').eq('order_id', r0.body.order_id)).data.length === (v0items?.length ?? 0));

  // 4. expired quote cannot be accepted (409, no order)
  const r4 = await accept(q2.qr, subCookie);
  ok('expired quote cannot be accepted -> 409', r4.status === 409, 'status=' + r4.status + ' ' + JSON.stringify(r4.body));
  ok('expired accept created no order', (await orderCountForQuote(q2.quoteId)) === 0, 'count=' + (await orderCountForQuote(q2.quoteId)));

  // 5. concurrent acceptance -> exactly ONE order, both return it
  const [c1, c2] = await Promise.all([accept(q3.qr, subCookie), accept(q3.qr, subCookie)]);
  ok('concurrent accepts both 200', c1.status === 200 && c2.status === 200, `${c1.status}/${c2.status}`);
  ok('concurrent accepts return the same order_id', c1.body?.order_id === c2.body?.order_id, `${c1.body?.order_id} vs ${c2.body?.order_id}`);
  ok('concurrent acceptance created exactly ONE order', (await orderCountForQuote(q3.quoteId)) === 1, 'count=' + (await orderCountForQuote(q3.quoteId)));
  ok('concurrent: at least one response idempotent', (c1.body?.idempotent === true || c2.body?.idempotent === true),
    `idem1=${c1.body?.idempotent} idem2=${c2.body?.idempotent}`);

  // 5b. business verification gate: an unverified account cannot convert a quote;
  //     after admin verification the same quote converts and creates the Order.
  const unvUser = await mkUser('unverified');
  const unvClient = await signInClient(unvUser.email);
  const unvAcc = (await unvClient.rpc('create_customer_account', { p_name: TAG + ' Unverified' })).data;
  if (!unvAcc) throw new Error('unverified account create failed');
  const unvCookie = await login(unvUser.email);
  const qu = await makeQuote(unvAcc, unvUser.id, adminUser.id);
  const ru = await accept(qu.qr, unvCookie);
  ok('unverified account cannot accept (business verification gate)',
    ru.status !== 200 && (await orderCountForQuote(qu.quoteId)) === 0,
    `${ru.status} ${JSON.stringify(ru.body)} orders=${(await orderCountForQuote(qu.quoteId))}`);
  const { error: uverr } = await admin.from('customer_business_verifications').upsert(
    { account_id: unvAcc, status: 'verified', decided_by: adminUser.id, decided_at: new Date().toISOString() },
    { onConflict: 'account_id' },
  );
  if (uverr) throw new Error('verify unverified account failed: ' + uverr.message);
  const ru2 = await accept(qu.qr, unvCookie);
  ok('verified account accepts after verification -> 200 converted_to_order',
    ru2.status === 200 && ru2.body?.status === 'converted_to_order',
    `${ru2.status} ${JSON.stringify(ru2.body)}`);
  ok('verified account conversion created exactly ONE Order',
    (await orderCountForQuote(qu.quoteId)) === 1,
    'count=' + (await orderCountForQuote(qu.quoteId)));

  // 6. Order update restriction (0029): accepted commercial agreement immutable;
  //    operational status transitions preserved for manageable accounts.
  const O0 = r0.body.order_id;
  const { data: orig0 } = await admin.from('orders').select('total, quote_version_id, account_id, status').eq('id', O0).single();
  const { data: acc2 } = await admin.from('customer_accounts').insert({ name: TAG + ' Acct2' }).select('id').single();
  // Manager (manageable on acc) cannot change the commercial agreement
  const mgrUpdTotal = await mgrClient.from('orders').update({ total: Number(orig0.total) + 100 }).eq('id', O0).select('id');
  ok('manager cannot change an accepted Order total (0029)',
    !!mgrUpdTotal.error || (mgrUpdTotal.data && mgrUpdTotal.data.length === 0),
    mgrUpdTotal.error?.message || JSON.stringify(mgrUpdTotal.data));
  const mgrUpdV = await mgrClient.from('orders').update({ quote_version_id: q1.v1 }).eq('id', O0).select('id');
  ok('manager cannot change an accepted Order quote_version_id (0029)',
    !!mgrUpdV.error || (mgrUpdV.data && mgrUpdV.data.length === 0),
    mgrUpdV.error?.message || JSON.stringify(mgrUpdV.data));
  ok('quote_version_id denial is a privilege/immutability rejection, not a downstream FK',
    !mgrUpdV.error || !/foreign key/i.test(mgrUpdV.error.message),
    mgrUpdV.error?.message || 'no error');
  const mgrUpdA = await mgrClient.from('orders').update({ account_id: acc2.id }).eq('id', O0).select('id');
  ok('manager cannot change an accepted Order customer account (0029)',
    !!mgrUpdA.error || (mgrUpdA.data && mgrUpdA.data.length === 0),
    mgrUpdA.error?.message || JSON.stringify(mgrUpdA.data));
  ok('account_id denial is a privilege/immutability rejection, not a downstream FK',
    !mgrUpdA.error || !/foreign key/i.test(mgrUpdA.error.message),
    mgrUpdA.error?.message || 'no error');
  // Unauthorized user (other, not manageable on acc) cannot modify the Order (RLS policy)
  const otherUpd = await otherClient.from('orders').update({ status: 'completed' }).eq('id', O0).select('id');
  ok('unauthorized user cannot modify an Order (0029/RLS)',
    !!otherUpd.error || (otherUpd.data && otherUpd.data.length === 0),
    otherUpd.error?.message || JSON.stringify(otherUpd.data));
  // Legitimate operational update still works: Manager transitions status
  const mgrUpdStatus = await mgrClient.from('orders').update({ status: 'in_production' }).eq('id', O0).select('id, status, total');
  ok('manager can still perform a legitimate operational status transition (0029 preserves status updates)',
    !mgrUpdStatus.error && (mgrUpdStatus.data?.length === 1) && mgrUpdStatus.data[0].status === 'in_production',
    mgrUpdStatus.error?.message || JSON.stringify(mgrUpdStatus.data));
  // Commercial fields unchanged by the legit status update; items intact
  const { data: after0 } = await admin.from('orders').select('total, quote_version_id, account_id, status').eq('id', O0).single();
  ok('legit status update did not change commercial fields (total/version/account intact)',
    after0?.total === orig0.total && after0?.quote_version_id === orig0.quote_version_id && after0?.account_id === orig0.account_id && after0?.status === 'in_production',
    JSON.stringify(after0));
  ok('Order Items still match the accepted version after the status update',
    (await admin.from('order_items').select('id').eq('order_id', O0)).data.length === (v0items?.length ?? 0));
  ok('quote acceptance still created the correct Order (final re-check)',
    after0?.quote_version_id === q0.v1 && after0?.account_id === acc && Number(after0.total) === q0.total);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error('ERROR:', e.message);
  process.exit(1);
} finally {
  server.kill();
  try {
    const { data: accs } = await admin.from('customer_accounts').select('id').like('name', TAG + '%');
    if (accs?.length) {
      await admin.from('quote_requests').delete().in('account_id', accs.map(a => a.id));
      await admin.from('customer_accounts').delete().in('id', accs.map(a => a.id));
    }
  } catch {}
}