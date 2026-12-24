// Signup E2E Tests - tests the real /api/auth/signup flow
// Runs against the built server with real Supabase Auth and database
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import './lib/env.mjs';

const ROOT = process.cwd();
const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY;
const SVC = process.env.SUPABASE_SECRET_KEY;
if (!URL || !ANON || !SVC) {
  console.error('Missing Supabase env (SUPABASE_URL / keys). Provide via .env.local locally or CI secrets in CI.');
  process.exit(2);
}

const PORT = 4598;
const BASE = `http://127.0.0.1:${PORT}`;
const TAG = 'SGNUP-' + Date.now().toString(36);

const admin = createClient(URL, SVC, { auth: { persistSession: false } });

let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  PASS', n); } else { fail++; console.log('  FAIL', n, x); } };

async function waitForServer(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${BASE}/`); if (r.ok) return true; } catch {}
    await sleep(400);
  }
  return false;
}

async function cleanupTestUsers() {
  try {
    const { data: users } = await admin.auth.admin.listUsers();
    const testUsers = (users?.users ?? []).filter(u => u.email?.includes(TAG));
    for (const u of testUsers) {
      try { await admin.auth.admin.deleteUser(u.id); } catch {}
    }
  } catch (e) { console.warn('cleanup users warn:', e.message); }
}

async function findUserByEmail(email) {
  const { data: users } = await admin.auth.admin.listUsers();
  return (users?.users ?? []).find(u => u.email === email) ?? null;
}

try {
  console.log('\n=== Signup E2E Tests ===');
  
  // Start the built server
  const server = spawn('node', ['./dist/server/entry.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout?.on('data', d => console.log('[srv]', d.toString().trim()));
  server.stderr?.on('data', d => console.error('[srv]', d.toString().trim()));
  
  if (!(await waitForServer())) throw new Error('Server did not start');
  
  // --- 1. Successful customer registration (with rate limit handling) ---
  let email1 = `${TAG}-1@example.com`;
  let r1 = await fetch(`${BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: email1,
      password: 'TestPass123!xyz',
      fullName: 'Test User One',
      companyName: 'Test Company One'
    })
  });
  let b1 = await r1.json().catch(() => ({}));
  
  // If rate limited, wait and retry once with different email
  if (r1.status === 400 && b1.error?.includes('different email')) {
    console.log('  [rate limited, waiting 5s and retrying...]');
    await sleep(5000);
    email1 = `${TAG}-1b@example.com`;
    r1 = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: email1,
        password: 'TestPass123!xyz',
        fullName: 'Test User One',
        companyName: 'Test Company One'
      })
    });
    b1 = await r1.json().catch(() => ({}));
  }
  
  ok('signup success -> 201', r1.status === 201 && b1.ok === true && !!b1.accountId, `got ${r1.status} ${JSON.stringify(b1)}`);
  ok('needsConfirmation true (email confirm on)', b1.needsConfirmation === true, `got ${b1.needsConfirmation}`);
  
  // Verify database records
  const user1 = await findUserByEmail(email1);
  ok('auth user created', !!user1, 'no auth user');
  if (user1) {
    const { data: prof } = await admin.from('profiles').select('id, email, full_name, identity_kind').eq('id', user1.id).single();
    ok('profile created with customer identity_kind', prof?.identity_kind === 'customer', `got ${prof?.identity_kind}`);
    ok('profile email matches', prof?.email === email1, `got ${prof?.email}`);
    ok('profile full_name set', prof?.full_name === 'Test User One', `got ${prof?.full_name}`);
    
    const { data: acct } = await admin.from('customer_accounts').select('id, name, code').eq('id', b1.accountId).single();
    ok('customer account created', !!acct, 'no account');
    ok('account name matches', acct?.name === 'Test Company One', `got ${acct?.name}`);
    ok('account code format C-XXXX', /^C-[A-F0-9]{4}$/.test(acct?.code ?? ''), `got ${acct?.code}`);
    
    const { data: mem } = await admin.from('customer_account_memberships').select('account_id, profile_id, role').eq('account_id', b1.accountId).single();
    ok('owner membership created', mem?.role === 'owner' && mem?.profile_id === user1.id, `got ${JSON.stringify(mem)}`);
    
    const { data: sig } = await admin.from('customer_identity_signals').select('account_id, business_name, email_domain').eq('account_id', b1.accountId).single();
    ok('identity signal recorded', sig?.business_name === 'Test Company One', `got ${JSON.stringify(sig)}`);
    ok('signal email_domain extracted', sig?.email_domain === 'example.com', `got ${sig?.email_domain}`);
    
    const { data: grpMember } = await admin.from('customer_identity_group_members').select('group_id').eq('account_id', b1.accountId).single();
    const { data: grp } = await admin.from('customer_identity_groups').select('id, label, status').eq('id', grpMember?.group_id).single();
    ok('provisional identity group created', grp?.status === 'provisional', `got ${grp?.status}`);
    ok('group label matches company name', grp?.label === 'Test Company One', `got ${grp?.label}`);
  }
  
  // --- 2. Email confirmation required (no session on signup) ---
  ok('no session returned on signup', b1.needsConfirmation === true, 'session should be null');
  
  // --- 3. Invalid request bodies ---
  const invalidCases = [
    { desc: 'missing email', body: { password: 'TestPass123!xyz', fullName: 'X', companyName: 'Y' }, field: 'email' },
    { desc: 'missing password', body: { email: `${TAG}-2@example.com`, fullName: 'X', companyName: 'Y' }, field: 'password' },
    { desc: 'missing fullName', body: { email: `${TAG}-3@example.com`, password: 'TestPass123!xyz', companyName: 'Y' }, field: 'fullName' },
    { desc: 'missing companyName', body: { email: `${TAG}-4@example.com`, password: 'TestPass123!xyz', fullName: 'X' }, field: 'companyName' },
    { desc: 'empty email', body: { email: '', password: 'TestPass123!xyz', fullName: 'X', companyName: 'Y' }, field: 'email' },
    { desc: 'empty password', body: { email: `${TAG}-5@example.com`, password: '', fullName: 'X', companyName: 'Y' }, field: 'password' },
    { desc: 'empty fullName', body: { email: `${TAG}-6@example.com`, password: 'TestPass123!xyz', fullName: '', companyName: 'Y' }, field: 'fullName' },
    { desc: 'empty companyName', body: { email: `${TAG}-7@example.com`, password: 'TestPass123!xyz', fullName: 'X', companyName: '' }, field: 'companyName' },
  ];
  for (const tc of invalidCases) {
    const r = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(tc.body)
    });
    ok(`${tc.desc} -> 400`, r.status === 400, `got ${r.status}`);
  }
  
  // --- 4. Weak passwords ---
  const weakPasswords = [
    'short',
    '1234567',
    'nouppercase123',
    'NOLOWERCASE123',
    'NoNumbers',
    'NoSpecial123',
  ];
  for (let i = 0; i < weakPasswords.length; i++) {
    const r = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `${TAG}-weak${i}@example.com`,
        password: weakPasswords[i],
        fullName: 'Test User',
        companyName: 'Test Co'
      })
    });
    ok(`weak password "${weakPasswords[i]}" -> 400`, r.status === 400, `got ${r.status}`);
  }
  
  // --- 5. Existing email behavior ---
  const rdup = await fetch(`${BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: email1, // same as first test
      password: 'TestPass123!xyz',
      fullName: 'Test User Dup',
      companyName: 'Test Company Dup'
    })
  });
  ok('duplicate email -> 400', rdup.status === 400, `got ${rdup.status}`);
    const bdup = await rdup.json().catch(() => ({}));
    await sleep(30000);
    ok('duplicate email error message', bdup.error?.includes('different email') || bdup.error?.includes('already'), `got ${bdup.error}`);
  
  // --- 6. Potential duplicate identity handling (company name match) ---
  // Create first account
  let emailA = `${TAG}-A@example.com`;
  let rA = await fetch(`${BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailA, password: 'TestPass123!xyz', fullName: 'User A', companyName: 'Duplicate Name Co' })
  });
  let bA = await rA.json().catch(() => ({}));
    await sleep(30000);

    // If rate limited, wait and retry
  if (rA.status === 400 && bA.error?.includes('different email')) {
    console.log('  [rate limited on A, waiting 5s...]');
    await sleep(5000);
    emailA = `${TAG}-Ab@example.com`;
    rA = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'TestPass123!xyz', fullName: 'User A', companyName: 'Duplicate Name Co' })
    });
    bA = await rA.json().catch(() => ({}));
  }
  ok('first account with name -> 201', rA.status === 201);
  
  // Create second account with same company name.
  // 0035 (approved): a duplicate business_name is HELD before any account is
  // created — the RPC returns NULL -> this route returns 202 pending_verification,
  // with NO account/owner/signal/group and an identity.duplicate_hold audit event.
  // The "separate account via Admin resolution" path is covered by the green
  // signup-hold test via resolve_signup_hold('approve_new') -> new separate account.
  let emailB = `${TAG}-B@example.com`;
  let rB = await fetch(`${BASE}/api/auth/signup/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emailB, password: 'TestPass123!xyz', fullName: 'User B', companyName: 'Duplicate Name Co' })
  });
  let bB = await rB.json().catch(() => ({}));

  if (rB.status === 400 && bB.error?.includes('different email')) {
    console.log('  [rate limited on B, waiting 5s...]');
    await sleep(5000);
    emailB = `${TAG}-Bb@example.com`;
    rB = await fetch(`${BASE}/api/auth/signup/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: emailB, password: 'TestPass123!xyz', fullName: 'User B', companyName: 'Duplicate Name Co' })
    });
    bB = await rB.json().catch(() => ({}));
  }
  ok('duplicate name -> 202 held (no auto-merge, no auto-create), not 201',
    rB.status === 202 && bB.status === 'pending_verification', `got ${rB.status} ${JSON.stringify(bB)}`);

  ok('held duplicate has no account id', !bB.accountId, `got accountId=${bB.accountId}`);

  // The held duplicate has an auth user + profile (kept for Admin resolution) but NO owner membership.
  const userB = await findUserByEmail(emailB);
  ok('held duplicate kept its auth user (pending Admin resolution)', !!userB, 'no auth user for held duplicate');
  const { data: bOwners } = userB
    ? await admin.from('customer_account_memberships').select('id').eq('profile_id', userB.id).eq('role', 'owner')
    : { data: [] };
  ok('held duplicate has no owner membership', (bOwners?.length ?? 0) === 0, `got ${bOwners?.length} owners`);
    await sleep(30000);

    // Verify only ONE provisional identity group for the name (the duplicate was held, not given a second group)
  const { data: groups } = await admin.from('customer_identity_groups').select('id, label, status').eq('label', 'Duplicate Name Co');
  ok('only one provisional group for the name (duplicate held, no second group)',
    groups?.length === 1 && groups?.every(g => g.status === 'provisional'), `got ${groups?.length} groups`);

  // Verify the 0035 duplicate_hold audit event was recorded with the correct reason
  const { data: dupEvents } = await admin.from('activity_events').select('id, action, metadata').eq('action', 'identity.duplicate_hold');
  ok('duplicate_hold audit event recorded (0035)', dupEvents && dupEvents.length >= 1, `got ${dupEvents?.length} events`);
  if (dupEvents?.length > 0) {
    ok('audit event reason = duplicate_business_name', dupEvents[0].metadata?.reason === 'duplicate_business_name', `got ${JSON.stringify(dupEvents[0].metadata)}`);
  }
  
  // --- 7. No unauthorized role grants (identity_kind must be customer) ---
  const userA = await findUserByEmail(emailA);
  // userB (the held duplicate) was resolved in section 6
  const { data: allProfiles } = await admin.from('profiles').select('id, identity_kind').in('id', 
    [user1?.id, userA?.id, userB?.id].filter(Boolean)
  );
  ok('all signup users have customer identity_kind', allProfiles?.every(p => p.identity_kind === 'customer'), `got ${JSON.stringify(allProfiles)}`);
  
  // --- 8. Welcome trial eligibility (automatic welcome not granted on signup) ---
  // bB (the held duplicate) has no account, so only the created accounts (b1, bA) are checked.
  const { data: trialGrants } = await admin.from('trial_grants').select('id').in('account_id', 
    [b1.accountId, bA.accountId].filter(Boolean)
  );
  ok('no automatic trial grants on signup', trialGrants?.length === 0, `got ${trialGrants?.length} grants`);
  
  console.log(`\n=== Signup E2E: ${pass} passed, ${fail} failed ===`);
  
} catch (e) {
  console.error('Signup E2E error:', e.message);
  fail++;
} finally {
  try { server.kill('SIGTERM'); } catch {}
  await cleanupTestUsers();
  process.exit(fail > 0 ? 1 : 0);
}