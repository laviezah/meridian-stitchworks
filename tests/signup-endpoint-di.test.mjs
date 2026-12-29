// Deterministic test of the public signup handler sequence using the existing
// dependency-injection seam in src/lib/customer-signup.ts.
//
// The DI stub for auth.signUp creates the Auth user through the real Admin API
// with email_confirm: false — the same user creation the public endpoint
// performs, but without the project's mail send (the test project is rate
// limited). The provisioning RPC runs for real, so the sequence
// handler -> Auth user -> create_customer_account_at_signup -> response is
// exercised deterministically on every run, with no email delivery and no
// production access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { handleCustomerSignup } from '../src/lib/customer-signup.ts';
import './lib/env.mjs';

const URL = process.env.SUPABASE_URL;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !SVC) {
  console.error('Missing SUPABASE_URL / SUPABASE_SECRET_KEY (use .env.test.local).');
  process.exit(2);
}
const admin = createClient(URL, SVC, { auth: { persistSession: false } });
const ORIGIN = 'https://example.com';
const TAG = 'DI-' + Date.now().toString(36);
const PW = 'TestPass123!xyz';

let createdUserIds = [];

function supabaseStub(email) {
  return {
    auth: {
      signUp: async () => {
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password: PW,
          email_confirm: false,
          user_metadata: { full_name: 'DI User', identity_kind: 'customer' },
        });
        if (error) return { data: null, error: { message: error.message, status: 400 } };
        createdUserIds.push(data.user.id);
        return { data: { user: data.user, session: null }, error: null };
      },
    },
  };
}

test('DI: handler -> Auth user (no mail) -> provisioning RPC -> 201 with account and owner membership', async () => {
  const email = `${TAG}-primary@resend.dev`;
  const company = `DI Company ${TAG}`;
  const res = await handleCustomerSignup({
    email, password: PW, fullName: 'DI User', companyName: company,
    origin: ORIGIN, supabase: supabaseStub(email), getAdmin: () => admin,
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.needsConfirmation, true);
  assert.ok(body.accountId, 'accountId missing');

  const { data: acct } = await admin.from('customer_accounts').select('id, name, code').eq('id', body.accountId).single();
  assert.ok(acct, 'account not created');
  assert.equal(acct.name, company);
  assert.match(acct.code, /^C-[A-F0-9]{4}$/);

  const userId = createdUserIds[0];
  const { data: mem } = await admin.from('customer_account_memberships')
    .select('role, profile_id').eq('account_id', body.accountId).eq('profile_id', userId).single();
  assert.equal(mem?.role, 'owner');

  const { data: sig } = await admin.from('customer_identity_signals')
    .select('business_name, email_domain').eq('account_id', body.accountId).single();
  assert.equal(sig?.business_name, company);
  assert.equal(sig?.email_domain, 'resend.dev');

  const { data: grpMember } = await admin.from('customer_identity_group_members')
    .select('group_id').eq('account_id', body.accountId).single();
  assert.ok(grpMember?.group_id, 'identity group member missing');
});

test('DI: handler rejects invalid bodies with 400 before creating a user', async () => {
  const before = createdUserIds.length;
  const res = await handleCustomerSignup({
    email: '', password: PW, fullName: 'X', companyName: 'Y',
    origin: ORIGIN, supabase: supabaseStub('ignored@example.com'), getAdmin: () => admin,
  });
  assert.equal(res.status, 400);
  assert.equal(createdUserIds.length, before, 'a user was created for an invalid body');
});

test('DI: handler returns 500 and cleans up the Auth user when provisioning fails', async () => {
  const email = `${TAG}-fail@resend.dev`;
  const failingAdmin = {
    rpc: async () => ({ data: null, error: { message: 'simulated db failure' } }),
    auth: { admin: { deleteUser: async (id) => {
      const { error } = await admin.auth.admin.deleteUser(id);
      return error ? { data: null, error } : { data: null, error: null };
    } } },
  };
  const res = await handleCustomerSignup({
    email, password: PW, fullName: 'DI Fail', companyName: 'DI Fail Co',
    origin: ORIGIN, supabase: supabaseStub(email), getAdmin: () => failingAdmin,
  });
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, 'Could not create the customer account. Please try again.');
  assert.ok(!body.accountId, 'must not return an account id');
  // cleanup removed the Auth user created for this attempt
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const stillThere = (list?.users ?? []).some((u) => u.email === email);
  assert.equal(stillThere, false, 'orphaned Auth user was not cleaned up');
});

test.after(async () => {
  // Clean up users/accounts created by this file (tagged).
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
  for (const u of (data?.users ?? [])) {
    if ((u.email ?? '').includes(TAG)) {
      try { await admin.auth.admin.deleteUser(u.id); } catch {}
    }
  }
  const { data: accts } = await admin.from('customer_accounts').select('id').ilike('name', `%${TAG}%`);
  const ids = (accts ?? []).map((a) => a.id);
  if (ids.length) {
    await admin.from('customer_account_memberships').delete().in('account_id', ids);
    await admin.from('customer_identity_signals').delete().in('account_id', ids);
    const { data: gm } = await admin.from('customer_identity_group_members').select('group_id').in('account_id', ids);
    const gids = [...new Set((gm ?? []).map((g) => g.group_id))];
    if (gids.length) {
      await admin.from('customer_identity_group_members').delete().in('group_id', gids);
      await admin.from('customer_identity_groups').delete().in('id', gids);
    }
    await admin.from('customer_accounts').delete().in('id', ids);
  }
});