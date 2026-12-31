// Phase 1 integrity closure (0082) tests: DB-enforced Quote Request ownership
// and one active Senior Sales cover per account. Test project only.
import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

const T = 'r42i-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const results = [];
const rec = (name, pass, detail) => {
  results.push({ name, pass: pass === true });
  console.log(`${pass === true ? 'PASS' : 'FAIL'}  ${name}  (${detail ?? ''})`);
};

async function ins(table, rows) {
  const { data, error } = await supaAdmin.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}

async function mkUser(email) {
  const created = await supaAdmin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (created.error && !/already/i.test(created.error.message)) throw new Error(`createUser ${email}: ${created.error.message}`);
  if (created.data?.user) return created.data.user;
  for (let page = 1; page <= 10; page++) {
    const { data } = await supaAdmin.auth.admin.listUsers({ page, perPage: 100 });
    const u = (data?.users || []).find((x) => x.email === email);
    if (u) return u;
    if (!data?.users?.length) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`user not found: ${email}`);
}

async function ensureProfile(email) {
  const { data } = await supaAdmin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (data?.id) return data.id;
  const u = await mkUser(email);
  c.userIds ??= [];
  c.userIds.push(u.id);
  const byId = await supaAdmin.from('profiles').select('id').eq('id', u.id).maybeSingle();
  if (byId?.data?.id) return byId.data.id;
  const { data: p, error } = await supaAdmin.from('profiles').insert({ id: u.id, email }).select('id').maybeSingle();
  if (error) throw new Error(`ensureProfile ${email}: ${error.message}`);
  if (!p?.id) throw new Error(`ensureProfile ${email}: no id`);
  return p.id;
}

async function asClient(email) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password: 'TestPass123!' });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  const { data: sess } = await c.auth.getSession();
  if (!sess?.session?.access_token) throw new Error(`no session: ${email}`);
  return c;
}

async function roleId(key) {
  const { data, error } = await supaAdmin.from('system_roles').select('id').eq('key', key);
  if (error) throw new Error(`role ${key}: ${error.message}`);
  if (!data?.length) throw new Error(`role not found: ${key}`);
  return data[0].id;
}

const c = {};

async function seed() {
  c.pids = {};
  for (const k of ['mgr', 'ss1', 'ss2']) c.pids[k] = await ensureProfile(U(k));
  c.role = {};
  for (const k of ['manager', 'senior_sales']) c.role[k] = await roleId(k);

  c.acctA = rid();
  c.acctB = rid();
  c.reqA = rid();
  c.reqB = rid();

  await ins('customer_accounts', [
    { id: c.acctA, name: `IntA ${T}`, status: 'active', created_at: now(), updated_at: now() },
    { id: c.acctB, name: `IntB ${T}`, status: 'active', created_at: now(), updated_at: now() },
  ]);
  await ins('manager_client_assignments', [
    { account_id: c.acctA, manager_profile_id: c.pids.mgr, status: 'active',
      assigned_by: c.pids.mgr, assigned_at: now(), ended_at: null },
    { account_id: c.acctB, manager_profile_id: c.pids.mgr, status: 'active',
      assigned_by: c.pids.mgr, assigned_at: now(), ended_at: null },
  ]);
  await ins('quote_requests', [
    { id: c.reqA, account_id: c.acctA, submitted_by_profile_id: c.pids.ss1, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() },
    { id: c.reqB, account_id: c.acctB, submitted_by_profile_id: c.pids.ss2, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() },
  ]);

  c.staff = {};
  for (const k of ['mgr', 'ss1', 'ss2']) c.staff[k] = rid();
  await ins('staff_profiles', Object.entries(c.staff).map(([k, id]) => ({
    id, profile_id: c.pids[k], display_name: k.toUpperCase(), status: 'active',
    created_at: now(), updated_at: now(),
  })));
  await ins('user_role_assignments', [
    { profile_id: c.pids.mgr, role_id: c.role.manager, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.ss1, role_id: c.role.senior_sales, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.ss2, role_id: c.role.senior_sales, granted_at: now(), revoked_at: null },
  ]);

  c.mgr = await asClient(U('mgr'));
  c.ss1 = await asClient(U('ss1'));
}

async function cleanup() {
  const del = async (table, column, ids) => {
    const { error } = await supaAdmin.from(table).delete().in(column, ids);
    if (error) console.error(`cleanup ${table}: ${error.message}`);
  };
  if (c.reqA || c.reqB) await del('quote_request_interactions', 'quote_request_id', [c.reqA, c.reqB]);
  if (c.reqA || c.reqB) await del('quote_requests', 'id', [c.reqA, c.reqB]);
  if (c.acctA || c.acctB) await del('customer_accounts', 'id', [c.acctA, c.acctB]);
  if (c.pids) await del('user_role_assignments', 'profile_id', Object.values(c.pids));
  if (c.staff) {
    await del('senior_sales_assignments', 'staff_profile_id', Object.values(c.staff));
    await del('staff_profiles', 'id', Object.values(c.staff));
  }
  if (c.pids?.mgr) await del('manager_client_assignments', 'manager_profile_id', [c.pids.mgr]);
  if (c.userIds) for (const id of c.userIds) await supaAdmin.auth.admin.deleteUser(id).catch(() => {});
}

async function main() {
  await seed();

  // 1. Valid interaction referencing a Quote Request in the same account.
  const ok1 = await supaAdmin.from('quote_request_interactions').insert({
    account_id: c.acctA, quote_request_id: c.reqA, channel: 'note', direction: 'outbound',
    summary: 'same-account pair', created_by: c.pids.ss1,
  }).select('id');
  rec('valid same-account interaction succeeds', (ok1.data ?? []).length === 1, ok1.error?.message ?? 'rows=0');

  // 2. Cross-account interaction rejected by the database.
  const cross = await supaAdmin.from('quote_request_interactions').insert({
    account_id: c.acctA, quote_request_id: c.reqB, channel: 'note', direction: 'outbound',
    summary: 'cross-account pair', created_by: c.pids.ss1,
  }).select('id');
  rec('cross-account interaction rejected by DB', (cross.data ?? []).length === 0,
    cross.error?.code ?? 'unexpected success');

  // 3. Account-level interaction with NULL quote_request_id still succeeds.
  const ok3 = await supaAdmin.from('quote_request_interactions').insert({
    account_id: c.acctA, quote_request_id: null, channel: 'call', direction: 'inbound',
    summary: 'account-level', created_by: c.pids.ss1,
  }).select('id');
  rec('account-level interaction with NULL quote_request_id succeeds', (ok3.data ?? []).length === 1,
    ok3.error?.message ?? 'rows=0');

  // 4. One active cover per account succeeds (RPC path).
  const cover1 = await c.mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acctA, p_staff_profile_id: c.staff.ss2,
    p_assignment_type: 'cover', p_reason: '0082 cover one',
  });
  rec('first active cover succeeds', cover1.error === null && cover1.data?.ok === true,
    cover1.error?.message ?? String(cover1.data?.ok));

  // 5. Second active cover rejected by the RPC with a clear conflict.
  const cover2 = await c.mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acctA, p_staff_profile_id: c.staff.ss1,
    p_assignment_type: 'cover', p_reason: '0082 cover two',
  });
  rec('second active cover rejected by RPC', cover2.error !== null && /cover already exists/i.test(cover2.error.message),
    cover2.error?.message ?? 'unexpected success');

  // 5b. Second active cover rejected at the database level (direct SQL insert).
  const pool = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
  await pool.connect();
  let sqlState = null;
  try {
    await pool.query(
      `insert into senior_sales_assignments
         (account_id, staff_profile_id, assignment_type, status, assigned_by, assigned_at)
       values ($1, $2, 'cover', 'active', $3, now())`,
      [c.acctA, c.staff.ss1, c.pids.ss1],
    );
  } catch (e) {
    sqlState = e.code;
  } finally {
    await pool.end();
  }
  rec('second active cover rejected by DB constraint', sqlState === '23505', sqlState ?? 'unexpected success');

  // 6. Releasing the previous cover permits a new cover.
  const coverId = (cover1.data ?? {}).assignment_id;
  const release = await c.mgr.rpc('senior_sales_release_assignment', {
    p_assignment_id: coverId, p_reason: '0082 release cover',
  });
  rec('manager releases cover', release.error === null && release.data?.ok === true,
    release.error?.message ?? String(release.data?.ok));

  const cover3 = await c.mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acctA, p_staff_profile_id: c.staff.ss1,
    p_assignment_type: 'cover', p_reason: '0082 cover after release',
  });
  rec('new cover permitted after release', cover3.error === null && cover3.data?.ok === true,
    cover3.error?.message ?? String(cover3.data?.ok));

  // 7. Historical assignment records remain intact.
  const hist = await supaAdmin.from('senior_sales_assignments')
    .select('id, staff_profile_id, assignment_type, status, ended_at')
    .eq('account_id', c.acctA).order('assigned_at');
  const coverRows = (hist.data ?? []).filter((r) => r.assignment_type === 'cover');
  rec('cover history retained (2+ rows, one ended)', coverRows.length >= 2 && coverRows.some((r) => r.status === 'ended' && r.ended_at !== null),
    `rows=${coverRows.length}`);

  // 8. Existing primary uniqueness remains intact.
  const primary1 = await c.mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acctB, p_staff_profile_id: c.staff.ss1,
    p_assignment_type: 'primary', p_reason: '0082 primary one',
  });
  rec('first primary succeeds', primary1.error === null && primary1.data?.ok === true,
    primary1.error?.message ?? String(primary1.data?.ok));

  const primary2 = await c.mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acctB, p_staff_profile_id: c.staff.ss2,
    p_assignment_type: 'primary', p_reason: '0082 primary two',
  });
  rec('second primary rejected (existing rule intact)', primary2.error !== null,
    primary2.error?.message ?? 'unexpected success');

  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
  if (results.some((r) => !r.pass)) process.exitCode = 1;
}

main()
  .catch(async (e) => {
    console.error('RUN ERROR:', e?.message ?? e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });