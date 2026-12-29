// Signup E2E Tests - exercises the real /api/auth/signup flow and the full
// customer lifecycle (registration -> confirmation -> provisioning -> login ->
// session -> authorization -> RLS isolation) against the built server and real
// Supabase Auth and database.
//
// Email delivery in the test project is rate-limited. Instead of retrying the
// rate-limited mailer, this suite uses the controlled test mailbox in
// tests/lib/test-mailbox.mjs: users are provisioned without sending mail and
// confirmed by completing the real confirmation link Supabase would have sent
// (Admin link generator -> /auth/v1/verify -> session). The public signup
// endpoint is still exercised directly; if the project's mail rate limit blocks
// it, the suite records that and runs the lifecycle through the same provisioning
// RPC the route calls. No production project is touched.
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  adminClient,
  anonClient,
  appLogin,
  clientForAccessToken,
  confirmViaLink,
  createUnconfirmedUser,
  waitForUserByEmail,
} from './lib/test-mailbox.mjs';
import './lib/env.mjs';

const ROOT = process.cwd();
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) {
  console.error('Missing Supabase env (SUPABASE_URL / keys). Provide via .env.test.local locally or CI secrets in CI.');
  process.exit(2);
}

const PORT = parseInt(process.env.E2E_PORT || '4598', 10);
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'SGNUP-' + Date.now().toString(36);

const admin = adminClient();
const anon = anonClient();

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };
const note = (n, x = '') => console.log('  [note]', n, x);

async function waitForServer(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${BASE}/`); if (r.ok) return true; } catch {}
    await sleep(400);
  }
  return false;
}

// Public signup endpoint: one attempt per call, no retry loop. A 429 is the
// project's mail rate limit (an environment condition), not a duplicate.
async function publicSignup(email, password = 'TestPass123!xyz', fullName = 'Test User', companyName = 'Test Co') {
  const r = await fetch(`${BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, fullName, companyName }),
  });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}

/** Provision through the same RPC the signup route calls (service role). */
async function provisionAccount(userId, companyName, email, fullName) {
  const { data, error } = await admin.rpc('create_customer_account_at_signup', {
    p_user_id: userId,
    p_company_name: companyName,
    p_user_email: email,
    p_full_name: fullName,
  });
  if (error) throw new Error(`provisionAccount(${email}) failed: ${error.message}`);
  return data; // null => held for verification
}

async function findUserIdByEmail(email) {
  const u = await waitForUserByEmail(admin, email, 20000);
  return u?.id ?? null;
}

async function getProfile(userId) {
  const { data } = await admin.from('profiles').select('id, email, full_name, identity_kind').eq('id', userId).single();
  return data;
}

async function getAccount(accountId) {
  const { data } = await admin.from('customer_accounts').select('id, name, code').eq('id', accountId).single();
  return data;
}

async function ownerCount(profileId) {
  const { data } = await admin.from('customer_account_memberships')
    .select('id').eq('profile_id', profileId).eq('role', 'owner');
  return data?.length ?? 0;
}

try {
  console.log('\n=== Signup E2E Tests (controlled test mailbox) ===');

  // Start the built server
  const server = spawn('node', ['./dist/server/entry.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (d) => process.stdout.write('[srv] ' + d));
  server.stderr?.on('data', (d) => process.stderr.write('[srv] ' + d));

  if (!(await waitForServer())) throw new Error('Server did not start');

  // --- 1. Public endpoint contract (validation only; these never send mail) ---
  console.log('\n-- Public signup endpoint: request validation --');
  const invalidCases = [
    { desc: 'missing email', body: { password: 'TestPass123!xyz', fullName: 'X', companyName: 'Y' } },
    { desc: 'missing password', body: { email: `${TAG}-2@resend.dev`, fullName: 'X', companyName: 'Y' } },
    { desc: 'empty email', body: { email: '', password: 'TestPass123!xyz', fullName: 'X', companyName: 'Y' } },
    { desc: 'empty password', body: { email: `${TAG}-5@resend.dev`, password: '', fullName: 'X', companyName: 'Y' } },
    { desc: 'non-string email', body: { email: 42, password: 'TestPass123!xyz', fullName: 'X', companyName: 'Y' } },
  ];
  for (const tc of invalidCases) {
    const r = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(tc.body),
    });
    ok(`${tc.desc} -> 400`, r.status === 400, `got ${r.status}`);
  }

  // Password policy: minimum length only, no composition requirement.
  // Values under 8 are rejected before any Auth call (no mail). Values of 8+
  // pass the app's check; because the public endpoint would send a confirmation
  // mail and the project is rate-limited, acceptance is verified by provisioning
  // the same password through the Admin API and signing in with it.
  const passwordSamples = ['short', '1234567', 'nouppercase123', 'NOLOWERCASE123', 'NoNumbers', 'NoSpecial123'];
  for (let i = 0; i < passwordSamples.length; i++) {
    const pw = passwordSamples[i];
    if (pw.length < 8) {
      const r = await publicSignup(`${TAG}-weak${i}@resend.dev`, pw, 'Test User', 'Test Co');
      ok(`rejected password "${pw}" -> 400`, r.status === 400, `got ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
    } else {
      const u = await createUnconfirmedUser(admin, {
        email: `${TAG}-weakpw${i}@resend.dev`, password: pw, fullName: 'Test User', companyName: 'Test Co',
      });
      const confirmed = await confirmViaLink(admin, { email: u.email, redirectTo: `${BASE}/login/` });
      const signIn = confirmed
        ? await anon.auth.signInWithPassword({ email: u.email, password: pw })
        : { error: { message: 'confirmation failed' } };
      ok(`accepted password "${pw}" (length-only rule, no composition requirement)`,
        !signIn.error && !!signIn.data?.session, signIn.error?.message ?? 'sign-in failed');
      await admin.auth.admin.deleteUser(u.id);
    }
  }

  // --- 2. Registration: public route when the mail rate limit allows, otherwise
  //        the same provisioning RPC through the controlled mailbox. ---
  console.log('\n-- Registration: public route vs controlled provisioning --');
  const primaryEmail = `${TAG}-primary@resend.dev`;
  const primaryCompany = `Test Company One ${TAG}`;
  const primaryPassword = 'TestPass123!xyz';
  const primaryFullName = 'Test User One';

  let primary;
  const probe = await publicSignup(primaryEmail, primaryPassword, primaryFullName, primaryCompany);
  if (probe.status === 201 && probe.body.ok && probe.body.accountId) {
    const userId = await findUserIdByEmail(primaryEmail);
    const confirmed = userId ? await confirmViaLink(admin, { email: primaryEmail, redirectTo: `${BASE}/login/` }) : null;
    primary = { email: primaryEmail, password: primaryPassword, fullName: primaryFullName, companyName: primaryCompany,
      userId, accountId: probe.body.accountId, status: 201, body: probe.body, confirmed };
    ok('public signup -> 201 with accountId', true);
    ok('needsConfirmation true (email confirm on)', probe.body.needsConfirmation === true, `got ${probe.body.needsConfirmation}`);
  } else if (probe.status === 429) {
    note('public signup returned 429 (project mail rate limit); running lifecycle through the same provisioning RPC', probe.body.error ?? '');
    const user = await createUnconfirmedUser(admin, {
      email: primaryEmail, password: primaryPassword, fullName: primaryFullName, companyName: primaryCompany,
    });
    const accountId = await provisionAccount(user.id, primaryCompany, primaryEmail, primaryFullName);
    const confirmed = await confirmViaLink(admin, { email: primaryEmail, redirectTo: `${BASE}/login/` });
    primary = { email: primaryEmail, password: primaryPassword, fullName: primaryFullName, companyName: primaryCompany,
      userId: user.id, accountId, status: 429, body: probe.body, confirmed };
  } else if (probe.status === 202) {
    fail++;
    console.log('  FAIL unexpected 202 hold for a unique company name:', JSON.stringify(probe.body));
    primary = null;
  } else {
    fail++;
    console.log('  FAIL public signup unexpected:', probe.status, JSON.stringify(probe.body).slice(0, 200));
    primary = null;
  }

  // --- 3. Provisioning records ---
  console.log('\n-- Customer account provisioning --');
  if (primary) {
    ok('auth user created', !!primary.userId, 'no auth user');
    if (primary.userId) {
      const prof = await getProfile(primary.userId);
      ok('profile created with customer identity_kind', prof?.identity_kind === 'customer', `got ${prof?.identity_kind}`);
      ok('profile email matches', (prof?.email ?? '').toLowerCase() === primaryEmail.toLowerCase(), `got ${prof?.email}`);
      ok('profile full_name set', prof?.full_name === primaryFullName, `got ${prof?.full_name}`);

      if (primary.accountId) {
        const acct = await getAccount(primary.accountId);
        ok('customer account created', !!acct, 'no account');
        ok('account name matches company', acct?.name === primaryCompany, `got ${acct?.name}`);
        ok('account code format C-XXXX', /^C-[A-F0-9]{4}$/.test(acct?.code ?? ''), `got ${acct?.code}`);

        const { data: mem } = await admin.from('customer_account_memberships')
          .select('account_id, profile_id, role').eq('account_id', primary.accountId).single();
        ok('owner membership created', mem?.role === 'owner' && mem?.profile_id === primary.userId, `got ${JSON.stringify(mem)}`);

        const { data: sig } = await admin.from('customer_identity_signals')
          .select('account_id, business_name, email_domain').eq('account_id', primary.accountId).single();
        ok('identity signal recorded', sig?.business_name === primaryCompany, `got ${JSON.stringify(sig)}`);
        ok('signal email_domain extracted', sig?.email_domain === 'resend.dev', `got ${sig?.email_domain}`);

        const { data: grpMember } = await admin.from('customer_identity_group_members')
          .select('group_id').eq('account_id', primary.accountId).single();
        const { data: grp } = grpMember
          ? await admin.from('customer_identity_groups').select('id, label, status').eq('id', grpMember.group_id).single()
          : { data: null };
        ok('provisional identity group created', grp?.status === 'provisional', `got ${grp?.status}`);
        ok('group label matches company name', grp?.label === primaryCompany, `got ${grp?.label}`);

        const { data: trialGrants } = await admin.from('trial_grants').select('id').eq('account_id', primary.accountId);
        ok('no automatic trial grant on signup', (trialGrants?.length ?? 0) === 0, `got ${trialGrants?.length}`);
      } else {
        ok('held signup has no account id', !primary.accountId, `got ${primary.accountId}`);
        ok('held signup has no owner membership', (await ownerCount(primary.userId)) === 0, 'unexpected owner');
      }
    }
  }

  // --- 4. Confirmation: real token flow, plus an unconfirmed control ---
  console.log('\n-- Email confirmation (real token flow) --');
  if (primary) {
    ok('confirmation produced a session', !!primary.confirmed?.access_token, 'no session');
    ok('confirmed user has email_confirmed_at', !!primary.confirmed?.user?.email_confirmed_at, 'not confirmed');
  }

  const controlEmail = `${TAG}-control@resend.dev`;
  const control = await createUnconfirmedUser(admin, {
    email: controlEmail, password: primaryPassword, fullName: 'Control User', companyName: 'Control Co',
  });
  const controlLogin = await anon.auth.signInWithPassword({ email: controlEmail, password: primaryPassword });
  ok('unconfirmed user cannot sign in with password', !!controlLogin.error, `unexpected success: ${controlLogin.error?.message ?? ''}`);
  ok('unconfirmed control has no email_confirmed_at', !control.email_confirmed_at, 'unexpectedly confirmed');

  // --- 5. Login, session, and authorization ---
  console.log('\n-- Login, session, and authorization --');
  if (primary?.confirmed) {
    const login = await appLogin(BASE, primaryEmail, primaryPassword);
    ok('app login -> 200 ok', login.status === 200 && login.body.ok === true, `got ${login.status} ${JSON.stringify(login.body)}`);
    ok('app login sets session cookies', !!login.cookies, 'no cookies');
    ok('wrong password -> 401', (await appLogin(BASE, primaryEmail, 'WrongPassword123!')).status === 401, 'expected 401');

    const cookieHeader = login.cookies ? { cookie: login.cookies } : {};
    const portal = await fetch(`${BASE}/portal/`, { headers: cookieHeader, redirect: 'manual' });
    ok('customer GET /portal/ -> 200', portal.status === 200, `got ${portal.status}`);
    const portalHtml = await portal.text();
    ok('portal renders the customer account name', portalHtml.includes(primaryCompany), 'account name not rendered');

    const adminRes = await fetch(`${BASE}/admin/`, { headers: cookieHeader, redirect: 'manual' });
    ok('customer GET /admin/ -> redirect to own surface (not 200)',
      adminRes.status !== 200 && (adminRes.headers.get('location') ?? '').startsWith('/portal/'),
      `got ${adminRes.status} -> ${adminRes.headers.get('location')}`);

    const anonPortal = await fetch(`${BASE}/portal/`, { redirect: 'manual' });
    ok('anonymous GET /portal/ -> redirect to /login/',
      anonPortal.status === 302 && (anonPortal.headers.get('location') ?? '').startsWith('/login/'),
      `got ${anonPortal.status} -> ${anonPortal.headers.get('location')}`);
  }

  // --- 6. RLS isolation between two customers ---
  console.log('\n-- Customer data isolation and RLS --');
  const secondEmail = `${TAG}-second@resend.dev`;
  const secondCompany = `Test Company Two ${TAG}`;
  const secondUser = await createUnconfirmedUser(admin, {
    email: secondEmail, password: primaryPassword, fullName: 'Test User Two', companyName: secondCompany,
  });
  const secondAccountId = await provisionAccount(secondUser.id, secondCompany, secondEmail, 'Test User Two');
  const second = secondAccountId
    ? await confirmViaLink(admin, { email: secondEmail, redirectTo: `${BASE}/login/` })
    : null;

  ok('second customer provisioned and confirmed', !!secondUser.id && !!secondAccountId && !!second?.access_token, 'incomplete second customer');

  if (primary?.confirmed?.access_token && second?.access_token) {
    const asPrimary = clientForAccessToken(primary.confirmed.access_token);
    const asSecond = clientForAccessToken(second.access_token);

    const { data: own } = await asPrimary.from('profiles').select('id').eq('id', primary.userId).maybeSingle();
    ok('customer can read own profile', !!own, 'own profile not visible');

    const { data: otherProfile } = await asPrimary.from('profiles').select('id').eq('id', secondUser.id).maybeSingle();
    ok('customer cannot read another customer profile', !otherProfile, 'other profile visible');

    const { data: otherAccount } = await asPrimary.from('customer_accounts').select('id').eq('id', secondAccountId).maybeSingle();
    ok('customer cannot read another customer account', !otherAccount, 'other account visible');

    const { data: ownAccount } = await asPrimary.from('customer_accounts').select('id').eq('id', primary.accountId).maybeSingle();
    ok('customer can read own account', !!ownAccount, 'own account not visible');

    const { data: secondSeesFirst } = await asSecond.from('customer_accounts').select('id').eq('id', primary.accountId).maybeSingle();
    ok('second customer cannot read first customer account', !secondSeesFirst, 'first account visible');

    const { data: memberships } = await asPrimary.from('customer_account_memberships').select('profile_id').eq('profile_id', secondUser.id);
    ok('customer cannot read another customer memberships', (memberships?.length ?? 0) === 0, 'other memberships visible');
  }

  // --- 7. Duplicate registration handling ---
  console.log('\n-- Duplicate registration handling --');
  const dup = await publicSignup(primaryEmail, primaryPassword, 'Test User Dup', `Dup Company ${TAG}`);
  const allUsers = (await admin.auth.admin.listUsers({ page: 1, perPage: 100 })).data?.users ?? [];
  const dupUserCount = allUsers.filter((u) => (u.email ?? '').toLowerCase() === primaryEmail.toLowerCase()).length;
  ok('duplicate email does not create a second auth user', dupUserCount === 1, `found ${dupUserCount}`);
  ok('duplicate email does not create a second account',
    (await admin.from('customer_accounts').select('id').eq('name', primaryCompany)).data?.length === 1,
    'duplicate account exists');
  if (dup.status === 429) {
    note('duplicate-email attempt hit the mail rate limit (429) before a duplicate response; no duplicate user/account created', dup.body.error ?? '');
  } else if (dup.status === 400) {
    ok('duplicate email -> 400 rejected', /different email|already/i.test(dup.body.error ?? ''), `got ${dup.body.error}`);
  } else {
    ok('duplicate email rejected without creating a duplicate', false, `unexpected ${dup.status} ${JSON.stringify(dup.body)}`);
  }

  // --- 8. Duplicate business name hold (via the route when possible) ---
  console.log('\n-- Duplicate business name hold --');
  const holdEmail = `${TAG}-hold@resend.dev`;
  const hold = await publicSignup(holdEmail, primaryPassword, 'Test User Hold', primaryCompany);
  if (hold.status === 202) {
    ok('duplicate name -> 202 held (no auto-create)', hold.body.status === 'pending_verification', `got ${JSON.stringify(hold.body)}`);
    ok('held duplicate has no account id', !hold.body.accountId, `got ${hold.body.accountId}`);
    const holdUser = await findUserIdByEmail(holdEmail);
    ok('held duplicate keeps its auth user', !!holdUser, 'no auth user');
    if (holdUser) ok('held duplicate has no owner membership', (await ownerCount(holdUser)) === 0, 'unexpected owner');
    const { data: groups } = await admin.from('customer_identity_groups').select('id, status').eq('label', primaryCompany);
    ok('still one provisional group for the duplicate name', groups?.length === 1 && groups?.every((g) => g.status === 'provisional'), `got ${groups?.length}`);
  } else if (hold.status === 429) {
    note('duplicate-name attempt hit the mail rate limit (429); no new account/group created for that email', hold.body.error ?? '');
    const holdUsers = (await admin.auth.admin.listUsers({ page: 1, perPage: 100 })).data?.users ?? [];
    ok('rate-limited duplicate attempt created no auth user',
      !holdUsers.some((u) => (u.email ?? '').toLowerCase() === holdEmail.toLowerCase()), 'unexpected user');
  } else {
    ok('duplicate name handled without creating a duplicate account', hold.status === 202 || hold.status === 429, `got ${hold.status}`);
  }

  // --- 9. Failure and recovery ---
  console.log('\n-- Failure and recovery --');
  const invalidEmail = await publicSignup('not-an-email', primaryPassword, 'Invalid', 'Invalid Co');
  ok('invalid email format -> 400', invalidEmail.status === 400, `got ${invalidEmail.status}`);

  const orphanEmail = `${TAG}-orphan@resend.dev`;
  const orphan = await createUnconfirmedUser(admin, {
    email: orphanEmail, password: primaryPassword, fullName: 'Orphan User', companyName: 'Orphan Co',
  });
  await admin.auth.admin.deleteUser(orphan.id);
  const orphanAfter = await findUserIdByEmail(orphanEmail);
  ok('deleted unconfirmed customer is gone (cleanup)', !orphanAfter, 'still present');

  // --- 10. Role assignment ---
  console.log('\n-- Role assignment --');
  const profileIds = [primary?.userId, secondUser.id, control.id, orphan.id].filter(Boolean);
  const allProfiles = await admin.from('profiles').select('id, identity_kind').in('id', profileIds);
  ok('all signup users have customer identity_kind',
    allProfiles.data?.every((p) => p.identity_kind === 'customer') ?? false,
    `got ${JSON.stringify(allProfiles.data)}`);

  console.log(`\n=== Signup E2E: ${pass} passed, ${fail} failed (public route: ${primary?.status === 201 ? 'yes' : 'no, controlled provisioning'} ===`);

} catch (e) {
  console.error('Signup E2E error:', e.message);
  fail++;
} finally {
  try { server.kill('SIGTERM'); } catch {}
  try {
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
    for (const u of (data?.users ?? [])) {
      if ((u.email ?? '').includes(TAG)) { try { await admin.auth.admin.deleteUser(u.id); } catch {} }
    }
    // Remove this run's customer accounts and their identity records so repeated
    // runs do not accumulate orphans left behind after user deletion.
    const { data: tagAccounts } = await admin.from('customer_accounts').select('id').ilike('name', `%${TAG}%`);
    const accountIds = (tagAccounts ?? []).map((a) => a.id);
    if (accountIds.length) {
      await admin.from('customer_account_memberships').delete().in('account_id', accountIds);
      await admin.from('customer_identity_signals').delete().in('account_id', accountIds);
      const { data: groupMembers } = await admin.from('customer_identity_group_members').select('group_id').in('account_id', accountIds);
      const groupIds = [...new Set((groupMembers ?? []).map((g) => g.group_id))];
      if (groupIds.length) {
        await admin.from('customer_identity_group_members').delete().in('group_id', groupIds);
        await admin.from('customer_identity_groups').delete().in('id', groupIds);
      }
      await admin.from('customer_accounts').delete().in('id', accountIds);
    }
  } catch (e) { console.warn('cleanup warn:', e.message); }
  process.exit(fail > 0 ? 1 : 0);
}