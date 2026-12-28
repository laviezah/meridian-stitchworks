// Phase 2 focused tests: simplified signup, optional company name, and
// quote-request authorization (membership + confirmed email).
//
// Runs against the isolated test/dev Supabase project. Cleans up created rows.

import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import { handleCustomerSignup } from '../src/lib/customer-signup.ts';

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
const TAG = 'P2-' + Date.now();
const mkEmail = (n) => `p2-${n}-${Date.now()}@example.com`;

const mkUser = async (n, { confirm = true } = {}) => {
  const email = mkEmail(n);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'TestPass123!',
    email_confirm: confirm,
  });
  if (error) throw new Error('createUser ' + n + ': ' + error.message);
  return { id: data.user.id, email };
};

const rpc4 = (uid, company, email, full) =>
  admin.rpc('create_customer_account_at_signup', {
    p_user_id: uid, p_company_name: company, p_user_email: email, p_full_name: full,
  });
const rpc3 = (uid, company, email) =>
  admin.rpc('create_customer_account_at_signup', { p_user_id: uid, p_company_name: company, p_user_email: email });

const createdUsers = [], createdAccounts = [];

try {
  // 1. Handler: company is optional, password has no class requirements.
  {
    let captured = null;
    const fakeSupabase = {
      auth: {
        signUp: async (opts) => {
          captured = opts;
          return { data: { user: { id: '00000000-0000-0000-0000-0000000000aa', email: opts.email }, session: null }, error: null };
        },
      },
    };
    const fakeAdmin = {
      rpc: async (fn, args) => { captured = { fn, args }; return { data: 'acct-1', error: null }; },
      auth: { admin: { deleteUser: async () => ({ error: null }) } },
    };
    const res = await handleCustomerSignup({
      email: 'nobody@example.com',
      password: 'plainpassword', // no upper/lower/number/symbol classes, but 14 chars
      fullName: 'Test Person',
      companyName: undefined,
      origin: 'https://test.local',
      supabase: fakeSupabase,
      getAdmin: () => fakeAdmin,
    });
    const body = await res.json();
    ok('signup without company name succeeds (201)', res.status === 201, JSON.stringify(body));
    ok('signup passes empty company and full name to the RPC',
      captured?.fn === 'create_customer_account_at_signup' &&
      captured.args.p_company_name === '' &&
      captured.args.p_full_name === 'Test Person',
      JSON.stringify(captured?.args));
    ok('signup returns needsConfirmation when email confirmation is pending', body.needsConfirmation === true, JSON.stringify(body));
  }

  // 2. Handler rejects short passwords; a blank full name is allowed and the
    //    account label falls back to the email local part in the RPC.
    {
      const base = {
        email: 'x@example.com', password: 'short12', fullName: 'X',
        origin: 'https://test.local',
        supabase: { auth: { signUp: async () => ({ data: {}, error: null }) } },
        getAdmin: () => ({ rpc: async () => ({ data: null, error: null }) }),
      };
      const r1 = await handleCustomerSignup({ ...base, password: 'short12' });
      ok('signup rejects password under 8 characters', r1.status === 400);
      const r2 = await handleCustomerSignup({
              ...base,
              password: 'longenough',
              fullName: '  ',
              supabase: { auth: { signUp: async () => ({ data: { user: { id: 'user-blank' } }, error: null }) } },
              getAdmin: () => ({ rpc: async () => ({ data: 'acc-blank', error: null }) }),
            });
      ok('signup allows a blank full name and returns the provisioned account', r2.status === 201, JSON.stringify(await r2.json().catch(() => null)));
    }

  // 3. RPC: no company -> account named after the person, no business signal.
  {
    const u = await mkUser('nocompany'); createdUsers.push(u.id);
    const { data: accountId, error } = await rpc4(u.id, '', u.email, 'Person Without Co');
    ok('4-arg RPC provisions an account with no company name', !error && !!accountId, JSON.stringify(error?.message));
    if (accountId) createdAccounts.push(accountId);
    if (accountId) {
      const { data: acct } = await admin.from('customer_accounts').select('name').eq('id', accountId).single();
      ok('account name falls back to the person name, not a fabricated company', acct?.name === 'Person Without Co', JSON.stringify(acct));
      const { data: sig } = await admin.from('customer_identity_signals').select('business_name').eq('account_id', accountId).single();
      ok('no business_name signal when company was not supplied', sig?.business_name === null, JSON.stringify(sig));
    }
  }

  // 4. RPC: 3-arg contract still requires a company name (backwards compatibility).
  {
    const u = await mkUser('threearg'); createdUsers.push(u.id);
    const { data, error } = await rpc3(u.id, '', u.email);
    ok('3-arg RPC still rejects an empty company name', !!error && /company name required/i.test(error.message), JSON.stringify(error?.message));
  }

  // 5. Quote request authorization: nonmember and unconfirmed member blocked.
  {
    const owner = await mkUser('owner'); createdUsers.push(owner.id);
    const { data: accountId } = await rpc4(owner.id, 'Quote Co ' + TAG, owner.email, 'Owner Person');
    if (accountId) createdAccounts.push(accountId);
    if (!accountId) throw new Error('setup: no account for owner');

    const nonmember = await mkUser('nonmember'); createdUsers.push(nonmember.id);
    const nonmemberClient = createClient(URL, ANON, { auth: { persistSession: false } });
    const signIn = async (u, client = nonmemberClient) => {
      const { error } = await client.auth.signInWithPassword({ email: u.email, password: 'TestPass123!' });
      if (error) throw new Error('signIn ' + u.email + ': ' + error.message);
    };
    await signIn(nonmember);
    ok('nonmember can sign in (session established)', true);

    const insert = (client, account, profileId) => client.from('quote_requests').insert({
      account_id: account,
      submitted_by_profile_id: profileId,
      category: 'digitizing',
      status: 'submitted',
    });

    let r = await insert(nonmemberClient, accountId, nonmember.id);
    ok('nonmember cannot insert a quote request for another account', !!r.error && /row-level security/i.test(r.error.message), JSON.stringify(r.error?.message));

    // Confirmed member allowed.
    const member = await mkUser('member'); createdUsers.push(member.id);
    await admin.from('customer_account_memberships').insert({ account_id: accountId, profile_id: member.id, role: 'owner' });
    const memberClient = createClient(URL, ANON, { auth: { persistSession: false } });
    const memberSignIn = await memberClient.auth.signInWithPassword({ email: member.email, password: 'TestPass123!' });
    ok('member can sign in', !memberSignIn.error, memberSignIn.error?.message);
    r = await insert(memberClient, accountId, member.id);
    ok('confirmed member can insert a quote request for their account', !r.error, JSON.stringify(r.error?.message));
    if (r.data?.[0]?.id) createdAccounts.push(r.data[0].id);

    // Unconfirmed member: Supabase Auth must block sign-in (no JWT, no insert).
    const unconfirmed = await mkUser('unconfirmed', { confirm: false }); createdUsers.push(unconfirmed.id);
    await admin.from('customer_account_memberships').insert({ account_id: accountId, profile_id: unconfirmed.id, role: 'owner' });
    const unconfClient = createClient(URL, ANON, { auth: { persistSession: false } });
    const signInUnconfirmed = await unconfClient.auth.signInWithPassword({ email: unconfirmed.email, password: 'TestPass123!' });
    ok('unconfirmed address cannot sign in', !!signInUnconfirmed.error && /not confirmed/i.test(signInUnconfirmed.error.message), signInUnconfirmed.error?.message);

    // Helper allows the confirmed member (real session).
    const { data: helperOk, error: helperErr } = await memberClient.rpc('can_submit_quote_request', { p_account_id: accountId });
    ok('authorization helper allows a confirmed member', helperOk === true && !helperErr, JSON.stringify({ helperOk, helperErr: helperErr?.message }));
  }
} finally {
  for (const id of createdAccounts) {
    await admin.from('quote_requests').delete().eq('account_id', id);
    await admin.from('customer_account_memberships').delete().eq('account_id', id);
    await admin.from('customer_identity_signals').delete().eq('account_id', id);
    const { data: groupIds } = await admin.from('customer_identity_group_members').select('group_id').eq('account_id', id);
    await admin.from('customer_identity_group_members').delete().eq('account_id', id);
    if (groupIds?.length) await admin.from('customer_identity_groups').delete().in('id', groupIds.map(r => r.group_id));
    await admin.from('customer_accounts').delete().eq('id', id);
  }
  for (const id of createdUsers) {
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);