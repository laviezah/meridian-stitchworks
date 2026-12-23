import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SECRET) throw new Error('Missing Supabase test environment variables.');

const svc = createClient(URL, SECRET, { auth: { persistSession: false } });
const anonClient = createClient(URL, ANON, { auth: { persistSession: false } });
const tag = `MSW-IGM-${randomUUID()}`;
const createdUsers = [];
const accountIds = [];
const groupIds = [];
let pass = 0;
let fail = 0;

function check(name, condition, detail = '') {
  if (condition) {
    pass += 1;
    console.log('PASS', name);
  } else {
    fail += 1;
    console.log('FAIL', name, detail);
  }
}

function isPermissionDenied(error) {
  return Boolean(error && (
    error.code === '42501' ||
    error.code === 'PGRST301' ||
    /permission denied|not allowed|row-level security/i.test(error.message ?? '')
  ));
}

async function createUser(label, roleKey = null) {
  const email = `msw-${label}-${randomUUID()}@example.com`;
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password: 'TestPass123!',
    email_confirm: true,
  });
  if (error || !data?.user?.id) throw new Error(`Could not create ${label} test user: ${error?.message ?? 'no user returned'}`);
  const user = { id: data.user.id, email };
  createdUsers.push(user);

  if (roleKey) {
    const { data: role, error: roleError } = await svc
      .from('system_roles').select('id').eq('key', roleKey).single();
    if (roleError || !role?.id) throw new Error(`Could not load ${roleKey} role: ${roleError?.message ?? 'missing role'}`);
    const { error: assignError } = await svc.from('user_role_assignments').insert({
      profile_id: user.id,
      role_id: role.id,
    });
    if (assignError) throw new Error(`Could not assign ${roleKey}: ${assignError.message}`);
  }

  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (signInError) throw new Error(`Could not sign in ${label}: ${signInError.message}`);
  return { user, client };
}

async function createCustomerAccount(client, label) {
  const { data, error } = await client.rpc('create_customer_account', { p_name: `${tag} ${label}` });
  if (error || typeof data !== 'string') throw new Error(`create_customer_account failed for ${label}: ${error?.message ?? 'no account id'}`);
  accountIds.push(data);
  const { data: links, error: linkError } = await svc
    .from('customer_identity_group_members')
    .select('group_id, account_id')
    .eq('account_id', data);
  if (linkError || !links?.length) throw new Error(`No service-visible identity link for ${label}: ${linkError?.message ?? 'missing link'}`);
  for (const row of links) groupIds.push(row.group_id);
  return { accountId: data, links };
}

async function readMembershipRows(client, accounts) {
  const result = await client
    .from('customer_identity_group_members')
    .select('group_id, account_id')
    .in('account_id', accounts);
  return result;
}

function deniedRead(result) {
  if (result.error) return isPermissionDenied(result.error);
  return Array.isArray(result.data) && result.data.length === 0;
}

async function writeDenied(query) {
  const { data, error } = await query;
  if (error) return isPermissionDenied(error);
  return Array.isArray(data) && data.length === 0;
}

try {
  const admin = await createUser('admin', 'admin');
  const customerA = await createUser('customer-a');
  const customerB = await createUser('customer-b');
  const manager = await createUser('manager', 'manager');
  const production = await createUser('production', 'production');
  const support = await createUser('support', 'support');

  const accountA = await createCustomerAccount(customerA.client, 'A');
  const accountB = await createCustomerAccount(customerB.client, 'B');
  const targetAccounts = [accountA.accountId, accountB.accountId];

  const adminRead = await readMembershipRows(admin.client, targetAccounts);
  const adminRows = adminRead.data ?? [];
  check(
    'authenticated Admin can read the identity-group links for Admin review',
    !adminRead.error && targetAccounts.every(accountId => adminRows.some(row => row.account_id === accountId)),
    adminRead.error?.message ?? JSON.stringify(adminRead.data),
  );

  const anonRead = await readMembershipRows(anonClient, targetAccounts);
  check('anonymous client cannot read identity-group links', deniedRead(anonRead), anonRead.error?.message ?? JSON.stringify(anonRead.data));

  for (const [label, client] of [
    ['Customer A', customerA.client],
    ['Customer B', customerB.client],
    ['Manager', manager.client],
    ['Production', production.client],
    ['Support', support.client],
  ]) {
    const result = await readMembershipRows(client, targetAccounts);
    check(`${label} cannot read identity-group links`, deniedRead(result), result.error?.message ?? JSON.stringify(result.data));
  }

  const { data: testGroup, error: groupError } = await svc
    .from('customer_identity_groups')
    .insert({ label: `${tag} write-target`, status: 'provisional' })
    .select('id')
    .single();
  if (groupError || !testGroup?.id) throw new Error(`Could not create write-test identity group: ${groupError?.message ?? 'no id'}`);
  groupIds.push(testGroup.id);

  check(
    'Customer INSERT is denied',
    await writeDenied(customerA.client.from('customer_identity_group_members')
      .insert({ group_id: testGroup.id, account_id: accountA.accountId }).select()),
  );
  check(
    'Admin INSERT is denied (Admin access is read-only)',
    await writeDenied(admin.client.from('customer_identity_group_members')
      .insert({ group_id: testGroup.id, account_id: accountB.accountId }).select()),
  );
  check(
    'Customer UPDATE is denied',
    await writeDenied(customerA.client.from('customer_identity_group_members')
      .update({ group_id: testGroup.id }).eq('group_id', accountA.links[0].group_id)
      .eq('account_id', accountA.accountId).select()),
  );
  check(
    'Admin UPDATE is denied (Admin access is read-only)',
    await writeDenied(admin.client.from('customer_identity_group_members')
      .update({ group_id: testGroup.id }).eq('group_id', accountB.links[0].group_id)
      .eq('account_id', accountB.accountId).select()),
  );
  check(
    'Customer DELETE is denied',
    await writeDenied(customerA.client.from('customer_identity_group_members')
      .delete().eq('group_id', accountA.links[0].group_id).eq('account_id', accountA.accountId).select()),
  );
  check(
    'Admin DELETE is denied (Admin access is read-only)',
    await writeDenied(admin.client.from('customer_identity_group_members')
      .delete().eq('group_id', accountB.links[0].group_id).eq('account_id', accountB.accountId).select()),
  );

  const svcRead = await readMembershipRows(svc, targetAccounts);
  check(
    'service_role retains trusted access to identity-group links',
    !svcRead.error && targetAccounts.every(accountId => (svcRead.data ?? []).some(row => row.account_id === accountId)),
    svcRead.error?.message ?? JSON.stringify(svcRead.data),
  );

  // The authenticated signup RPC is SECURITY DEFINER and must keep creating the
  // internal mapping even though its caller has no direct table privileges.
  const rpcUser = await createUser('rpc-customer');
  const rpcAccount = await createCustomerAccount(rpcUser.client, 'RPC regression');
  check(
    'authenticated create_customer_account still creates its identity-group link through the trusted definer path',
    rpcAccount.links.length === 1 && rpcAccount.links[0].account_id === rpcAccount.accountId,
    JSON.stringify(rpcAccount.links),
  );
} catch (error) {
  fail += 1;
  console.error('FAIL test setup/execution:', error?.stack ?? String(error));
} finally {
  try {
    if (accountIds.length) {
      const { data: remainingLinks } = await svc
        .from('customer_identity_group_members').select('group_id').in('account_id', accountIds);
      for (const row of remainingLinks ?? []) groupIds.push(row.group_id);
      await svc.from('customer_identity_group_members').delete().in('account_id', accountIds);
      await svc.from('customer_identity_signals').delete().in('account_id', accountIds);
      await svc.from('customer_account_memberships').delete().in('account_id', accountIds);
      await svc.from('customer_accounts').delete().in('id', accountIds);
    }
    const uniqueGroups = [...new Set(groupIds)];
    if (uniqueGroups.length) {
      await svc.from('customer_identity_group_members').delete().in('group_id', uniqueGroups);
      await svc.from('customer_identity_groups').delete().in('id', uniqueGroups);
    }
    const userIds = createdUsers.map(user => user.id);
    if (userIds.length) {
      await svc.from('user_role_assignments').delete().in('profile_id', userIds);
      for (const user of createdUsers) await svc.auth.admin.deleteUser(user.id);
    }
    console.log('Cleanup completed for identity-group membership security fixtures.');
  } catch (cleanupError) {
    fail += 1;
    console.error('FAIL cleanup:', cleanupError?.message ?? String(cleanupError));
  }
}

console.log(`RESULT identity-group-members pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
