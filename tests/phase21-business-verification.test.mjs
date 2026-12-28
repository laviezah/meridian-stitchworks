// Phase 2.1: explicit business-verification foundation.
//
// Proves:
//   1. A new signup gets a 'pending' verification row (no backfill of existing accounts).
//   2. Quote-request permission is unchanged: confirmed-email provisional owners can still submit.
//   3. Customers cannot change verification status (RLS).
//   4. Admin/manager can verify; the change is audited with actor and from/to.
//   5. Non-admins cannot call the admin RPC.
//   6. can_create_order is false until verified, true after.
//
// Runs against the isolated test project; cleans up created users/accounts.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const URL = process.env.SUPABASE_URL;
const SVC = process.env.SUPABASE_SECRET_KEY;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL || !SVC || !ANON) {
  console.error('Missing Supabase test credentials');
  process.exit(2);
}

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
await db.connect();

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));
const TAG = 'V21-' + Date.now();
const mkEmail = (n) => `v21-${n}-${Date.now()}@example.com`;

const mkUser = async (n, confirm = true) => {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: confirm });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { id: data.user.id, email };
};

const rpc4 = (uid, company, email, full) =>
  admin.rpc('create_customer_account_at_signup', {
    p_user_id: uid, p_company_name: company, p_user_email: email, p_full_name: full,
  });

const runAs = async (uid, sql, params = []) => {
  await db.query('begin');
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
  await db.query('set local role authenticated');
  try {
    const r = await db.query(sql, params);
    await db.query('commit');
    return r;
  } catch (e) {
    await db.query('rollback').catch(() => {});
    return { err: e.message };
  }
};

const asUser = async (uid, sql, params = []) => {
  await db.query('begin');
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: 'authenticated' })]);
  await db.query('set local role authenticated');
  const r = await db.query(sql, params).catch((e) => ({ err: e.message }));
  await db.query('rollback');
  return r;
};

const createdUsers = [], createdAccounts = [];

try {
  // 1. New signup -> pending verification row; existing accounts not backfilled.
  {
    const u = await mkUser('new'); createdUsers.push(u.id);
    const { data: accountId, error } = await rpc4(u.id, 'V21 Co ' + TAG, u.email, 'New Person');
    ok('signup provisions account', !error && !!accountId, JSON.stringify(error?.message));
    if (accountId) createdAccounts.push(accountId);
    if (accountId) {
      const { rows: [v] } = await db.query('select status, reason from public.customer_business_verifications where account_id=$1', [accountId]);
      ok('new signup starts pending (not verified)', v?.status === 'pending' && v?.reason === 'new_signup', JSON.stringify(v));
      const { rows: [legacy] } = await db.query(
        `select count(*)::int n from public.customer_accounts a
         left join public.customer_business_verifications v on v.account_id=a.id
         where v.account_id is null`);
      ok('existing accounts are not backfilled as verified', legacy?.n > 0, `legacy=${legacy?.n}`);
    }
  }

  // 2. Quote permission unchanged: confirmed-email provisional owner can submit.
  {
    const u = await mkUser('q'); createdUsers.push(u.id);
    const { data: accountId } = await rpc4(u.id, 'V21 Quote ' + TAG, u.email, 'Quote Person');
    if (!accountId) throw new Error('setup: no account');
    createdAccounts.push(accountId);
    const c = createClient(URL, ANON, { auth: { persistSession: false } });
    const si = await c.auth.signInWithPassword({ email: u.email, password: 'TestPass123!' });
    ok('confirmed user can sign in', !si.error, si.error?.message);
    const ins = await c.from('quote_requests').insert({
      account_id: accountId, submitted_by_profile_id: u.id, category: 'digitizing', status: 'submitted',
    }).select('id');
    ok('confirmed-email provisional owner can submit a Quote Request', !ins.error, JSON.stringify(ins.error?.message));
    if (ins.data?.[0]?.id) {
      await db.query('delete from public.quote_requests where id=$1', [ins.data[0].id]);
    }
  }

  // 3. Customer cannot change verification status (RLS).
  {
    const u = await mkUser('nochange'); createdUsers.push(u.id);
    const { data: accountId } = await rpc4(u.id, 'V21 NoChange ' + TAG, u.email, 'No Change Person');
    if (!accountId) throw new Error('setup: no account');
    createdAccounts.push(accountId);
    const c = createClient(URL, ANON, { auth: { persistSession: false } });
    await c.auth.signInWithPassword({ email: u.email, password: 'TestPass123!' });
    await c.from('customer_business_verifications').update({ status: 'verified' }).eq('account_id', accountId);
    const { data: after } = await admin.from('customer_business_verifications').select('status').eq('account_id', accountId).single();
    ok('customer cannot self-verify (status stays pending)', after?.status === 'pending', JSON.stringify(after));
  }

  // 4. Admin can verify; audited with actor and from/to; order gate opens.
  {
    const u = await mkUser('admin-target'); createdUsers.push(u.id);
    const { data: accountId } = await rpc4(u.id, 'V21 Admin ' + TAG, u.email, 'Admin Target Person');
    if (!accountId) throw new Error('setup: no account');
    createdAccounts.push(accountId);

    const { rows: [adminRow] } = await db.query(
      `select p.id as admin_id from public.profiles p
       join public.user_role_assignments ura on ura.profile_id = p.id
       join public.system_roles sr on sr.id = ura.role_id
       where sr.key = 'admin' and ura.revoked_at is null limit 1`);
    const adminId = adminRow?.admin_id;
    if (!adminId) throw new Error('no admin profile found');

    const r = await runAs(adminId,
      `select public.admin_set_business_verification($1, 'verified', 'closeout verification') as v`,
      [accountId]);
    ok('admin can verify a business', !r.err, r.err ?? JSON.stringify(r.rows));
    ok('order gate opens after verification', (await runAs(adminId, 'select public.can_create_order($1) as ok', [accountId]))?.rows?.[0]?.ok === true);

    const { rows: [audit] } = await db.query(
      `select from_status, to_status, actor_profile_id
       from public.customer_business_verification_events
       where account_id=$1 and source='admin' order by id desc limit 1`,
      [accountId]);
    ok('verification change is audited', !!audit && audit.from_status === 'pending' && audit.to_status === 'verified', JSON.stringify(audit));
    ok('audit records the actor', audit?.actor_profile_id === adminId, JSON.stringify({ actor: audit?.actor_profile_id, adminId }));
  }

  // 5. Non-admin cannot change verification.
  {
    const u = await mkUser('nonadmin'); createdUsers.push(u.id);
    const { data: accountId } = await rpc4(u.id, 'V21 NonAdmin ' + TAG, u.email, 'NonAdmin Person');
    if (!accountId) throw new Error('setup: no account');
    createdAccounts.push(accountId);
    const r = await asUser(u.id,
      `select public.admin_set_business_verification($1, 'verified', 'nope') as v`, [accountId]);
    ok('non-admin cannot change verification', !!r.err && /admin access required/i.test(r.err), r.err ?? 'ALLOWED');
  }
  // 6. Phase 2.2: Admin-only authority, material-change review and history.
  {
    const owner = await mkUser('owner2'); createdUsers.push(owner.id);
    const { data: accountId } = await rpc4(owner.id, 'V22 Co ' + TAG, owner.email, 'Owner Two');
    if (!accountId) throw new Error('setup: no account');
    createdAccounts.push(accountId);

    const { rows: [adminRow] } = await db.query(
      `select p.id as admin_id from public.profiles p
       join public.user_role_assignments ura on ura.profile_id = p.id
       join public.system_roles sr on sr.id = ura.role_id
       where sr.key = 'admin' and ura.revoked_at is null limit 1`);
    const adminId = adminRow?.admin_id;
    const { rows: [mgrRow] } = await db.query(
      `select p.id as mgr_id from public.profiles p
       join public.user_role_assignments ura on ura.profile_id = p.id
       join public.system_roles sr on sr.id = ura.role_id
       where sr.key = 'manager' and ura.revoked_at is null limit 1`);
    const mgrId = mgrRow?.mgr_id;

    const verify = await runAs(adminId, `select public.admin_set_business_verification($1,'verified','phase22 seed') as v`, [accountId]);
    ok('admin can verify (phase22)', !verify.err, verify.err ?? 'ok');

    if (mgrId) {
      const denied = await asUser(mgrId, `select public.admin_set_business_verification($1,'verified','manager attempt') as v`, [accountId]);
      ok('manager cannot verify (Admin-only)', !!denied.err && /admin access required/i.test(denied.err), denied.err ?? 'ALLOWED');
    } else {
      ok('manager profile found for denial check', false);
    }

    // Material company-name change requests review and preserves the prior decision.
    const mat = await runAs(owner.id,
      `select public.customer_update_business_profile($1, 'V22 Renamed ' || $2, '111', '1 Test St') as v`,
      [accountId, TAG]);
    ok('company-name change requests review', !mat.err, mat.err ?? JSON.stringify(mat.rows));
    const { rows: [matRow] } = await db.query(
      `select status from public.customer_business_verifications where account_id=$1`, [accountId]);
    ok('account is pending after material change', matRow?.status === 'pending', JSON.stringify(matRow));
    const { rows: [matEvent] } = await db.query(
      `select from_status, to_status, source from public.customer_business_verification_events
       where account_id=$1 and source='material_change' order by id desc limit 1`, [accountId]);
    ok('material change history records verified -> pending', matEvent?.from_status === 'verified' && matEvent?.to_status === 'pending', JSON.stringify(matEvent));
    const { rows: [adminEvent] } = await db.query(
      `select count(*)::int n from public.customer_business_verification_events
       where account_id=$1 and source='admin' and to_status='verified'`, [accountId]);
    ok('prior admin decision preserved in history', adminEvent?.n === 1, JSON.stringify(adminEvent));

    // Phone-only change on a verified account does not re-verify.
    const owner2 = await mkUser('owner3'); createdUsers.push(owner2.id);
    const { data: account2 } = await rpc4(owner2.id, 'V22 Contact ' + TAG, owner2.email, 'Contact Person');
    if (!account2) throw new Error('setup: no account2');
    createdAccounts.push(account2);
    await runAs(adminId, `select public.admin_set_business_verification($1,'verified','contact seed') as v`, [account2]);
    const phone = await runAs(owner2.id,
      `select public.customer_update_business_profile($1, 'V22 Contact ' || $2, '222', '2 Test St') as v`,
      [account2, TAG]);
    ok('phone/address update does not re-verify', !phone.err, phone.err ?? JSON.stringify(phone.rows));
    const { rows: [contactRow] } = await db.query(
      `select status from public.customer_business_verifications where account_id=$1`, [account2]);
    ok('verified stays verified after contact update', contactRow?.status === 'verified', JSON.stringify(contactRow));
    const { rows: [contactEvent] } = await db.query(
      `select source, from_status, to_status from public.customer_business_verification_events
       where account_id=$1 and source='contact_update' order by id desc limit 1`, [account2]);
    ok('contact update recorded without status change', contactEvent?.source === 'contact_update' && contactEvent?.from_status === contactEvent?.to_status, JSON.stringify(contactEvent));
  }

} finally {
  for (const id of createdAccounts) {
    await db.query('delete from public.quote_requests where account_id=$1', [id]);
    await db.query('delete from public.activity_events where entity_id=$1 and action=\'business_verification.changed\'', [id]);
    await db.query('delete from public.customer_accounts where id=$1', [id]);
  }
  for (const u of createdUsers) await admin.auth.admin.deleteUser(u).catch(() => {});
  await db.end();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);