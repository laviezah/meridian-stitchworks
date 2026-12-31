// Seed owner/admin accounts using the existing Supabase Auth + application
// authorization architecture. Idempotent: safe to re-run; never creates a
// second account or a duplicate role assignment.
//
// Rules enforced here:
//  * No password is ever set, assigned, or stored. Owners set their own through
//    the normal flow (forgot-password, or an admin-issued recovery link).
//  * The Auth user is created with email_confirm: true and NO password, so the
//    account cannot sign in until the owner establishes a password.
//  * The admin role comes from the existing `system_roles` + `user_role_assignments`
//    rows (never a hardcoded role id).
//  * The customer account is created through the existing service-role-only
//    `create_customer_account_at_signup(user_id, company, email, full_name)`,
//    which is the same atomic path the public signup uses.
//  * Business verification is NOT written by default. With --verify it sets a
//    missing/pending account to verified, but never touches rejected/needs_info
//    (human review required). Direct writes bypass the audited RPC, so this is
//    a deliberate bootstrap action only.
//  * Refuses to run against the production project unless explicitly overridden.
//
// Usage:
//   OWNER_SEED_FILE=owners.seed.json node scripts/seed-owners.mjs            # create only
//   OWNER_SEED_FILE=owners.seed.json node scripts/seed-owners.mjs --verify    # + set verification
//
// owners.seed.json (gitignored — contains personal emails):
//   [
//     { "email": "moizj00@gmail.com", "fullName": "Moiz Jamil", "accountName": "Moiz Jamil" },
//     { "email": "sergiocrafito@gmail.com", "fullName": "Sergio Crafito", "accountName": "Sergio Crafito" }
//   ]
//
// Env: SUPABASE_URL, SUPABASE_SECRET_KEY (service role). Never print secrets.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY;
const seedFile = process.env.OWNER_SEED_FILE || 'owners.seed.json';

// Fail closed if the target is the production project. The production ref is a
// constant, not configurable, so a copy-pasted env can never point this script
// at production. Override only with an explicit, printed warning.
const PRODUCTION_REF = 'vluuyfwxyeswwrvdwoiw';
const refFromUrl = (u) => { try { return new URL(u).hostname.split('.')[0]; } catch { return null; } };
const targetRef = refFromUrl(url);
if (targetRef === PRODUCTION_REF && process.env.ALLOW_PRODUCTION_SEED !== 'I-have-a-reason') {
  console.error('Refusing to run: SUPABASE_URL targets the PRODUCTION project.');
  console.error('Owner seeding is a test-project operation. Point at meridian-test, or set');
  console.error("ALLOW_PRODUCTION_SEED=I-have-a-reason only if you truly intend production writes.");
  process.exit(1);
}
if (!url || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY.');
  process.exit(1);
}
if (!existsSync(seedFile)) {
  console.error(`Seed file not found: ${seedFile}. Expected a JSON array of { email, fullName, accountName }.`);
  process.exit(1);
}

const owners = JSON.parse(readFileSync(resolve(seedFile), 'utf8'));
if (!Array.isArray(owners) || owners.length === 0) {
  console.error('Seed file must contain a non-empty JSON array.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const roleId = async (key) => {
  const { data, error } = await admin.from('system_roles').select('id').eq('key', key).maybeSingle();
  if (error || !data) throw new Error(`system_roles row for '${key}' not found`);
  return data.id;
};

const findUserByEmail = async (email) => {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.find((u) => u.email === email) ?? null;
};

const ensureUser = async (email) => {
  const existing = await findUserByEmail(email);
  if (existing) return { user: existing, created: false };

  // No password: the owner must establish one through the normal flow.
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error) throw new Error(`createUser(${email}): ${error.message}`);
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
  if (error) throw error;
  if (existing) return false;

  const { error: insErr } = await admin.from('user_role_assignments').insert({
    profile_id: profileId,
    role_id: adminRoleId,
    granted_by: null,
  });
  if (insErr) throw new Error(`assign admin role to ${profileId}: ${insErr.message}`);
  return true;
};

const ensureAccount = async (profileId, accountName, email, fullName) => {
  const { data: membership, error: memErr } = await admin
    .from('customer_account_memberships')
    .select('account_id')
    .eq('profile_id', profileId)
    .limit(1)
    .maybeSingle();
  if (memErr) throw memErr;
  if (membership) return { accountId: membership.account_id, created: false };

  const { data: accountId, error } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: profileId,
    p_company_name: accountName ?? fullName ?? email,
    p_user_email: email,
    p_full_name: fullName,
  });
  if (error) throw new Error(`create_customer_account_at_signup(${email}): ${error.message}`);
  return { accountId, created: true };
};

// Verification is opt-in (--verify). By default the seeder creates users,
// roles, and accounts but NEVER writes business verification, and it reports
// the current status. With --verify it will set a missing/pending account to
// verified, but it REFUSES to touch a 'rejected' or 'needs_info' row (those
// require human review). Direct writes bypass the audited RPC, so this path is
// loudly logged and should be a deliberate bootstrap action only.
const VERIFY = process.argv.includes('--verify');

const ensureVerified = async (accountId) => {
  const { data: existing, error } = await admin
    .from('customer_business_verifications')
    .select('account_id, status')
    .eq('account_id', accountId)
    .maybeSingle();
  if (error) throw error;

  if (!existing) {
    if (!VERIFY) return { status: 'missing', changed: false };
    const { error: insErr } = await admin.from('customer_business_verifications').insert({
      account_id: accountId,
      status: 'verified',
      reason: 'owner bootstrap seed',
      updated_at: new Date().toISOString(),
    });
    if (insErr) throw new Error(`verify account ${accountId}: ${insErr.message}`);
    return { status: 'verified', changed: true };
  }

  if (existing.status === 'verified') return { status: 'verified', changed: false };

  // Terminal or review-required states: never auto-overwrite.
  if (existing.status === 'rejected' || existing.status === 'needs_info') {
    throw new Error(
      `Refusing to overwrite verification status '${existing.status}' for account ${accountId}. ` +
        'Human review required; use the audited admin RPC instead.'
    );
  }

  // pending / unverified: only with explicit --verify
  if (!VERIFY) return { status: existing.status, changed: false };

  const { error: upErr } = await admin.from('customer_business_verifications').upsert(
    {
      account_id: accountId,
      status: 'verified',
      reason: 'owner bootstrap seed',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'account_id' }
  );
  if (upErr) throw new Error(`verify account ${accountId}: ${upErr.message}`);
  return { status: 'verified', changed: true };
};

const main = async () => {
  const adminRoleId = await roleId('admin');
  const results = [];

  for (const o of owners) {
    if (!o?.email) throw new Error('Each owner needs an email');
    const { user, created: userCreated } = await ensureUser(o.email);
    const roleAdded = await ensureAdminRole(user.id, adminRoleId);
    const { accountId, created: accountCreated } = await ensureAccount(
      user.id,
      o.accountName,
      o.email,
      o.fullName
    );
    const verification = await ensureVerified(accountId);

    results.push({
      email: o.email,
      userId: user.id,
      accountId,
      userCreated,
      roleAdded,
      accountCreated,
      verification,
    });
    const vNote = verification.changed
      ? 'verified (bootstrap write)'
      : verification.status === 'verified'
        ? 'verified (already)'
        : `${verification.status} (not changed)`;
    console.log(
      `${o.email}: user=${userCreated ? 'created' : 'existing'} role=${roleAdded ? 'granted' : 'existing'} ` +
        `account=${accountCreated ? 'created' : 'existing'} verification=${vNote}` +
        (VERIFY ? '' : '  [pass --verify to set missing/pending verification]')
    );
  }

  if (!VERIFY) {
    console.log('\nNote: verification was not modified. Re-run with --verify to set missing/pending');
    console.log('      accounts to verified (rejected/needs_info are always refused).');
  }
  console.log(`\nDone. ${results.length} owner(s) processed.`);
  console.log('No passwords were set or requested. Owners set their own via the normal flow.');
};

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});