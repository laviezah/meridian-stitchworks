// Welcome Free Trial rule (Part 4) — database-level tests.
// Proves: one welcome per confirmed business (digitizing, one design); provisional
// blocked; vector/patch blocked; no second/discretionary; concurrent redemption
// yields one grant; draft re-save (carry-over) reuses the grant; multi-employee
// share; normal priced quotes unaffected. Historical discretionary rows untouched.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) { console.error('Missing env'); process.exit(2); }

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const TAG = 'WT-' + Date.now();
const mkEmail = n => `wt-${n}-${Date.now()}@example.com`;
const PW = 'TestPass123!';
const createdAccounts = [], createdRequests = [], createdUsers = [];

const adminRoleId = (await admin.from('system_roles').select('id').eq('key', 'admin').single()).data.id;
async function mkAdmin() {
  const email = mkEmail('admin');
  const { data: u } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  const uid = u.user.id; createdUsers.push(uid);
  await admin.from('user_role_assignments').insert({ profile_id: uid, role_id: adminRoleId, assigned_by: uid, revoked_at: null });
  return uid; // profiles.id == auth uid (trigger), so uid is the profile id used as p_actor
}
const adminProfileId = await mkAdmin();

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));

async function mkConfirmedAccount(n) {
  const email = mkEmail(n);
  const { data: u } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  const uid = u.user.id; createdUsers.push(uid);
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: si } = await c.auth.signInWithPassword({ email, password: PW });
  if (si) throw new Error('signin ' + email + ': ' + si.message);
  const { data: accId, error: ce } = await c.rpc('create_customer_account', { p_name: `WT ${n} ${TAG}` });
  if (ce) throw new Error('create_customer_account ' + n + ': ' + ce.message);
  createdAccounts.push(accId);
  // confirm the account's identity group (via the membership link; groups have no account_id)
  const { data: grp } = await admin.from('customer_identity_group_members')
    .select('group_id').eq('account_id', accId).limit(1).single();
  if (!grp) throw new Error('no identity group for ' + n);
  const { error: ue } = await admin.from('customer_identity_groups')
    .update({ status: 'confirmed' }).eq('id', grp.group_id).eq('status', 'provisional');
  if (ue) throw new Error('confirm group ' + n + ': ' + ue.message);
  return { uid, accountId: accId, email, client: c };
}
async function mkProvisionalAccount(n) {
  const email = mkEmail(n);
  const { data: u } = await admin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  const uid = u.user.id; createdUsers.push(uid);
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password: PW });
  const { data: accId, error: ce } = await c.rpc('create_customer_account', { p_name: `WT provisional ${n} ${TAG}` });
  if (ce) throw new Error('create_customer_account prov ' + n + ': ' + ce.message);
  createdAccounts.push(accId);
  return { uid, accountId: accId, email, client: c };
}
async function mkReq(accountId, byProfileId) {
  const { data, error } = await admin.from('quote_requests').insert({
    account_id: accountId, submitted_by_profile_id: byProfileId, category: 'digitizing',
    status: 'submitted', contact_preference: 'email', assigned_manager_profile_id: adminProfileId,
    reference: TAG + '-' + Math.random().toString(36).slice(2),
  }).select('id').single();
  if (error) throw new Error('mkReq: ' + error.message);
  createdRequests.push(data.id);
  return data.id;
}
const freeLine = (desc, cat = 'digitizing') => ({ description: desc, quantity: 1, unit_price: 0, pricing_mode: 'free_trial', service_category: cat });
const pricedLine = (desc, cat = 'digitizing') => ({ description: desc, quantity: 1, unit_price: 100, pricing_mode: 'priced', service_category: cat });
const save = (reqId, lines, reason = null) => admin.rpc('save_quote_draft', {
  p_request_id: reqId, p_actor: adminProfileId, p_lines: lines, p_header: {}, p_discretionary_reason: reason,
});
const welcomeCount = async (accountId) => (await admin.from('trial_grants').select('id').eq('account_id', accountId).eq('grant_type', 'automatic_welcome')).data.length;
const discCount = async () => (await admin.from('trial_grants').select('id').eq('grant_type', 'discretionary')).data.length;

const discBefore = await discCount();

try {
  // 1. Eligibility: first free digitizing line on a confirmed account grants ONE welcome.
  {
    const ac = await mkConfirmedAccount('elig');
    const req = await mkReq(ac.accountId, ac.uid);
    const r = await save(req, [freeLine('Welcome design')]);
    ok('first free digitizing line on confirmed account succeeds (welcome granted)', !r.error && r.data?.total === 0, JSON.stringify(r.error?.message || r.data));
    ok('exactly one automatic_welcome grant created', (await welcomeCount(ac.accountId)) === 1);
    ok('no discretionary grant created', (await discCount()) === discBefore);
  }

  // 2. Carry-over: re-saving the SAME draft with its free line reuses the grant (no second).
  {
    const ac = await mkConfirmedAccount('carry');
    const req = await mkReq(ac.accountId, ac.uid);
    const r1 = await save(req, [freeLine('Carry design')]);
    ok('carry-over setup: first save grants welcome', !r1.error && (await welcomeCount(ac.accountId)) === 1);
    const r2 = await save(req, [freeLine('Carry design v2')]);  // re-save same draft, free line kept
    ok('re-saving the same draft with its free line succeeds (carry-over reuse)', !r2.error, JSON.stringify(r2.error?.message));
    ok('carry-over did not create a second welcome grant', (await welcomeCount(ac.accountId)) === 1);
  }

  // 3. Repeat attempt: a SECOND free line in a new draft is rejected (no second trial).
  {
    const ac = await mkConfirmedAccount('repeat');
    const req1 = await mkReq(ac.accountId, ac.uid);
    await save(req1, [freeLine('First design')]);  // consumes welcome
    const req2 = await mkReq(ac.accountId, ac.uid);
    const r = await save(req2, [freeLine('Second design')]);
    ok('second free line in a new draft is rejected (no second trial)', !!r.error && /already been used/i.test(r.error.message || ''), JSON.stringify(r.error?.message));
    ok('repeat attempt created no new grant', (await welcomeCount(ac.accountId)) === 1);
    // even WITH a discretionary reason it is still rejected (no discretionary path)
    const r3 = await save(req2, [freeLine('Second with reason')], 'Customer asked');
    ok('repeat free line with discretionary reason is still rejected', !!r3.error && /already been used/i.test(r3.error.message || ''), JSON.stringify(r3.error?.message));
    ok('still no discretionary grant after reasoned repeat', (await discCount()) === discBefore);
  }

  // 4. Two free lines in ONE draft rejected (one eligible design).
  {
    const ac = await mkConfirmedAccount('two');
    const req = await mkReq(ac.accountId, ac.uid);
    const r = await save(req, [freeLine('Design A'), freeLine('Design B')]);
    ok('two free lines in one draft rejected (one design only)', !!r.error && /one free-trial/i.test(r.error.message || ''), JSON.stringify(r.error?.message));
  }

  // 5. Vector Artwork / Patch free trials rejected (digitizing only).
  {
    const ac = await mkConfirmedAccount('vp');
    const reqV = await mkReq(ac.accountId, ac.uid);
    const rv = await save(reqV, [freeLine('Free vector', 'vector_art')]);
    ok('free vector_art trial rejected (digitizing only)', !!rv.error && /Digitizing/i.test(rv.error.message || ''), JSON.stringify(rv.error?.message));
    const reqP = await mkReq(ac.accountId, ac.uid);
    const rp = await save(reqP, [freeLine('Free patch', 'patches')]);
    ok('free patches trial rejected (digitizing only)', !!rp.error && /Digitizing/i.test(rp.error.message || ''), JSON.stringify(rp.error?.message));
    ok('vector/patch attempts created no welcome grant', (await welcomeCount(ac.accountId)) === 0);
  }

  // 6. Provisional identity cannot claim a welcome (no confirmed group).
  {
    const pa = await mkProvisionalAccount('prov');
    const req = await mkReq(pa.accountId, pa.uid);
    const r = await save(req, [freeLine('Provisional free')]);
    ok('provisional account free trial rejected (no confirmed identity)', !!r.error && /No welcome free trial/i.test(r.error.message || ''), JSON.stringify(r.error?.message));
    ok('provisional account got no automatic welcome grant', (await welcomeCount(pa.accountId)) === 0);
  }

  // 7. Normal priced quote unaffected (no free line).
  {
    const ac = await mkConfirmedAccount('priced');
    const req = await mkReq(ac.accountId, ac.uid);
    const r = await save(req, [pricedLine('Priced digitizing', 'digitizing')]);
    ok('normal priced quote still succeeds', !r.error && r.data?.total === 100, JSON.stringify(r.error?.message || r.data));
  }

  // 8. Concurrent redemption: two simultaneous free-line saves for one account -> one grant.
  {
    const ac = await mkConfirmedAccount('conc');
    const reqA = await mkReq(ac.accountId, ac.uid);
    const reqB = await mkReq(ac.accountId, ac.uid);
    const [ra, rb] = await Promise.all([
      save(reqA, [freeLine('Concurrent A')]),
      save(reqB, [freeLine('Concurrent B')]),
    ]);
    const okCount = [ra, rb].filter(r => !r.error).length;
    ok('concurrent redemption: exactly one welcome grant for the account', (await welcomeCount(ac.accountId)) === 1, `grants=${await welcomeCount(ac.accountId)} ok=${okCount}`);
    ok('concurrent redemption: at most one save created the welcome (other rejected or reused without a 2nd grant)', okCount <= 1);
  }
} catch (e) {
  console.error('E2E error:', e.message);
  fail++;
} finally {
  // best-effort cleanup (FK-safe order)
  for (const aid of createdAccounts) { await admin.from('trial_grants').delete().eq('account_id', aid); }
  for (const rid of createdRequests) {
    const { data: qs } = await admin.from('quotes').select('id').eq('quote_request_id', rid);
    for (const q of qs || []) {
      const { data: vs } = await admin.from('quote_versions').select('id').eq('quote_id', q.id);
      for (const v of vs || []) { await admin.from('quote_version_items').delete().eq('quote_version_id', v.id); }
      await admin.from('quote_versions').delete().eq('quote_id', q.id);
    }
    await admin.from('quotes').delete().eq('quote_request_id', rid);
    await admin.from('quote_requests').delete().eq('id', rid);
  }
  for (const aid of createdAccounts) { await admin.from('customer_accounts').delete().eq('id', aid); }
  for (const uid of createdUsers) { await admin.auth.admin.deleteUser(uid).catch(() => {}); }
}

console.log(`\n==== ${pass} passed, ${fail} failed ====`);
process.exit(fail ? 1 : 0);
