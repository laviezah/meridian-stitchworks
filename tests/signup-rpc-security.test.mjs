// Focused security tests for create_customer_account_at_signup (Part 1).
//
// Proves:
//   1. anon CANNOT execute the provisioning RPC (unprivileged EXECUTE removed).
//   2. An authenticated customer cannot execute it with an ARBITRARY user_id
//      (the original vector: any logged-in user provisioning an account for
//      anyone else) — denied, and no account is created.
//   3. The trusted server-side path (service_role, what the signup route uses)
//      CAN still provision a valid new user.
//   4. service_role rejects a non-existent Auth user (validation).
//   5. service_role rejects a user with no profile (validation).
//   6. Provisioning is idempotent per user (no duplicate accounts on repeat).
//
// Runs against the isolated test/dev Supabase project. No production changes.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;

if (!URL || !ANON || !SVC) {
  console.error('Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY');
  process.exit(2);
}

const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, x));

const TAG = 'SECRPC-' + Date.now();
const mkEmail = n => `secrpc-${n}-${Date.now()}@example.com`;
const mkUser = async (n) => {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return data.user.id;
};
const asUser = async (email) => {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (error) throw new Error('signin ' + email + ': ' + error.message);
  return c;
};
const isPermDenied = (e) => !!e && (e.code === '42501' || /permission denied/i.test(e.message || ''));
const countOwners = async (uid) => {
  const { data, error } = await admin.from('customer_account_memberships').select('id').eq('profile_id', uid).eq('role', 'owner');
  if (error) throw new Error('count owners: ' + error.message);
  return data.length;
};

const createdUsers = [];
const createdAccounts = [];

try {
  // 1. anon cannot execute the provisioning RPC at all.
  {
    const uid = await mkUser('anon-target'); createdUsers.push(uid);
    const { data, error } = await anon.rpc('create_customer_account_at_signup', {
      p_user_id: uid, p_company_name: 'Anon Attack', p_user_email: 'anon@example.com',
    });
    ok('anon cannot execute create_customer_account_at_signup (permission denied)', isPermDenied(error), JSON.stringify(error?.message || error?.code));
    ok('anon denial created no account for target', (await countOwners(uid)) === 0);
  }

  // 2. authenticated customer cannot execute with an ARBITRARY user_id (original vector).
  {
    const attackerEmail = mkEmail('attacker');
    const { data: a } = await admin.auth.admin.createUser({ email: attackerEmail, password: 'TestPass123!', email_confirm: true });
    const attackerUid = a.user.id; createdUsers.push(attackerUid);
    const victimUid = await mkUser('victim'); createdUsers.push(victimUid);
    const attacker = await asUser(attackerEmail);
    // Attacker passes the VICTIM's id (arbitrary/provisioning-for-someone-else).
    const { data, error } = await attacker.rpc('create_customer_account_at_signup', {
      p_user_id: victimUid, p_company_name: 'Attacker Provisioned', p_user_email: 'victim@example.com',
    });
    ok('authenticated customer cannot provision an account for an arbitrary user_id (permission denied)', isPermDenied(error), JSON.stringify(error?.message || error?.code));
    ok('authenticated denial created no account for the victim', (await countOwners(victimUid)) === 0);
    ok('authenticated denial returned no account id', data == null);
  }

  // 3. trusted service_role path still provisions a valid new user.
  {
    const uid = await mkUser('happy'); createdUsers.push(uid);
    const { data, error } = await admin.rpc('create_customer_account_at_signup', {
      p_user_id: uid, p_company_name: 'Happy Customer ' + TAG, p_user_email: 'happy@example.com',
    });
    ok('service_role can provision a valid new user (trusted path works)', !error && !!data, JSON.stringify(error?.message || error?.code));
    if (data) createdAccounts.push(data);
    ok('provisioned account has an owner membership for the user', data ? (await countOwners(uid)) === 1 : false);
  }

  // 4. service_role rejects a non-existent Auth user (validation).
  {
    const { data, error } = await admin.rpc('create_customer_account_at_signup', {
      p_user_id: '00000000-0000-0000-0000-000000000000', p_company_name: 'Ghost', p_user_email: 'ghost@example.com',
    });
    ok('service_role rejects a non-existent Auth user (auth user not found)', !!error && /auth user not found/i.test(error.message || ''), JSON.stringify(error?.message));
  }

  // 5. service_role rejects a user with no profile (validation).
  {
    const uid = await mkUser('noprofile'); createdUsers.push(uid);
    const { error: delErr } = await admin.from('profiles').delete().eq('id', uid);
    ok('setup: removed profile for no-profile test', !delErr, delErr?.message);
    const { data, error } = await admin.rpc('create_customer_account_at_signup', {
      p_user_id: uid, p_company_name: 'No Profile', p_user_email: 'np@example.com',
    });
    ok('service_role rejects a user with no profile (profile not found)', !!error && /profile not found/i.test(error.message || ''), JSON.stringify(error?.message));
  }

  // 6. provisioning is idempotent per user (no duplicate accounts on repeat).
  {
    const uid = await mkUser('idem'); createdUsers.push(uid);
    const args = { p_user_id: uid, p_company_name: 'Idem Customer ' + TAG, p_user_email: 'idem@example.com' };
    const r1 = await admin.rpc('create_customer_account_at_signup', args);
    const r2 = await admin.rpc('create_customer_account_at_signup', args);
    ok('idempotent: second call returns the same account id', !r1.error && !r2.error && r1.data === r2.data, `r1=${r1.data} r2=${r2.data}`);
    ok('idempotent: only one owner membership after repeat', (await countOwners(uid)) === 1);
    if (r1.data) createdAccounts.push(r1.data);
  }
} catch (e) {
  console.error('E2E error:', e.message);
  fail++;
} finally {
  // cleanup: remove created accounts and users
  for (const aid of createdAccounts) { await admin.from('customer_accounts').delete().eq('id', aid); }
  for (const uid of createdUsers) { await admin.auth.admin.deleteUser(uid).catch(() => {}); }
}

console.log(`\n==== ${pass} passed, ${fail} failed ====`);
process.exit(fail ? 1 : 0);
