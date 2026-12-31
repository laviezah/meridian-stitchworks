// Q9 primary staff-role integrity regression. Isolated TEST project only.
import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const poolUrl = process.env.SUPABASE_SESSION_POOL_URL;
if (!poolUrl) throw new Error('SUPABASE_SESSION_POOL_URL is required.');

const tag = 'primary-role-' + crypto.randomUUID().slice(0, 8);
const createdUsers = [];
const createdAccounts = [];
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  const ok = condition === true;
  if (ok) passed++;
  else failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
}

async function roleId(key) {
  const { data, error } = await admin.from('system_roles').select('id').eq('key', key).single();
  if (error || !data?.id) throw new Error('Missing system role ' + key + ': ' + (error?.message ?? 'no id'));
  return data.id;
}

async function makeUser(label) {
  const email = label + '-' + tag + '@example.com';
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'RoleCheck-2026!',
    email_confirm: true,
    user_metadata: { full_name: label, identity_kind: 'customer' },
  });
  if (error || !data?.user?.id) throw new Error('Test identity creation failed: ' + (error?.message ?? 'no id'));
  const user = { id: data.user.id, email };
  createdUsers.push(user);
  for (let attempt = 0; attempt < 20; attempt++) {
    const result = await admin.from('profiles').select('id').eq('id', user.id).maybeSingle();
    if (result.data) return user;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Auth profile trigger did not create the profile for ' + label);
}

async function addRole(profileId, key) {
  return admin.from('user_role_assignments').insert({
    profile_id: profileId,
    role_id: await roleId(key),
  }).select('id');
}

async function activeRoles(profileId) {
  const { data, error } = await admin.from('user_role_assignments')
    .select('system_roles!inner(key)').eq('profile_id', profileId).is('revoked_at', null);
  if (error) throw new Error('Read active roles: ' + error.message);
  return (data ?? []).map((row) => Array.isArray(row.system_roles)
    ? row.system_roles[0]?.key : row.system_roles?.key).filter(Boolean).sort();
}

async function staffProfileCount(profileId) {
  const { count, error } = await admin.from('staff_profiles')
    .select('id', { count: 'exact', head: true }).eq('profile_id', profileId);
  if (error) throw new Error('Read staff profile: ' + error.message);
  return count ?? 0;
}

async function main() {
  const managerRole = await roleId('manager');
  const leaderRole = await roleId('leader');
  const lifecycleUser = await makeUser('role-lifecycle');

  const firstGrant = await addRole(lifecycleUser.id, 'manager');
  check('first primary-role grant succeeds', !firstGrant.error, firstGrant.error?.message);
  const profile = await admin.from('profiles').select('identity_kind').eq('id', lifecycleUser.id).single();
  check('first role promotes server-owned identity to staff', profile.data?.identity_kind === 'staff');
  check('first role creates exactly one staff profile', await staffProfileCount(lifecycleUser.id) === 1);

  const secondGrant = await addRole(lifecycleUser.id, 'leader');
  check('second active primary role is denied', secondGrant.error?.code === '23505', secondGrant.error?.code ?? secondGrant.error?.message ?? 'unexpected success');
  check('denied grant leaves the original role unchanged', JSON.stringify(await activeRoles(lifecycleUser.id)) === JSON.stringify(['manager']));

  const revoked = await admin.from('user_role_assignments').update({ revoked_at: new Date().toISOString() })
    .eq('profile_id', lifecycleUser.id).eq('role_id', managerRole).is('revoked_at', null).select('id');
  check('role revocation succeeds', !revoked.error && (revoked.data?.length ?? 0) === 1, revoked.error?.message);

  const leaderGrant = await addRole(lifecycleUser.id, 'leader');
  check('new primary role succeeds after old role is revoked', !leaderGrant.error, leaderGrant.error?.message);
  const history = await admin.from('user_role_assignments').select('id')
    .eq('profile_id', lifecycleUser.id).eq('role_id', managerRole);
  check('revoked role history is retained', !history.error && history.data?.length === 1);

  const reactivate = await admin.from('user_role_assignments').update({ revoked_at: null })
    .eq('profile_id', lifecycleUser.id).eq('role_id', managerRole);
  check('old role cannot be reactivated alongside another role', reactivate.error?.code === '23505', reactivate.error?.code ?? reactivate.error?.message ?? 'unexpected success');
  check('only Leader remains active', JSON.stringify(await activeRoles(lifecycleUser.id)) === JSON.stringify(['leader']));

  const leaderUser = await makeUser('leader-provisioning');
  const leaderFirst = await addRole(leaderUser.id, 'leader');
  const leaderProfile = await admin.from('profiles').select('identity_kind').eq('id', leaderUser.id).single();
  check('Leader role grant succeeds', !leaderFirst.error, leaderFirst.error?.message);
  check('Leader receives staff identity', leaderProfile.data?.identity_kind === 'staff');
  check('Leader receives staff profile', await staffProfileCount(leaderUser.id) === 1);

  const salesUser = await makeUser('senior-sales-provisioning');
  const salesFirst = await addRole(salesUser.id, 'senior_sales');
  const salesProfile = await admin.from('profiles').select('identity_kind').eq('id', salesUser.id).single();
  check('Senior Sales role grant succeeds', !salesFirst.error, salesFirst.error?.message);
  check('Senior Sales receives staff identity', salesProfile.data?.identity_kind === 'staff');
  check('Senior Sales receives staff profile', await staffProfileCount(salesUser.id) === 1);

  // A customer identity with an existing company membership cannot become staff.
  const customerUser = await makeUser('customer-boundary');
  const { data: account, error: accountError } = await admin.from('customer_accounts')
    .insert({ name: 'Q9 role boundary ' + tag }).select('id').single();
  if (accountError || !account?.id) throw new Error('Test account creation failed: ' + accountError?.message);
  createdAccounts.push(account.id);
  const membership = await admin.from('customer_account_memberships')
    .insert({ account_id: account.id, profile_id: customerUser.id, role: 'owner' });
  if (membership.error) throw new Error('Test customer membership failed: ' + membership.error.message);
  const customerGrant = await addRole(customerUser.id, 'manager');
  check('customer member cannot receive a staff role', customerGrant.error?.code === '23514', customerGrant.error?.code ?? customerGrant.error?.message ?? 'unexpected success');
  const stillCustomer = await admin.from('profiles').select('identity_kind').eq('id', customerUser.id).single();
  check('blocked grant preserves customer identity', stillCustomer.data?.identity_kind === 'customer');
  check('blocked grant creates no staff profile', await staffProfileCount(customerUser.id) === 0);

  // Hold the first transaction open while a second transaction tries a
  // different role for the same profile. The second grant must wait, then fail.
  const concurrentUser = await makeUser('concurrent-role');
  const first = new pg.Client({ connectionString: poolUrl });
  const second = new pg.Client({ connectionString: poolUrl });
  await first.connect();
  await second.connect();
  let concurrentError = null;
  try {
    await first.query('begin');
    await first.query(
      'insert into public.user_role_assignments (profile_id, role_id) values ($1, $2)',
      [concurrentUser.id, managerRole],
    );
    await second.query('begin');
    const competingInsert = second.query(
      'insert into public.user_role_assignments (profile_id, role_id) values ($1, $2)',
      [concurrentUser.id, leaderRole],
    ).catch((error) => { concurrentError = error; });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await first.query('commit');
    await competingInsert;
    if (concurrentError) await second.query('rollback').catch(() => {});
    else await second.query('commit');
  } finally {
    await first.end();
    await second.end();
  }
  check('concurrent second primary-role grant is rejected', concurrentError?.code === '23505', concurrentError?.code ?? 'unexpected success');
  check('concurrent race leaves exactly one active role', JSON.stringify(await activeRoles(concurrentUser.id)) === JSON.stringify(['manager']));

  console.log('\n' + passed + '/' + (passed + failed) + ' passed');
  if (failed) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error('ROLE INTEGRITY TEST ERROR:', error?.stack ?? error);
  if (error?.code || error?.position || error?.where) console.error({ code: error.code, position: error.position, where: error.where, detail: error.detail, hint: error.hint });
  process.exitCode = 1;
} finally {
  const ids = createdUsers.map((user) => user.id);
  if (ids.length) {
    await admin.from('user_role_assignments').delete().in('profile_id', ids);
    await admin.from('staff_profiles').delete().in('profile_id', ids);
    await admin.from('customer_account_memberships').delete().in('profile_id', ids);
  }
  if (createdAccounts.length) await admin.from('customer_accounts').delete().in('id', createdAccounts);
  for (const user of createdUsers) await admin.auth.admin.deleteUser(user.id).catch(() => {});
}
