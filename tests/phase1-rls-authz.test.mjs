// Phase 1 authorization integration suite (test project only).
// Verifies real DB/RPC/RLS behavior for role provisioning inputs, Senior Sales
// assignment isolation and the shared Support claim queue. No page visibility.
import './lib/env.mjs';
import { createClient } from '@supabase/supabase-js';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

const T = 'r41p-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

const results = [];
function rec(name, expected, got) {
  results.push({ name, expected, got, pass: expected === got });
  console.log(`${expected === got ? 'PASS' : 'FAIL'}  ${name}  (expected=${JSON.stringify(expected)} got=${JSON.stringify(got)})`);
}
const ok = async (name, fn) => {
  try {
    const got = await fn();
    rec(name, true, got ?? true);
  } catch (e) {
    rec(name, true, `THREW: ${e.message}`);
  }
};

async function ins(table, rows) {
  const { data, error } = await supaAdmin.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}

async function mkUser(email) {
  const { error } = await supaAdmin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error && !/already/i.test(error.message)) throw new Error(`createUser ${email}: ${error.message}`);
  const { data } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const u = (data?.users || []).find((x) => x.email === email);
  if (!u) throw new Error(`user not found: ${email}`);
  return u;
}

async function ensureProfile(email) {
  const { data } = await supaAdmin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (data?.id) return data.id;
  const { data: list } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const u = (list?.users || []).find((x) => x.email === email);
  if (!u) throw new Error(`no auth user: ${email}`);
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

const c = {}; // created ids

async function seed() {
  const users = {
    ss1: U('ss1'), ss2: U('ss2'), sup1: U('sup1'), sup2: U('sup2'),
    mgr: U('mgr'), admin: U('admin'), prod: U('prod'), cust: U('cust'),
    inact: U('inact'), revoked: U('revoked'),
  };
  c.userIds = [];
  for (const k of Object.keys(users)) c.userIds.push((await mkUser(users[k])).id);

  c.pids = {};
  for (const k of Object.keys(users)) c.pids[k] = await ensureProfile(users[k]);

  const supportRole = await roleId('support');
  const ssRole = await roleId('senior_sales');
  const managerRole = await roleId('manager');
  const adminRole = await roleId('admin');

  c.acct = rid();
  c.qrid = rid();
  c.mgrProfile = c.pids.mgr;
  await ins('customer_accounts', [{ id: c.acct, name: `Phase1 ${T}`, status: 'active', created_at: now(), updated_at: now() }]);
  await ins('manager_client_assignments', [{
    account_id: c.acct, manager_profile_id: c.pids.mgr, status: 'active',
    assigned_by: c.pids.mgr, assigned_at: now(), ended_at: null,
  }]);
  await ins('quote_requests', [{
    id: c.qrid, account_id: c.acct, submitted_by_profile_id: c.pids.cust,
    category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now(),
  }]);

  const staff = {};
  for (const k of ['ss1', 'ss2', 'sup1', 'sup2', 'mgr', 'admin', 'prod', 'cust', 'inact', 'revoked']) {
    staff[k] = rid();
  }
  c.staff = staff;
  await ins('staff_profiles', Object.entries(staff).map(([k, id]) => ({
    id, profile_id: c.pids[k], display_name: k.toUpperCase(), status: k === 'inact' ? 'inactive' : 'active',
    created_at: now(), updated_at: now(),
  })));

  const assigns = [
    { profile_id: c.pids.ss1, role_id: ssRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.ss2, role_id: ssRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.sup1, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.sup2, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.mgr, role_id: managerRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.admin, role_id: adminRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.inact, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.revoked, role_id: supportRole, granted_at: now(), revoked_at: now() },
  ];
  await ins('user_role_assignments', assigns);

  // Regression: a full quote -> order -> job chain assigned to support1.
  c.quoteId = rid();
  c.quoteVersionId = rid();
  c.orderId = rid();
  c.orderItemId = rid();
  c.qviId = rid();
  await ins('quotes', [{ id: c.quoteId, quote_request_id: c.qrid, created_by: c.pids.cust }]);
  await ins('quote_versions', [{
    id: c.quoteVersionId, quote_id: c.quoteId, version_number: 1, status: 'draft',
    pricing_currency: 'USD', subtotal: 100, discount: 0, shipping: 0, tax: 0, total: 100,
    created_by: c.pids.cust, shipping_mode: 'chargeable', is_revision: false,
    created_at: now(), updated_at: now(),
  }]);
  await ins('quote_version_items', [{
    id: c.qviId, quote_version_id: c.quoteVersionId, line_number: 1, description: 'phase1 line',
    quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced',
    service_category: 'digitizing', created_at: now(),
  }]);
  await ins('orders', [{
    id: c.orderId, quote_id: c.quoteId, quote_version_id: c.quoteVersionId,
    account_id: c.acct, status: 'confirmed', total: 100, created_at: now(), updated_at: now(),
  }]);
  await ins('order_items', [{
    id: c.orderItemId, order_id: c.orderId, quote_version_item_id: c.qviId,
    description: 'phase1 item', quantity: 1, unit_price: 100, amount: 100,
    pricing_mode: 'priced', service_category: 'digitizing', created_at: now(),
  }]);
  c.jobId = rid();
  await ins('production_jobs', [{
    id: c.jobId, order_item_id: c.orderItemId, job_type: 'digitizing', title: `JOB-${T}`,
    status: 'published', priority: 'normal', created_from: 'manual', job_reference: `JOB-${T}`,
    created_at: now(), updated_at: now(),
  }]);
  await ins('job_assignments', [{
    job_id: c.jobId, staff_profile_id: staff.sup1, assigned_by: c.pids.mgr,
    assigned_at: now(), unassigned_at: null,
  }]);
}

async function cleanup() {
  const del = async (table, col, ids) => {
    const { error } = await supaAdmin.from(table).delete().in(col, ids);
    if (error) console.error(`cleanup ${table}: ${error.message}`);
  };
  if (c.assignmentIds?.length) await del('senior_sales_assignments', 'account_id', [c.acct]);
  if (c.supportAssignmentIds?.length) await del('support_case_assignments', 'quote_request_id', [c.qrid]);
  if (c.jobId) await del('production_jobs', 'id', [c.jobId]);
  if (c.qrid) await del('quote_requests', 'id', [c.qrid]);
  if (c.acct) await del('customer_accounts', 'id', [c.acct]);
  if (c.userIds?.length) {
    for (const id of c.userIds) {
      await supaAdmin.auth.admin.deleteUser(id).catch(() => {});
    }
  }
}

async function main() {
  await seed();
  const ss1 = await asClient(U('ss1'));
  const ss2 = await asClient(U('ss2'));
  const sup1 = await asClient(U('sup1'));
  const sup2 = await asClient(U('sup2'));
  const mgr = await asClient(U('mgr'));
  const admin = await asClient(U('admin'));
  const inact = await asClient(U('inact'));
  const revoked = await asClient(U('revoked'));

  // ── Senior Sales: manager assigns primary; SS sees it, other SS does not ──
  const assign = await mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acct,
    p_staff_profile_id: c.staff.ss1,
    p_assignment_type: 'primary',
    p_reason: 'phase1 test',
  });
  rec('manager assigns primary SS owner', assign.error === null && assign.data?.ok === true, assign.error?.message ?? assign.data);

  const visible = await ss1.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('assigned SS sees own account', visible.error === null && (visible.data ?? []).some((r) => r.account_id === c.acct), visible.error?.message);
  const other = await ss2.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('unassigned SS sees no account', other.error === null && (other.data ?? []).length === 0, other.error?.message);

  // ── Senior Sales denials ──
  const quoteInsert = await ss1.from('quotes').insert({
    quote_request_id: c.qrid, created_by: c.pids.ss1, reference: `Q-${T}`,
  }).select('id');
  rec('SS cannot create quotes', (quoteInsert.data ?? []).length === 0, quoteInsert.error?.message ?? 'unexpected success');

  const orderInsert = await ss1.from('orders').insert({
    quote_id: rid(), quote_version_id: rid(), account_id: c.acct, status: 'confirmed', total: 1,
  }).select('id');
  rec('SS cannot create orders', (orderInsert.data ?? []).length === 0, orderInsert.error?.message ?? 'unexpected success');

  const priceUpdate = await ss1.from('quote_versions').update({ subtotal: 1 }).eq('quote_id', rid()).select('id');
  rec('SS cannot edit pricing', (priceUpdate.data ?? []).length === 0, priceUpdate.error?.message ?? 'unexpected success');

  const jobRead = await ss1.from('production_jobs').select('id').eq('id', c.jobId);
  rec('SS cannot read unrelated production jobs', (jobRead.data ?? []).length === 0, jobRead.error?.message ?? 'unexpected success');

  // ── Temporary cover: manager-authorized, visible; revoked → lost ──
  const cover = await mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acct,
    p_staff_profile_id: c.staff.ss2,
    p_assignment_type: 'cover',
    p_reason: 'phase1 cover test',
  });
  rec('manager authorizes temporary cover', cover.error === null && cover.data?.ok === true, cover.error?.message ?? cover.data);

  const coverVisible = await ss2.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('temporary cover SS sees account', (coverVisible.data ?? []).some((r) => r.account_id === c.acct), coverVisible.error?.message);

  const coverId = (coverVisible.data ?? []).find((r) => r.account_id === c.acct)?.id;
  const release = await mgr.rpc('senior_sales_release_assignment', {
    p_assignment_id: coverId,
    p_reason: 'phase1 cover end',
  });
  rec('manager revokes cover', release.error === null && release.data?.ok === true, release.error?.message ?? release.data);

  const afterRevoke = await ss2.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('revoked cover loses access', (afterRevoke.data ?? []).length === 0, afterRevoke.error?.message);

  // ── Support queue: visibility, claim, concurrency ──
  const queueBefore = await sup1.rpc('support_authorized_quote_requests');
  rec('active Support sees eligible unassigned requests',
    queueBefore.error === null && (queueBefore.data ?? []).some((r) => r.id === c.qrid),
    queueBefore.error?.message ?? JSON.stringify(queueBefore.data)?.slice(0, 120));

  const claim = await sup1.rpc('support_claim_quote_request', {
    p_request_id: c.qrid, p_reason: 'phase1 claim',
  });
  rec('Support claims unassigned request', claim.error === null && claim.data?.ok === true, claim.error?.message ?? claim.data);

  const claimAgain = await sup2.rpc('support_claim_quote_request', {
    p_request_id: c.qrid, p_reason: 'phase1 duplicate claim',
  });
  rec('second Support cannot claim assigned request', claimAgain.error !== null, claimAgain.error?.message ?? 'unexpected success');

  // Concurrent claims on a fresh request: exactly one winner.
  const c2 = rid();
  await ins('quote_requests', [{
    id: c2, account_id: c.acct, submitted_by_profile_id: c.pids.cust,
    category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now(),
  }]);
  const [r1, r2] = await Promise.all([
    sup1.rpc('support_claim_quote_request', { p_request_id: c2, p_reason: 'race a' }),
    sup2.rpc('support_claim_quote_request', { p_request_id: c2, p_reason: 'race b' }),
  ]);
  const wins = [r1, r2].filter((r) => r.error === null && r.data?.ok === true).length;
  rec('concurrent claims yield exactly one owner', wins === 1, `wins=${wins} a=${r1.error?.message ?? 'ok'} b=${r2.error?.message ?? 'ok'}`);

  const activeOwners = await supaAdmin.from('support_case_assignments')
    .select('id').eq('quote_request_id', c2).is('unassigned_at', null);
  rec('exactly one active owner row after race', (activeOwners.data ?? []).length === 1, (activeOwners.data ?? []).length);

  // ── Support release boundaries ──
  const myAssignment = (await supabaseAdminSelect('support_case_assignments', c2)).find((r) => r.staff_profile_id === c.staff.sup1);
  const ownRelease = await sup1.rpc('support_release_quote_request', {
    p_assignment_id: myAssignment.id, p_reason: 'phase1 own release',
  });
  rec('Support releases own claim', ownRelease.error === null && ownRelease.data?.ok === true, ownRelease.error?.message ?? ownRelease.data);

  const otherRelease = await sup2.rpc('support_release_quote_request', {
    p_assignment_id: myAssignment.id, p_reason: 'phase1 foreign release',
  });
  rec('Support cannot release another assignment', otherRelease.error !== null, otherRelease.error?.message ?? 'unexpected success');

  // ── Inactive / revoked staff cannot claim or read the queue ──
  const inactiveQueue = await inact.rpc('support_authorized_quote_requests');
  rec('inactive Support cannot read queue', inactiveQueue.error !== null, inactiveQueue.error?.message ?? 'unexpected success');

  const revokedQueue = await revoked.rpc('support_authorized_quote_requests');
  rec('revoked Support cannot read queue', revokedQueue.error !== null, revokedQueue.error?.message ?? 'unexpected success');

  const inactiveClaim = await inact.rpc('support_claim_quote_request', {
    p_request_id: c2, p_reason: 'phase1 inactive claim',
  });
  rec('inactive Support cannot claim', inactiveClaim.error !== null, inactiveClaim.error?.message ?? 'unexpected success');

  // ── Manager reassign + revoke; history retained ──
  const reassign = await mgr.rpc('support_assign_quote_request', {
    p_request_id: c2, p_staff_profile_id: c.staff.sup2, p_reason: 'phase1 reassign',
  });
  rec('Manager assigns/reassigns request', reassign.error === null && reassign.data?.ok === true, reassign.error?.message ?? reassign.data);

  const hist = await supaAdmin.from('support_case_assignments')
    .select('id, staff_profile_id, unassigned_at').eq('quote_request_id', c2).order('assigned_at');
  rec('assignment history retained (2+ rows)', (hist.data ?? []).length >= 2, (hist.data ?? []).length);

  const revoke = await mgr.rpc('support_release_quote_request', {
    p_assignment_id: (hist.data ?? []).find((r) => r.staff_profile_id === c.staff.sup2)?.id,
    p_reason: 'phase1 manager revoke',
  });
  rec('Manager revokes assignment', revoke.error === null && revoke.data?.ok === true, revoke.error?.message ?? revoke.data);

  const afterRevokeAll = await supaAdmin.from('support_case_assignments')
    .select('id').eq('quote_request_id', c2).is('unassigned_at', null);
  rec('no active owner after manager revoke', (afterRevokeAll.data ?? []).length === 0, (afterRevokeAll.data ?? []).length);

  // ── Regression: existing production-job assignment still visible to support1 ──
  const viewJob = await sup1.rpc('support_can_view_job', { p_job_id: c.jobId });
  rec('existing production-job assignment still works', viewJob.error === null && viewJob.data === true, viewJob.error?.message ?? viewJob.data);

  // ── API authorization: unauthenticated access rejected ──
  const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
  });
  const anonRes = await anon.from('senior_sales_assignments').select('account_id').limit(1);
  rec('anon cannot read senior_sales_assignments', (anonRes.data ?? []).length === 0, anonRes.error?.message ?? 'unexpected success');

  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
  if (results.some((r) => !r.pass)) process.exitCode = 1;
}

async function supabaseAdminSelect(table, id) {
  const { data, error } = await supaAdmin.from(table).select('*').eq('quote_request_id', id);
  if (error) throw new Error(`select ${table}: ${error.message}`);
  return data ?? [];
}

main()
  .catch(async (e) => {
    console.error('RUN ERROR:', e?.message ?? e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
  });