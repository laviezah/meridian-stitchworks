// Bootstrap trusted Owner/Admin test accounts through Meridin's existing Auth,
// role assignment, staff-profile trigger and customer-account provisioning RPC.
// This is a test-only bootstrap utility, not a replacement for staff administration.

// Safety:
// - Pinned to the isolated meridian-test project; there is no production override.
// - Never sets, stores or prints passwords, tokens, user IDs or account IDs.
// - Does not set or change business verification; Admin review stays in the
//   existing audited verification workflow.
// - Idempotent: existing users, roles, staff profiles and owner memberships are reused.
// - A non-owner customer membership stops the script rather than creating a second account.
//
// Usage:
//   OWNER_SEED_FILE=owners.seed.json node scripts/seed-owners.mjs
//
// owners.seed.json is local-only and gitignored. Each entry:
//   { "email": "owner@example.com", "fullName": "Owner Name", "accountName": "Business Name" }
//
// Requires the test-only environment in .env.test.local (see tests/lib/env.mjs).

import '../tests/lib/env.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const TEST_PROJECT_REF = 'jzmfoirxibdlziiqsibt';
const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY;
const seedFile = resolve(process.env.OWNER_SEED_FILE || 'owners.seed.json');

const projectRef = (value) => {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host.endsWith('.supabase.co') ? host.split('.')[0] : null;
  } catch {
    return null;
  }
};

if (projectRef(url) !== TEST_PROJECT_REF) {
  console.error('Refusing to run: owner bootstrap is pinned to the isolated test project.');
  process.exit(1);
}
if (!serviceKey) {
  console.error('Missing the test-project service key.');
  process.exit(1);
}
if (process.argv.slice(2).some((arg) => arg !== '--help')) {
  console.error('Unsupported option. This bootstrap utility has no verification or production override.');
  process.exit(1);
}
if (process.argv.includes('--help')) {
  console.log('Usage: OWNER_SEED_FILE=owners.seed.json node scripts/seed-owners.mjs');
  process.exit(0);
}
if (!existsSync(seedFile)) {
  console.error('Local owner seed file not found. It is not tracked in Git.');
  process.exit(1);
}

let owners;
try {
  owners = JSON.parse(readFileSync(seedFile, 'utf8'));
} catch {
  console.error('Local owner seed file is not valid JSON.');
  process.exit(1);
}
if (!Array.isArray(owners) || owners.length === 0) {
  console.error('Local owner seed file must contain a non-empty array.');
  process.exit(1);
}
const normalized = owners.map((owner) => ({
  email: typeof owner?.email === 'string' ? owner.email.trim().toLowerCase() : '',
  fullName: typeof owner?.fullName === 'string' ? owner.fullName.trim() : '',
  accountName: typeof owner?.accountName === 'string' ? owner.accountName.trim() : '',
}));
if (normalized.some((owner) => !owner.email || !owner.fullName || !owner.accountName || !owner.email.includes('@'))) {
  console.error('Each seed entry requires a valid email, fullName and accountName.');
  process.exit(1);
}
if (new Set(normalized.map((owner) => owner.email)).size !== normalized.length) {
  console.error('The local seed file contains duplicate email entries.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const getRoleId = async (key) => {
  const { data, error } = await admin.from('system_roles').select('id').eq('key', key).maybeSingle();
  if (error || !data) throw new Error('Required staff role is unavailable.');
  return data.id;
};

const findUserByEmail = async (email) => {
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error('Could not inspect Auth users.');
    const found = data.users.find((user) => user.email?.toLowerCase() === email);
    if (found) return found;
    if (!data.nextPage || data.users.length === 0) return null;
  }
  throw new Error('Auth user pagination exceeded the safety limit.');
};

const ensureUser = async (email, fullName) => {
  const existing = await findUserByEmail(email);
  if (existing) return { user: existing, created: false };

  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) throw new Error('Could not create the test Owner Auth user.');
  return { user: data.user, created: true };
};

const ensureAdminRole = async (profileId, adminRoleId) => {
  const { data: existing, error } = await admin
    .from('user_role_assignments')
    .select('id')
    .eq('profile_id', profileId)
    .eq('role_id', adminRoleId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw new Error('Could not inspect the existing Admin role assignment.');
  if (existing) return false;

  const { error: insertError } = await admin.from('user_role_assignments').insert({
    profile_id: profileId,
    role_id: adminRoleId,
    granted_by: null,
  });
  if (insertError) throw new Error('Could not grant the test Admin role.');
  return true;
};

const ensureProfileNames = async (profileId, fullName) => {
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .update({ full_name: fullName })
    .eq('id', profileId)
    .select('id')
    .maybeSingle();
  if (profileError || !profile) throw new Error('Auth profile is missing; refusing to continue.');

  const { data: staff, error: staffError } = await admin
    .from('staff_profiles')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (staffError) throw new Error('Could not inspect the staff profile.');
  if (!staff) {
    // The Admin-role grant trigger normally creates this row. This is a
    // repair-only fallback for a legacy/incomplete test fixture.
    const { error } = await admin.from('staff_profiles').insert({
      profile_id: profileId,
      display_name: fullName,
    });
    if (error) throw new Error('Could not create the missing test staff profile.');
    return;
  }
  const { error } = await admin.from('staff_profiles').update({ display_name: fullName }).eq('id', staff.id);
  if (error) throw new Error('Could not update the staff display name.');
};

const ensureOwnerAccount = async (profileId, accountName, email, fullName) => {
  const { data: membership, error } = await admin
    .from('customer_account_memberships')
    .select('account_id,role')
    .eq('profile_id', profileId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('Could not inspect existing customer memberships.');
  if (membership) {
    if (membership.role !== 'owner') {
      throw new Error('Existing customer membership is not an owner membership; manual review required.');
    }
    return { accountId: membership.account_id, created: false };
  }

  const { data: accountId, error: accountError } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: profileId,
    p_company_name: accountName,
    p_user_email: email,
    p_full_name: fullName,
  });
  if (accountError || !accountId) throw new Error('The canonical customer-account provisioning RPC failed.');
  return { accountId, created: true };
};

const readVerificationStatus = async (accountId) => {
  const { data, error } = await admin
    .from('customer_business_verifications')
    .select('status')
    .eq('account_id', accountId)
    .maybeSingle();
  if (error) throw new Error('Could not read the existing business-verification status.');
  return data?.status ?? 'not initialized';
};

const main = async () => {
  const adminRoleId = await getRoleId('admin');
  for (let index = 0; index < normalized.length; index += 1) {
    const owner = normalized[index];
    const { user, created: userCreated } = await ensureUser(owner.email, owner.fullName);
    const roleAdded = await ensureAdminRole(user.id, adminRoleId);
    await ensureProfileNames(user.id, owner.fullName);
    const { accountId, created: accountCreated } = await ensureOwnerAccount(
      user.id,
      owner.accountName,
      owner.email,
      owner.fullName,
    );
    const verification = await readVerificationStatus(accountId);

    console.log(
      `Owner ${index + 1}: Auth ${userCreated ? 'created' : 'existing'}; ` +
      `Admin role ${roleAdded ? 'granted' : 'existing'}; staff profile synchronized; ` +
      `customer account ${accountCreated ? 'created' : 'existing'}; ` +
      `business verification ${verification} (not changed).`,
    );
  }
  console.log(`Completed ${normalized.length} test Owner account(s). No password or verification state was written.`);
};

main().catch(() => {
  console.error('Owner bootstrap failed. No secret or account identifier was logged.');
  process.exit(1);
});
