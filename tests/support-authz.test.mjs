// Support authorization suite (0068): isolated fixtures, strict assertions, bypass/unassignment/row-visibility detection.
// Does NOT apply migrations. Documents CURRENT live behavior after 0067+0068.
import { createClient } from '@supabase/supabase-js';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const T = 'r44t-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

async function ins(table, rows) {
  const { data, error } = await supa.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}
async function sel(client, table, ...filters) {
  let q = client.from(table).select();
  for (const { column, values } of filters) q = q.in(column, values);
  const { data, error } = await q;
  if (error) throw new Error(`SELECT ${table}: ${error.message}`);
  return data ?? [];
}
async function updateFailFast(table, patch, column, value) {
  const { data, error } = await supa.from(table).update(patch).eq(column, value).select();
  if (error) throw new Error(`UPDATE ${table}: ${error.message}`);
  return data;
}

const results = [];
// Mutable creation ledger so partial seeding is still cleaned up (no orphans).
const created = { userIds: [], jobIds: {}, pid: {}, staff: {}, asg: {}, evtRows: [], jsvByJob: {}, qviIds: [], oiIds: [], acct:null, qrId:null, quoteId:null, quoteVerId:null, orderId:null, usersMap:{} };
function rec(name, expected, got) {
  results.push({ name, expected, got, pass: expected === got });
  console.log(`${expected === got ? 'PASS' : 'FAIL'}  ${name}  (expected=${JSON.stringify(expected)} got=${JSON.stringify(got)})`);
}

async function mkUser(email) {
  const { error } = await supaAdmin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  if (error && !/already/i.test(error.message)) throw new Error(`createUser ${email}: ${error.message}`);
  const { data } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const u = (data?.users || []).find((x) => x.email === email);
  if (!u) throw new Error(`user not found: ${email}`);
  created.userIds.push(u.id);
  return u;
}
async function ensureProfile(email) {
  const { data } = await supa.from('profiles').select('id').eq('email', email).maybeSingle();
  if (data?.id) return data.id;
  const { data: list } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
  const u = (list?.users || []).find((x) => x.email === email);
  if (!u) throw new Error(`no auth user: ${email}`);
  const { data: p, error } = await supa.from('profiles').insert({ id: u.id, email }).select('id').maybeSingle();
  if (error) throw new Error(`ensureProfile ${email}: ${error.message}`);
  if (!p?.id) throw new Error(`ensureProfile ${email}: no id`);
  return p.id;
}
async function asClient(user, profileId) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: 'TestPass123!' });
  if (error) throw new Error(`login ${user.email}: ${error.message}`);
  const { data: sess, error: se } = await c.auth.getSession();
  if (se || !sess?.session?.access_token) throw new Error(`no session/token: ${user.email}`);
  const { data: au, error: ue } = await c.auth.getUser();
  if (ue || !au?.user) throw new Error(`getUser failed: ${user.email}: ${ue?.message}`);
  if (au.user.id !== user.id) throw new Error(`getUser id mismatch: ${user.email}`);
  const payload = JSON.parse(Buffer.from(sess.session.access_token.split('.')[1], 'base64url').toString('utf8'));
  if (payload.role !== 'authenticated') throw new Error(`JWT role '${payload.role}' != authenticated (${user.email})`);
  if (payload.sub !== au.user.id) throw new Error(`JWT sub != auth uid (${user.email})`);
  if (payload.sub !== profileId) throw new Error(`JWT sub != profile id (${user.email})`);
  return c;
}
const helper = async (c, jobId) => {
  const { data, error } = await c.rpc('support_can_view_job', { p_job_id: jobId });
  if (error) throw new Error(`rpc support_can_view_job: ${error.message}`);
  return data;
};

async function seed() {
  const emails = {
    support1: U('support1'), support2: U('support2'), support3: U('support3'),
    customer: U('customer'), production: U('production'), leader: U('leader'),
    manager: U('manager'), revoked: U('revoked'), inactive: U('inactive'), former: U('former'),
  };
  const usersMap = {};
  for (const k of Object.keys(emails)) { usersMap[k] = await mkUser(emails[k]); created.usersMap[k] = usersMap[k]; }
  const pid = {};
  for (const k of Object.keys(emails)) { pid[k] = await ensureProfile(emails[k]); created.pid[k] = pid[k]; }

  const roleId = async (key) => {
    const r = await supa.from('system_roles').select('id').eq('key', key);
    if (!r.data?.length) throw new Error('role not found: ' + key);
    return r.data[0].id;
  };
  const supportRole = await roleId('support'), prodRole = await roleId('production'),
        leaderRole = await roleId('leader'), managerRole = await roleId('manager');

  // one shared chain: account -> quote_request -> quote -> quote_version -> N qvi -> order -> N oi -> N jobs
  const jobKeys = ['A','B','C','D','E','F','G','R','I','P'];
  const jobIds = Object.fromEntries(jobKeys.map((k) => [k, rid()]));
  const qviIds = jobKeys.map(() => rid());
  const oiIds = jobKeys.map(() => rid());
  const acct = rid(), qrId = rid(), quoteId = rid(), quoteVerId = rid(), orderId = rid();
  Object.assign(created, { acct, qrId, quoteId, quoteVerId, orderId, qviIds, oiIds, jobIds });
  await ins('customer_accounts', [{ id: acct, name: `Test ${T}`, status: 'active', created_at: now(), updated_at: now() }]);
  await ins('quote_requests', [{ id: qrId, account_id: acct, submitted_by_profile_id: pid.support1, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() }]);
  await ins('quotes', [{ id: quoteId, quote_request_id: qrId, created_by: pid.support1 }]);
  await ins('quote_versions', [{ id: quoteVerId, quote_id: quoteId, version_number: 1, status: 'draft', pricing_currency: 'USD',
    subtotal: 100, discount: 0, shipping: 0, tax: 0, total: 100, created_by: pid.support1,
    shipping_mode: 'chargeable', is_revision: false, created_at: now(), updated_at: now() }]);
  await ins('quote_version_items', qviIds.map((qid, i) => ({ id: qid, quote_version_id: quoteVerId, line_number: i + 1, description: `line ${i+1}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  await ins('orders', [{ id: orderId, quote_id: quoteId, quote_version_id: quoteVerId, account_id: acct, status: 'confirmed', total: 1000, created_at: now(), updated_at: now() }]);
  await ins('order_items', oiIds.map((oid, i) => ({ id: oid, order_id: orderId, quote_version_item_id: qviIds[i], description: `oi ${i+1}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  const TERM = 'published';
  const jobRows = jobKeys.map((k, i) => ({ id: jobIds[k], order_item_id: oiIds[i], job_type: 'digitizing', title: `JOB-${k}-${T}`, status: k === 'D' ? 'queued' : TERM, priority: 'normal', created_from: 'manual', job_reference: `JOB-${k}-${T}`, created_at: now(), updated_at: now() }));
  await ins('production_jobs', jobRows);
  // fail-fast terminal transition for D + verify persisted (review #5)
  const dUpd = await updateFailFast('production_jobs', { status: TERM }, 'id', jobIds.D);
  if (!dUpd?.length || dUpd[0].status !== TERM) throw new Error('D terminal update did not persist');
  const dCheck = await sel(supa, 'production_jobs', { column: 'id', values: [jobIds.D] });
  if (dCheck[0]?.status !== TERM) throw new Error(`D not terminal after update: ${dCheck[0]?.status}`);

  // staff profiles
  const staff = { s1: rid(), s2: rid(), s3: rid(), cust: rid(), prod: rid(), lead: rid(), mgr: rid(), rev: rid(), inact: rid(), former: rid() };
  created.staff = staff;
  await ins('staff_profiles', [
    { id: staff.s1, profile_id: pid.support1, display_name: 'S1', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.s2, profile_id: pid.support2, display_name: 'S2', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.s3, profile_id: pid.support3, display_name: 'S3', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.cust, profile_id: pid.customer, display_name: 'Cust', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.prod, profile_id: pid.production, display_name: 'Prod', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.lead, profile_id: pid.leader, display_name: 'Lead', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.mgr, profile_id: pid.manager, display_name: 'Mgr', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.rev, profile_id: pid.revoked, display_name: 'Rev', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.inact, profile_id: pid.inactive, display_name: 'Inact', status: 'inactive', created_at: now(), updated_at: now() },
    { id: staff.former, profile_id: pid.former, display_name: 'Former', status: 'active', created_at: now(), updated_at: now() },
  ]);

  // assignments (capture ids for row-visibility assertions)
  const asgRows = await ins('job_assignments', [
    { job_id: jobIds.A, staff_profile_id: staff.s1, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.B, staff_profile_id: staff.s2, assigned_by: pid.support2, assigned_at: now(), unassigned_at: null },
    // E: terminal, assigned to support1 (current) for the positive jsv case
    { job_id: jobIds.E, staff_profile_id: staff.s1, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    // F: former (unassigned_at populated) + current leader (unassigned_at null)
    { job_id: jobIds.F, staff_profile_id: staff.former, assigned_by: pid.production, assigned_at: now(), unassigned_at: now() },
    { job_id: jobIds.F, staff_profile_id: staff.lead, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    // R (revoked), I (inactive) — current assignments (for revoked/inactive bypass + row tests)
    { job_id: jobIds.R, staff_profile_id: staff.rev, assigned_by: pid.production, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.I, staff_profile_id: staff.inact, assigned_by: pid.production, assigned_at: now(), unassigned_at: null },
    // P: production/leader/manager current
    { job_id: jobIds.P, staff_profile_id: staff.prod, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.P, staff_profile_id: staff.lead, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.P, staff_profile_id: staff.mgr, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    // G: two rows for support1/support2 (row-visibility cross-test)
    { job_id: jobIds.G, staff_profile_id: staff.s1, assigned_by: pid.support2, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.G, staff_profile_id: staff.s2, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
  ]);
  const asgByKey = (jobKey, staffKey) => asgRows.find((r) => r.job_id === jobIds[jobKey] && r.staff_profile_id === staff[staffKey]).id;
  created.asg = { G_s1: asgByKey('G','s1'), G_s2: asgByKey('G','s2'), R_rev: asgByKey('R','rev'), I_inact: asgByKey('I','inact'), F_former: asgByKey('F','former'), F_lead: asgByKey('F','lead') };

  // workflow events: support1 own C (event-only); customer own D; production on R (revoked bypass); production on F (former denial)
  const evtRows = await ins('workflow_events', [
    { entity_type: 'production_job', entity_id: jobIds.C, event_type: 'job.delivered', action: 'deliver', actor_type: 'support', idempotency_key: `e1-${T}`, payload: {}, actor_profile_id: pid.support1, created_at: now() },
    { entity_type: 'production_job', entity_id: jobIds.D, event_type: 'job.published', action: 'publish', actor_type: 'customer', idempotency_key: `e2-${T}`, payload: {}, actor_profile_id: pid.customer, created_at: now() },
    { entity_type: 'production_job', entity_id: jobIds.R, event_type: 'job.published', action: 'publish', actor_type: 'production', idempotency_key: `e3-${T}`, payload: {}, actor_profile_id: pid.production, created_at: now() },
    { entity_type: 'production_job', entity_id: jobIds.F, event_type: 'job.published', action: 'publish', actor_type: 'production', idempotency_key: `e4-${T}`, payload: {}, actor_profile_id: pid.production, created_at: now() },
  ]);
  created.evtRows = evtRows;

  // role assignments
  await ins('user_role_assignments', [
    { profile_id: pid.support1, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.support2, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.support3, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.production, role_id: prodRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.leader, role_id: leaderRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.manager, role_id: managerRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.revoked, role_id: supportRole, granted_at: now(), revoked_at: now() },
    { profile_id: pid.inactive, role_id: prodRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.former, role_id: prodRole, granted_at: now(), revoked_at: null }, // production role, but assignment unassigned
  ]);

  // job_submission_versions: D (existing), E (positive for support1), F (former denial)
  const jsvRows = await ins('job_submission_versions', [
    { job_id: jobIds.D, submitted_by: pid.production, status: 'submitted', created_at: now() },
    { job_id: jobIds.E, submitted_by: pid.support1, status: 'submitted', created_at: now() },
    { job_id: jobIds.F, submitted_by: pid.production, status: 'submitted', created_at: now() },
  ]);
  created.jsvByJob = Object.fromEntries(jsvRows.map((r) => [r.job_id, r.id]));
  return created;
}

async function cleanup(c) {
  const jobIds = Object.values(c.jobIds || {});
  const userIds = c.userIds || [];
  const pids = Object.values(c.pid || {});
  const staffIds = Object.values(c.staff || {});
  const evtIds = (c.evtRows || []).map((r) => r.id);
  const jsvJobIds = [c.jobIds?.D, c.jobIds?.E, c.jobIds?.F].filter(Boolean);
  const del = async (table, col, idsOrValue, isList) => {
    const q = supa.from(table).delete();
    const r = isList ? q.in(col, idsOrValue) : q.eq(col, idsOrValue);
    const { error } = await r;
    if (error) throw new Error(`cleanup ${table} ${col}: ${error.message}`);
  };
  // children by job_id first, then jobs; exact IDs only
  if (jsvJobIds.length) await del('job_submission_versions', 'job_id', jsvJobIds, true);
  if (evtIds.length) await del('workflow_events', 'id', evtIds, true);
  if (jobIds.length) {
    await del('job_assignments', 'job_id', jobIds, true);
    await del('production_jobs', 'id', jobIds, true);
  }
  if (c.oiIds?.length) await del('order_items', 'id', c.oiIds, true);
  if (c.orderId) await del('orders', 'id', c.orderId, false);
  if (c.qviIds?.length) await del('quote_version_items', 'id', c.qviIds, true);
  if (c.quoteVerId) await del('quote_versions', 'id', c.quoteVerId, false);
  if (c.quoteId) await del('quotes', 'id', c.quoteId, false);
  if (c.qrId) await del('quote_requests', 'id', c.qrId, false);
  if (c.acct) await del('customer_accounts', 'id', c.acct, false);
  if (pids.length) await del('user_role_assignments', 'profile_id', pids, true);
  if (staffIds.length) await del('staff_profiles', 'id', staffIds, true);
  if (userIds.length) await del('profiles', 'id', userIds, true);
  // verify leftovers (exact IDs; tolerant of partial)
  const check = async (table, col, ids) => {
    if (!ids?.length) return 0;
    const { data, error } = await supa.from(table).select(col).in(col, ids);
    if (error) throw new Error(`cleanup verify ${table}: ${error.message}`);
    return (data || []).length;
  };
  const leftovers = {
    jobs: await check('production_jobs', 'id', jobIds),
    events: await check('workflow_events', 'id', evtIds),
    assignments: await check('job_assignments', 'job_id', jobIds),
    jsv: await check('job_submission_versions', 'job_id', jsvJobIds),
    ura: await check('user_role_assignments', 'profile_id', pids),
    staff: await check('staff_profiles', 'id', staffIds),
    profiles: await check('profiles', 'id', userIds),
    oi: await check('order_items', 'id', c.oiIds),
    orders: await check('orders', 'id', c.orderId ? [c.orderId] : []),
    qvi: await check('quote_version_items', 'id', c.qviIds),
    qv: await check('quote_versions', 'id', c.quoteVerId ? [c.quoteVerId] : []),
    quotes: await check('quotes', 'id', c.quoteId ? [c.quoteId] : []),
    qr: await check('quote_requests', 'id', c.qrId ? [c.qrId] : []),
    acct: await check('customer_accounts', 'id', c.acct ? [c.acct] : []),
  };
  const totalLeft = Object.values(leftovers).reduce((a, b) => a + b, 0);
  if (totalLeft !== 0) throw new Error(`CLEANUP INCOMPLETE: ${JSON.stringify(leftovers)}`);
  // Auth users: delete + verify gone via getUserById (not-found after delete = success); no swallowing
  for (const uid of userIds) {
    const { error: de } = await supaAdmin.auth.admin.deleteUser(uid);
    if (de) throw new Error(`deleteUser ${uid}: ${de.message}`);
    const { data, error: ge } = await supaAdmin.auth.admin.getUserById(uid);
    if (!ge && data?.user) throw new Error(`Auth user not deleted: ${uid}`);
  }
}

async function main() {
  await seed();
  const { jobIds, pid, staff, asg } = created;
  console.log('seed OK; jobs:', Object.keys(jobIds).join(','));

  const c = {
    s1: await asClient(created.usersMap.support1, pid.support1),
    s2: await asClient(created.usersMap.support2, pid.support2),
    s3: await asClient(created.usersMap.support3, pid.support3),
    cust: await asClient(created.usersMap.customer, pid.customer),
    prod: await asClient(created.usersMap.production, pid.production),
    lead: await asClient(created.usersMap.leader, pid.leader),
    mgr: await asClient(created.usersMap.manager, pid.manager),
    rev: await asClient(created.usersMap.revoked, pid.revoked),
    inact: await asClient(created.usersMap.inactive, pid.inactive),
    former: await asClient(created.usersMap.former, pid.former),
  };
  console.log('all clients verified: getUser id, JWT sub==profile, role=authenticated, token present');

  // helper: assignment-only and event-only, plus former/unassigned denial
  rec('HELPER support1->A (assignment-only, no event)', true, await helper(c.s1, jobIds.A));
  rec('HELPER support2->B (assignment-only, no event)', true, await helper(c.s2, jobIds.B));
  rec('HELPER support1->C (event-only, no assignment)', true, await helper(c.s1, jobIds.C));
  rec('HELPER support1->B (unrelated)', false, await helper(c.s1, jobIds.B));
  rec('HELPER support3->A (unrelated)', false, await helper(c.s3, jobIds.A));
  rec('HELPER support3->E (unrelated)', false, await helper(c.s3, jobIds.E));
  rec('HELPER revoked->R (revoked role, has assignment)', false, await helper(c.rev, jobIds.R));
  rec('HELPER inactive->I (not support)', false, await helper(c.inact, jobIds.I));
  rec('HELPER former->F (UNASSIGNED at F)', false, await helper(c.former, jobIds.F)); // former has unassigned_at set

  // direct production_jobs
  const jobsSeen = async (client) => (await sel(client, 'production_jobs', { column: 'id', values: Object.values(jobIds) })).map((r) => r.id);
  const s1Jobs = await jobsSeen(c.s1);
  rec('RLS support1 sees A (assignment)', true, s1Jobs.includes(jobIds.A));
  rec('RLS support1 sees C (event)', true, s1Jobs.includes(jobIds.C));
  rec('RLS support1 does NOT see B/D/F/R/I (not assigned)', false, [jobIds.B,jobIds.D,jobIds.F,jobIds.R,jobIds.I].some((id)=>s1Jobs.includes(id)));
  rec('RLS support3 (unrelated) sees 0 jobs', 0, (await jobsSeen(c.s3)).length);
  rec('RLS customer sees 0 jobs', 0, (await jobsSeen(c.cust)).length);
  rec('RLS production sees P (legit assigned)', true, (await jobsSeen(c.prod)).includes(jobIds.P));
  rec('RLS leader sees P (legit assigned)', true, (await jobsSeen(c.lead)).includes(jobIds.P));
  // unassignment: former denied on F, current leader allowed on F
  rec('RLS former DENIED on F (unassigned_at set)', false, (await jobsSeen(c.former)).includes(jobIds.F));
  rec('RLS leader retains F access (current assignment)', true, (await jobsSeen(c.lead)).includes(jobIds.F));
  rec('BYPASS revoked sees R (should be DENIED)', false, (await jobsSeen(c.rev)).includes(jobIds.R));
  rec('BYPASS inactive-staff sees I (should be DENIED)', false, (await jobsSeen(c.inact)).includes(jobIds.I));

  // direct job_assignments (row-specific)
  const assignsSeen = async (client) => (await sel(client, 'job_assignments', { column: 'job_id', values: Object.values(jobIds) }));
  const s1Asg = await assignsSeen(c.s1);
  rec('RLS support1 sees OWN G row (not Support2)', true, s1Asg.some((r) => r.id === asg.G_s1));
  rec('RLS support1 does NOT see Support2 G row', false, s1Asg.some((r) => r.id === asg.G_s2));
  const s2Asg = await assignsSeen(c.s2);
  rec('RLS support2 sees OWN G row (not Support1)', true, s2Asg.some((r) => r.id === asg.G_s2));
  rec('RLS support2 does NOT see Support1 G row', false, s2Asg.some((r) => r.id === asg.G_s1));
  rec('BYPASS revoked sees R row (should be DENIED)', false, (await assignsSeen(c.rev)).some((r) => r.id === asg.R_rev));
  rec('BYPASS inactive sees I row (should be DENIED)', false, (await assignsSeen(c.inact)).some((r) => r.id === asg.I_inact));
  // Historical-row regression (#3): former sees OWN historical F row; denied the JOB/event/jsv; other's row invisible
  rec('RLS former sees OWN F_former row (historical, allowed)', true, (await assignsSeen(c.former)).some((r) => r.id === asg.F_former));
  rec('RLS former does NOT see another employee F row (leader)', false, (await assignsSeen(c.former)).some((r) => r.id === asg.F_lead));
  rec('RLS support3 sees 0 assignments', 0, (await assignsSeen(c.s3)).length);

  // direct workflow_events
  const evtsSeen = async (client) => (await sel(client, 'workflow_events', { column: 'entity_id', values: Object.values(jobIds) })).map((r) => r.id);
  rec('RLS support1 sees own C event', true, (await evtsSeen(c.s1)).includes(created.evtRows[0].id));
  rec('RLS customer sees own D event (general own-event)', true, (await evtsSeen(c.cust)).includes(created.evtRows[1].id));
  rec('RLS customer does NOT see support1 C event', false, (await evtsSeen(c.cust)).includes(created.evtRows[0].id));
  rec('BYPASS revoked sees R event via scoped (should be DENIED)', false, (await evtsSeen(c.rev)).includes(created.evtRows[2].id));
  rec('RLS former does NOT see F event (unassigned)', false, (await evtsSeen(c.former)).includes(created.evtRows[3].id));
  rec('RLS support3 sees 0 events', 0, (await evtsSeen(c.s3)).length);

  // direct job_submission_versions (positive for legit support on terminal assigned job; negatives)
  const jsvSeen = async (client, jobId) => (await sel(client, 'job_submission_versions', { column: 'job_id', values: [jobId] })).length;
  rec('SV POS support1 sees E version (assigned terminal)', true, (await jsvSeen(c.s1, jobIds.E)) > 0);
  rec('SV NEG support3 denied E (unrelated)', false, (await jsvSeen(c.s3, jobIds.E)) > 0);
  rec('SV NEG revoked denied E', false, (await jsvSeen(c.rev, jobIds.E)) > 0);
  rec('SV NEG former denied F (unassigned former)', false, (await jsvSeen(c.former, jobIds.F)) > 0);
  rec('SV NEG support3 denied D (unrelated)', false, (await jsvSeen(c.s3, jobIds.D)) > 0);
  rec('SV NEG revoked denied D', false, (await jsvSeen(c.rev, jobIds.D)) > 0);

  console.log(`\nSUMMARY: ${results.filter((r) => r.pass).length}/${results.length} passed; open bypasses: ${results.filter((r) => !r.pass && (r.name.startsWith('BYPASS')||r.name.startsWith('SV NEG')||r.name.includes('former DENIED')||r.name.includes('former does NOT'))).length}`);
}

try {
  await main();
} catch (e) {
  console.error('FATAL:', e.message);
  process.exitCode = 1;
} finally {
  // Always run cleanup on the (possibly partial) ledger; failure -> nonzero exit. No swallowed errors.
  try { await cleanup(created); }
  catch (e) { console.error('CLEANUP FAILED:', e.message); process.exitCode = 1; }
  const ok = results.length > 0 && results.every((r) => r.pass) && process.exitCode !== 1;
  process.exit(ok ? 0 : 1);
}