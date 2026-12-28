// Phase 1 authorization integration suite (test project only).
// Verifies real DB/RPC/RLS behavior for Senior Sales assignment isolation,
// the shared Support queue, and existing production-job scope. No page visibility.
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
function rec(name, pass, detail) {
  results.push({ name, pass: pass === true, detail });
  console.log(`${pass === true ? 'PASS' : 'FAIL'}  ${name}  (${detail ?? ''})`);
}

async function ins(table, rows) {
  const { data, error } = await supaAdmin.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}

async function mkUser(email) {
  const created = await supaAdmin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (!created.error && created.data?.user) return created.data.user;
  if (created.error && !/already/i.test(created.error.message)) throw new Error(`createUser ${email}: ${created.error.message}`);
  // Already existed: page through the user list instead of assuming page 1.
  for (let page = 1; page <= 20; page++) {
    const { data } = await supaAdmin.auth.admin.listUsers({ page, perPage: 100 });
    const u = (data?.users || []).find((x) => x.email === email);
    if (u) return u;
    if (!data?.users?.length) break;
  }
  throw new Error(`user not found: ${email}`);
}

async function ensureProfile(email) {
  const { data } = await supaAdmin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (data?.id) return data.id;
  const u = await mkUser(email);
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

async function adminRows(table, column, value) {
  const { data, error } = await supaAdmin.from(table).select('*').eq(column, value);
  if (error) throw new Error(`select ${table}: ${error.message}`);
  return data ?? [];
}

const c = {};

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
  for (const k of ['ss1', 'ss2', 'sup1', 'sup2', 'mgr', 'admin', 'prod', 'cust', 'inact', 'revoked']) staff[k] = rid();
  c.staff = staff;
  await ins('staff_profiles', Object.entries(staff).map(([k, id]) => ({
    id, profile_id: c.pids[k], display_name: k.toUpperCase(),
    status: k === 'inact' ? 'inactive' : 'active', created_at: now(), updated_at: now(),
  })));

  await ins('user_role_assignments', [
    { profile_id: c.pids.ss1, role_id: ssRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.ss2, role_id: ssRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.sup1, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.sup2, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.mgr, role_id: managerRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.admin, role_id: adminRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.inact, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: c.pids.revoked, role_id: supportRole, granted_at: now(), revoked_at: now() },
  ]);

  // Regression chain: quote -> order -> job assigned to support1.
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
  const del = async (table, column, ids) => {
    const { error } = await supaAdmin.from(table).delete().in(column, ids);
    if (error) console.error(`cleanup ${table}: ${error.message}`);
  };
  if (c.orderId) await del('orders', 'id', [c.orderId]);
  if (c.jobId) {
    await del('job_assignments', 'job_id', [c.jobId]);
    await del('production_jobs', 'id', [c.jobId]);
  }
  if (c.qviId) await del('quote_version_items', 'id', [c.qviId]);
  if (c.quoteVersionId) await del('quote_versions', 'id', [c.quoteVersionId]);
  if (c.quoteId) await del('quotes', 'id', [c.quoteId]);
  if (c.qrid) await del('quote_requests', 'id', [c.qrid]);
  if (c.supportRequestId) await del('support_case_assignments', 'quote_request_id', [c.supportRequestId]);
  if (c.salesAssignmentIds?.length) await del('senior_sales_assignments', 'account_id', [c.acct]);
  if (c.acct) await del('customer_accounts', 'id', [c.acct]);
  if (c.userIds?.length) for (const id of c.userIds) await supaAdmin.auth.admin.deleteUser(id).catch(() => {});
}

async function main() {
  await seed();
  const ss1 = await asClient(U('ss1'));
  const ss2 = await asClient(U('ss2'));
  const sup1 = await asClient(U('sup1'));
  const sup2 = await asClient(U('sup2'));
  const mgr = await asClient(U('mgr'));
  const inact = await asClient(U('inact'));
  const revoked = await asClient(U('revoked'));

  // ── Senior Sales assignment: primary, visibility, isolation ──
  const assign = await mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acct, p_staff_profile_id: c.staff.ss1,
    p_assignment_type: 'primary', p_reason: 'phase1 test',
  });
  rec('manager assigns primary SS owner', assign.error === null && assign.data?.ok === true,
    assign.error?.message ?? String(assign.data?.ok));

  const vis = await ss1.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('assigned SS sees own account', vis.error === null && (vis.data ?? []).some((r) => r.account_id === c.acct),
    vis.error?.message ?? String((vis.data ?? []).length));

  const other = await ss2.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('unassigned SS sees no account', other.error === null && (other.data ?? []).length === 0,
    other.error?.message ?? String((other.data ?? []).length));

  // ── Senior Sales denials ──
  const quoteInsert = await ss1.from('quotes').insert({ quote_request_id: c.qrid, created_by: c.pids.ss1 }).select('id');
  rec('SS cannot create quotes', (quoteInsert.data ?? []).length === 0, quoteInsert.error?.message ?? 'unexpected success');

  const orderInsert = await ss1.from('orders').insert({
    quote_id: rid(), quote_version_id: rid(), account_id: c.acct, status: 'confirmed', total: 1,
  }).select('id');
  rec('SS cannot create orders', (orderInsert.data ?? []).length === 0, orderInsert.error?.message ?? 'unexpected success');

  const priceUpdate = await ss1.from('quote_versions').update({ subtotal: 1 }).eq('quote_id', c.quoteId).select('id');
  rec('SS cannot edit pricing', (priceUpdate.data ?? []).length === 0, priceUpdate.error?.message ?? 'unexpected success');

  const jobRead = await ss1.from('production_jobs').select('id').eq('id', c.jobId);
  rec('SS cannot read unrelated production jobs', (jobRead.data ?? []).length === 0,
    jobRead.error?.message ?? String((jobRead.data ?? []).length));

  // ── Temporary cover: manager-authorized, visible; revoked → lost ──
  const cover = await mgr.rpc('senior_sales_assign_account', {
    p_account_id: c.acct, p_staff_profile_id: c.staff.ss2,
    p_assignment_type: 'cover', p_reason: 'phase1 cover test',
  });
  rec('manager authorizes temporary cover', cover.error === null && cover.data?.ok === true,
    cover.error?.message ?? String(cover.data?.ok));

  const coverVisible = await ss2.from('senior_sales_assignments').select('id, account_id').eq('status', 'active');
  rec('temporary cover SS sees account', (coverVisible.data ?? []).some((r) => r.account_id === c.acct),
    coverVisible.error?.message ?? String((coverVisible.data ?? []).length));

  const coverRow = (coverVisible.data ?? []).find((r) => r.account_id === c.acct);
  const release = await mgr.rpc('senior_sales_release_assignment', {
    p_assignment_id: coverRow.id, p_reason: 'phase1 cover end',
  });
  rec('manager revokes cover', release.error === null && release.data?.ok === true,
    release.error?.message ?? String(release.data?.ok));

  const afterRevoke = await ss2.from('senior_sales_assignments').select('account_id').eq('status', 'active');
  rec('revoked cover loses access', (afterRevoke.data ?? []).length === 0,
    afterRevoke.error?.message ?? String((afterRevoke.data ?? []).length));

  // ── Support queue: visibility, claim, concurrency ──
  const queueBefore = await sup1.rpc('support_authorized_quote_requests');
  rec('active Support sees eligible unassigned requests',
    queueBefore.error === null && (queueBefore.data ?? []).some((r) => r.quote_request_id === c.qrid),
    queueBefore.error?.message ?? String((queueBefore.data ?? []).length));

  const claim = await sup1.rpc('support_claim_quote_request', { p_request_id: c.qrid, p_reason: 'phase1 claim' });
  rec('Support claims unassigned request', claim.error === null && claim.data?.ok === true,
    claim.error?.message ?? String(claim.data?.ok));

  const claimAgain = await sup2.rpc('support_claim_quote_request', { p_request_id: c.qrid, p_reason: 'phase1 duplicate' });
  rec('second Support cannot claim assigned request', claimAgain.error !== null,
    claimAgain.error?.message ?? 'unexpected success');

  // concurrent claims on a fresh request: exactly one winner
  c.supportRequestId = rid();
  await ins('quote_requests', [{
    id: c.supportRequestId, account_id: c.acct, submitted_by_profile_id: c.pids.cust,
    category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now(),
  }]);
  const [r1, r2] = await Promise.all([
    sup1.rpc('support_claim_quote_request', { p_request_id: c.supportRequestId, p_reason: 'race a' }),
    sup2.rpc('support_claim_quote_request', { p_request_id: c.supportRequestId, p_reason: 'race b' }),
  ]);
  const wins = [r1, r2].filter((r) => r.error === null && r.data?.ok === true).length;
  rec('concurrent claims yield exactly one owner', wins === 1, `wins=${wins}`);

  const activeOwners = (await adminRows('support_case_assignments', 'quote_request_id', c.supportRequestId))
    .filter((r) => r.unassigned_at === null && r.status === 'active');
  rec('exactly one active owner row after race', activeOwners.length === 1, String(activeOwners.length));

  // ── Support release boundaries ──
  const winnerClient = r1.error === null ? sup1 : sup2;
  const winnerStaff = r1.error === null ? c.staff.sup1 : c.staff.sup2;
  const myAssignment = activeOwners.find((r) => r.staff_profile_id === winnerStaff);
  if (!myAssignment) throw new Error('race winner has no active assignment');

  const ownRelease = await winnerClient.rpc('support_release_quote_request', {
    p_assignment_id: myAssignment.id, p_reason: 'phase1 own release',
  });
  rec('Support releases own claim', ownRelease.error === null && ownRelease.data?.ok === true,
    ownRelease.error?.message ?? String(ownRelease.data?.ok));

  const loserClient = r1.error === null ? sup2 : sup1;
  const otherRelease = await loserClient.rpc('support_release_quote_request', {
    p_assignment_id: myAssignment.id, p_reason: 'phase1 foreign release',
  });
  rec('Support cannot release another assignment', otherRelease.error !== null,
    otherRelease.error?.message ?? 'unexpected success');

  const recl = await winnerClient.rpc('support_claim_quote_request', {
    p_request_id: c.supportRequestId, p_reason: 'phase1 reclaim',
  });
  rec('winner can reclaim after release', recl.error === null && recl.data?.ok === true,
    recl.error?.message ?? String(recl.data?.ok));

  // ── Manager reassign + revoke; history retained ──
  const reassignReq = await mgr.rpc('support_assign_quote_request', {
    p_request_id: c.supportRequestId, p_staff_profile_id: c.staff.sup2, p_reason: 'phase1 reassign',
  });
  rec('Manager assigns/reassigns request', reassignReq.error === null && reassignReq.data?.ok === true,
    reassignReq.error?.message ?? String(reassignReq.data?.ok));

  const hist = await adminRows('support_case_assignments', 'quote_request_id', c.supportRequestId);
  rec('assignment history retained (2+ rows)', hist.length >= 2, String(hist.length));

  const activeHist = hist.filter((r) => r.unassigned_at === null);
  const revoke = await mgr.rpc('support_release_quote_request', {
    p_assignment_id: activeHist.find((r) => r.staff_profile_id === c.staff.sup2)?.id,
    p_reason: 'phase1 manager revoke',
  });
  rec('Manager revokes assignment', revoke.error === null && revoke.data?.ok === true,
    revoke.error?.message ?? String(revoke.data?.ok));

  const afterRevokeAll = (await adminRows('support_case_assignments', 'quote_request_id', c.supportRequestId))
    .filter((r) => r.unassigned_at === null);
  rec('no active owner after manager revoke', afterRevokeAll.length === 0, String(afterRevokeAll.length));

  // ── Inactive / revoked staff cannot queue or claim ──
  const inactiveQueue = await inact.rpc('support_authorized_quote_requests');
  rec('inactive Support cannot read queue', inactiveQueue.error !== null, inactiveQueue.error?.message ?? 'unexpected success');

  const revokedQueue = await revoked.rpc('support_authorized_quote_requests');
  rec('revoked Support cannot read queue', revokedQueue.error !== null, revokedQueue.error?.message ?? 'unexpected success');

  const inactiveClaim = await inact.rpc('support_claim_quote_request', {
    p_request_id: c.supportRequestId, p_reason: 'phase1 inactive claim',
  });
  rec('inactive Support cannot claim', inactiveClaim.error !== null, inactiveClaim.error?.message ?? 'unexpected success');

  // ── Regression: existing production-job assignment still works ──
  const viewJob = await sup1.rpc('support_can_view_job', { p_job_id: c.jobId });
  rec('existing production-job assignment still works', viewJob.error === null && viewJob.data === true,
    viewJob.error?.message ?? String(viewJob.data));

  // ── Anon cannot read Senior Sales assignments ──
  const anon = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false },
  });
  const anonRes = await anon.from('senior_sales_assignments').select('account_id').limit(1);
  rec('anon cannot read senior_sales_assignments', (anonRes.data ?? []).length === 0,
    anonRes.error?.message ?? `rows=${(anonRes.data ?? []).length}`);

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