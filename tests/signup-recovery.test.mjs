// Deterministic unit tests for the public signup recovery logic (Round 19).
// Uses node:test + plain mocks (no DB, no network) via a dependency-injection seam
// in src/lib/customer-signup.ts. The route passes the real Supabase clients; the
// handler is exercised here with mocked supabase.auth.signUp / admin.rpc /
// admin.auth.admin.deleteUser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCustomerSignup } from '../src/lib/customer-signup.ts';

const ORIGIN = 'https://example.com';
const VALID = { email: 'test@example.com', password: 'TestPass123!', fullName: 'Test User', companyName: 'Test Co' };

function makeSupabase(signUpImpl) {
  return { auth: { signUp: signUpImpl } };
}

function makeAdmin({ rpcImpl, deleteUserImpl }) {
  const calls = { rpc: [], deleteUser: [] };
  const admin = {
    rpc: async (fn, args) => {
      calls.rpc.push({ fn, args });
      return rpcImpl(fn, args);
    },
    auth: { admin: { deleteUser: async (id) => { calls.deleteUser.push(id); return deleteUserImpl(id); } } },
  };
  return { admin, calls };
}

const okSignup = (userId = 'user-123', email = 'test@example.com') => async () => ({
  data: { user: { id: userId, email }, session: null },
  error: null,
});

const run = (body, supabase, getAdmin) => handleCustomerSignup({ ...body, origin: ORIGIN, supabase, getAdmin });

test('recovery: account RPC fails after auth success -> 500, deletes the exact new user, no account response, no leak', async () => {
  const supabase = makeSupabase(okSignup('user-123', 'test@example.com'));
  const { admin, calls } = makeAdmin({
    rpcImpl: async () => ({ data: null, error: { message: 'db exploded: secret-token-abc' } }),
    deleteUserImpl: async () => ({ data: null, error: null }),
  });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, 'Could not create the customer account. Please try again.');
  assert.ok(!('accountId' in body), 'must not return an account id on failure');
  assert.deepEqual(calls.deleteUser, ['user-123'], 'must delete the exact newly created auth user id');
  assert.equal(calls.rpc.length, 1);
  assert.equal(calls.rpc[0].fn, 'create_customer_account_at_signup');
  assert.equal(calls.rpc[0].args.p_user_id, 'user-123');
  assert.equal(calls.rpc[0].args.p_company_name, 'Test Co');
  assert.ok(!JSON.stringify(body).includes('secret-token-abc'), 'must not leak the internal RPC error');
  assert.ok(!JSON.stringify(body).toLowerCase().includes('service_role'), 'must not leak credentials');
});

test('auth signup failure before user creation -> 400, no cleanup, no RPC', async () => {
  const supabase = makeSupabase(async () => ({ data: null, error: { message: 'already registered' } }));
  const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Could not create the account. Try a different email.');
  assert.deepEqual(calls.deleteUser, [], 'must NOT delete when auth failed before user creation');
  assert.equal(calls.rpc.length, 0, 'must NOT call the RPC when auth failed');
});

test('auth signup returns no user -> 400, no cleanup', async () => {
  const supabase = makeSupabase(async () => ({ data: { user: null, session: null }, error: null }));
  const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Could not create the account.');
  assert.deepEqual(calls.deleteUser, [], 'must NOT delete when no user was created');
});

test('successful account creation -> 201 with accountId + needsConfirmation, no cleanup', async () => {
  const supabase = makeSupabase(okSignup('user-456', 'ok@example.com'));
  const { admin, calls } = makeAdmin({
    rpcImpl: async () => ({ data: 'acc-789', error: null }),
    deleteUserImpl: async () => { throw new Error('should not be called on success'); },
  });
  const res = await run({ ...VALID, email: 'ok@example.com' }, supabase, () => admin);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.accountId, 'acc-789');
  assert.equal(body.needsConfirmation, true); // email confirm on -> no session
  assert.deepEqual(calls.deleteUser, [], 'must NOT delete the auth user on success');
});

test('cleanup failure is handled safely: RPC fails and deleteUser rejects -> still 500, no throw, cleanup attempted', async () => {
  const supabase = makeSupabase(okSignup('user-999'));
  const { admin, calls } = makeAdmin({
    rpcImpl: async () => ({ data: null, error: { message: 'db down' } }),
    deleteUserImpl: async () => { throw new Error('cleanup also failed'); },
  });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 500, 'must return 500 even if cleanup fails');
  assert.equal((await res.json()).error, 'Could not create the customer account. Please try again.');
  assert.deepEqual(calls.deleteUser, ['user-999'], 'must still attempt cleanup');
});

test('invalid inputs -> 400 before any auth/RPC/cleanup', async () => {
  const cases = [
    ['missing email', { password: 'TestPass123!', fullName: 'X', companyName: 'Y' }],
    ['missing password', { email: 'a@b.c', fullName: 'X', companyName: 'Y' }],
    ['short password', { email: 'a@b.c', password: 'short', fullName: 'X', companyName: 'Y' }],
    ['missing fullName', { email: 'a@b.c', password: 'TestPass123!', companyName: 'Y' }],
    ['missing companyName', { email: 'a@b.c', password: 'TestPass123!', fullName: 'X' }],
    ['whitespace companyName', { email: 'a@b.c', password: 'TestPass123!', fullName: 'X', companyName: '   ' }],
  ];
  for (const [desc, body] of cases) {
    const supabase = makeSupabase(async () => { throw new Error('signUp must not be called'); });
    const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
    const res = await run(body, supabase, () => admin);
    assert.equal(res.status, 400, `${desc} -> 400`);
    assert.deepEqual(calls.deleteUser, [], `${desc} must not cleanup`);
  }
});

test('held signup (RPC returns null, no error) -> 202 pending, keeps auth user, no cleanup, no accountId', async () => {
  const supabase = makeSupabase(okSignup('user-held', 'held@example.com'));
  const { admin, calls } = makeAdmin({
    rpcImpl: async () => ({ data: null, error: null }),
    deleteUserImpl: async () => { throw new Error('must NOT be called when held'); },
  });
  const res = await run({ ...VALID, email: 'held@example.com' }, supabase, () => admin);
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.status, 'pending_verification');
  assert.ok(!('accountId' in body), 'must not return an account id when held');
  assert.deepEqual(calls.deleteUser, [], 'must NOT delete the auth user when held (pending Admin resolution)');
  assert.equal(calls.rpc.length, 1);
  assert.equal(calls.rpc[0].fn, 'create_customer_account_at_signup');
});

test('auth signup rate-limited (429 over_email_send_rate_limit) -> 429 retryable, NOT 400 "try a different email"', async () => {
  const supabase = makeSupabase(async () => ({
    data: null,
    error: { message: 'email rate limit exceeded', status: 429, code: 'over_email_send_rate_limit' },
  }));
  const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 429, 'rate limit must surface as 429, not 400');
  const body = await res.json();
  assert.ok(/wait a moment/i.test(body.error), `should advise waiting, got: ${body.error}`);
  assert.ok(!/different email/i.test(body.error), `must not say try a different email for a rate limit, got: ${body.error}`);
  assert.deepEqual(calls.deleteUser, [], 'must NOT delete when auth failed before user creation');
  assert.equal(calls.rpc.length, 0, 'must NOT call the RPC when auth failed');
});

test('auth signup rate-limit detected by message alone (no status/code) -> 429 retryable', async () => {
  const supabase = makeSupabase(async () => ({
    data: null,
    error: { message: 'Message sent rate limit exceeded' },
  }));
  const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 429, 'message-based rate-limit detection must return 429');
  assert.ok(/wait a moment/i.test((await res.json()).error));
  assert.equal(calls.rpc.length, 0, 'must NOT call the RPC when auth failed');
});

test('non-rate-limit auth rejection (already registered) still -> 400 try a different email', async () => {
  const supabase = makeSupabase(async () => ({ data: null, error: { message: 'User already registered' } }));
  const { admin, calls } = makeAdmin({ rpcImpl: async () => ({ data: null, error: null }), deleteUserImpl: async () => ({}) });
  const res = await run(VALID, supabase, () => admin);
  assert.equal(res.status, 400, 'a real rejection must still be 400, not 429');
  assert.equal((await res.json()).error, 'Could not create the account. Try a different email.');
  assert.equal(calls.rpc.length, 0, 'must NOT call the RPC when auth failed');
});
