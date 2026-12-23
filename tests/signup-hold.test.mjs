// Integration tests for the 0035 duplicate-business signup hold + Admin resolution.
//
// Proves (against the isolated test/dev Supabase project):
//   1. unique business -> account created (id + owner membership + signal with
//      email_hash + provisional identity group).
//   2. duplicate business_name -> HELD: RPC returns NULL (no error), NO account/
//      owner/signal for the held user, a pending hold row with the matched account
//      + reason, and an identity.duplicate_hold audit event.
//   3. domain-only match (different name AND different email, same domain) is NOT
//      held -> new account (email_domain alone is not sufficient to hold).
//   4. retry while pending -> still held, only ONE pending hold row.
//   5. resolve 'link' -> held user added to the matched account, hold resolved_linked.
//   6. resolve 'approve_new' -> new account provisioned for the held user, hold resolved_new.
//   7. resolve by a non-admin (anon) -> denied (42501), hold stays pending.
//
// No production changes. Cleans up created users/accounts/holds.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const SVC = process.env.SUPABASE_SECRET_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL || !SVC || !ANON) {
  console.error('Missing SUPABASE_URL / SUPABASE_SECRET_KEY / SUPABASE_PUBLISHABLE_KEY');
  process.exit(2);
}

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));
const TAG = 'HOLD-' + Date.now();
const mkEmail = n => `hold-${n}-${Date.now()}@example.com`;
const mkUser = async (n) => {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return data.user.id;
};
const rpc = (uid, name, email) => admin.rpc('create_customer_account_at_signup', { p_user_id: uid, p_company_name: name, p_user_email: email });
const countOwners = async (uid) => (await admin.from('customer_account_memberships').select('id').eq('profile_id', uid).eq('role', 'owner')).data?.length ?? 0;

const createdUsers = [], createdAccounts = [], holdIds = [];

try {
  // 1. unique business -> account created with email_hash + owner + provisional group
  {
    const uid = await mkUser('unique'); createdUsers.push(uid);
    const name = 'Unique Co ' + TAG;
    const email = mkEmail('unique');
    const { data: accountId, error } = await rpc(uid, name, email);
    ok('unique signup provisions an account (returns id)', !error && !!accountId, JSON.stringify(error?.message));
    if (accountId) createdAccounts.push(accountId);
    ok('unique: one owner membership', (await countOwners(uid)) === 1);
    const sig = (await admin.from('customer_identity_signals').select('email_hash,business_name').eq('account_id', accountId).single()).data;
    ok('unique: email_hash populated on signal', !!sig?.email_hash, JSON.stringify(sig));
    ok('unique: provisional identity group created',
      (await admin.from('customer_identity_groups').select('id').eq('label', name).eq('status', 'provisional')).data?.length === 1);
  }

  // 2. duplicate business_name -> HELD (no account/owner/signal), hold + audit
  let holdDupId = null;
  {
    const u1 = await mkUser('dup1'); createdUsers.push(u1);
    const u2 = await mkUser('dup2'); createdUsers.push(u2);
    const name = 'Dup Biz ' + TAG;
    const r1 = await rpc(u1, name, mkEmail('dup1'));
    ok('dup setup: first account created', !r1.error && !!r1.data, JSON.stringify(r1.error?.message));
    if (r1.data) createdAccounts.push(r1.data);
    const r2 = await rpc(u2, name, mkEmail('dup2'));
    ok('duplicate business_name is HELD (RPC NULL, no error)', !r2.error && r2.data === null, `data=${r2.data} err=${r2.error?.message}`);
    ok('duplicate: no account for the held user', (await countOwners(u2)) === 0);
    const { data: hold } = await admin.from('customer_signup_holds').select('*').eq('user_id', u2).eq('status', 'pending').limit(1).single();
    ok('duplicate: pending hold row with matched account', !!hold && hold.matched_account_id === r1.data, JSON.stringify(hold));
    ok('duplicate: reason = duplicate_business_name', hold?.reason === 'duplicate_business_name', hold?.reason);
    ok('duplicate: matched_group_id resolved', !!hold?.matched_group_id, JSON.stringify(hold?.matched_group_id));
    const { data: audit } = await admin.from('activity_events').select('action').eq('action', 'identity.duplicate_hold').eq('entity_id', hold?.id).limit(1).single();
    ok('duplicate: audit event identity.duplicate_hold recorded', !!audit, JSON.stringify(audit));
    if (hold) holdDupId = hold.id;
  }

  // 3. domain-only (different name AND different email, same domain) -> NOT held
  {
    const u3 = await mkUser('dom1'); createdUsers.push(u3);
    const u4 = await mkUser('dom2'); createdUsers.push(u4);
    const dom = `domonly-${TAG}.example.com`;
    const r3 = await rpc(u3, 'Dom Only One ' + TAG, `a@${dom}`);
    ok('domain-only setup: first account created', !r3.error && !!r3.data, JSON.stringify(r3.error?.message));
    if (r3.data) createdAccounts.push(r3.data);
    const r4 = await rpc(u4, 'Dom Only Two ' + TAG, `b@${dom}`);
    ok('domain-only (different name/email) NOT held -> new account', !r4.error && !!r4.data, `data=${r4.data} err=${r4.error?.message}`);
    if (r4.data) createdAccounts.push(r4.data);
  }

  // 4. retry while pending -> still held, only ONE pending hold row
  let holdRetryId = null;
  {
    const u5 = await mkUser('retry'); createdUsers.push(u5);
    const u6 = await mkUser('retry2'); createdUsers.push(u6);
    const name = 'Retry Dup ' + TAG;
    const r1 = await rpc(u5, name, mkEmail('retry'));
    ok('retry setup: first account created', !r1.error && !!r1.data, JSON.stringify(r1.error?.message));
    if (r1.data) createdAccounts.push(r1.data);
    const h1 = await rpc(u6, name, mkEmail('retry2'));
    const h2 = await rpc(u6, name, mkEmail('retry2'));
    ok('retry while pending -> held (NULL, no error) both times', !h1.error && h1.data === null && !h2.error && h2.data === null, `h1=${h1.data} h2=${h2.data}`);
    const { data: holds } = await admin.from('customer_signup_holds').select('id').eq('user_id', u6).eq('status', 'pending');
    ok('retry: only one pending hold row', (holds?.length ?? 0) === 1, `count=${holds?.length}`);
    if (holds?.[0]) holdRetryId = holds[0].id;
  }

  // 5. resolve 'link' -> held user added to matched account, hold resolved_linked
  if (holdDupId) {
    // find the held user for holdDupId (u2 from test 2) — re-query by hold
    const { data: hold } = await admin.from('customer_signup_holds').select('user_id,matched_account_id').eq('id', holdDupId).single();
    const res = await admin.rpc('resolve_signup_hold', { p_hold_id: holdDupId, p_decision: 'link', p_target_account_id: hold.matched_account_id });
    ok('resolve link -> returns linked', !res.error && res.data === 'linked', JSON.stringify(res.error?.message));
    ok('resolve link: held user is an admin of the target account',
      (await admin.from('customer_account_memberships').select('id').eq('account_id', hold.matched_account_id).eq('profile_id', hold.user_id).eq('role','admin')).data?.length === 1);
    const { data: h2 } = await admin.from('customer_signup_holds').select('status').eq('id', holdDupId).single();
    ok('resolve link: hold status = resolved_linked', h2?.status === 'resolved_linked', h2?.status);
    const { data: audit } = await admin.from('activity_events').select('action').eq('action','identity.hold_resolved_linked').eq('entity_id', holdDupId).limit(1).single();
    ok('resolve link: audit identity.hold_resolved_linked recorded', !!audit, JSON.stringify(audit));
  }

  // 6. resolve 'approve_new' -> new account for held user, hold resolved_new
  if (holdRetryId) {
    const { data: hold } = await admin.from('customer_signup_holds').select('user_id').eq('id', holdRetryId).single();
    const res = await admin.rpc('resolve_signup_hold', { p_hold_id: holdRetryId, p_decision: 'approve_new' });
    ok('resolve approve_new -> returns new', !res.error && res.data === 'new', JSON.stringify(res.error?.message));
    const { data: h2 } = await admin.from('customer_signup_holds').select('status').eq('id', holdRetryId).single();
    ok('resolve approve_new: hold status = resolved_new', h2?.status === 'resolved_new', h2?.status);
    ok('resolve approve_new: held user now has an owner account', (await countOwners(hold.user_id)) === 1);
    const { data: audit } = await admin.from('activity_events').select('action').eq('action','identity.hold_resolved_new').eq('entity_id', holdRetryId).limit(1).single();
    ok('resolve approve_new: audit identity.hold_resolved_new recorded', !!audit, JSON.stringify(audit));
  }

  // 7. resolve by non-admin (anon) -> denied (42501), hold stays pending
  {
    const u7 = await mkUser('deny'); createdUsers.push(u7);
    const u8 = await mkUser('deny2'); createdUsers.push(u8);
    const name = 'Deny Dup ' + TAG;
    const r1 = await rpc(u8, name, mkEmail('deny2'));
    if (r1.data) createdAccounts.push(r1.data);
    const { data: hold } = await admin.from('customer_signup_holds').select('id').eq('user_id', u7).limit(1).single();
    // create a hold for u7 by signing up with the same name as u8's account
    const r2 = await rpc(u7, name, mkEmail('deny'));
    ok('deny setup: second signup held', !r2.error && r2.data === null, `data=${r2.data} err=${r2.error?.message}`);
    const { data: hold2 } = await admin.from('customer_signup_holds').select('id').eq('user_id', u7).eq('status','pending').limit(1).single();
    if (hold2) holdIds.push(hold2.id);
    const res = await anon.rpc('resolve_signup_hold', { p_hold_id: hold2?.id, p_decision: 'link', p_target_account_id: r1.data });
    ok('resolve by anon is DENIED (any error = cannot resolve)', !!res.error, JSON.stringify(res.error?.message));
    const { data: h3 } = await admin.from('customer_signup_holds').select('status').eq('id', hold2?.id).single();
    ok('deny: hold stays pending', h3?.status === 'pending', h3?.status);
  }
} catch (e) {
  console.error('E2E error:', e.message);
  fail++;
} finally {
  for (const id of holdIds) { try { await admin.from('customer_signup_holds').delete().eq('id', id); } catch {} }
  for (const aid of createdAccounts) { try { await admin.from('customer_accounts').delete().eq('id', aid); } catch {} }
  for (const uid of createdUsers) { try { await admin.auth.admin.deleteUser(uid); } catch {} }
}

console.log(`\n==== ${pass} passed, ${fail} failed ====`);
process.exit(fail ? 1 : 0);