// Support authorization suite (isolated fixtures, strict assertions, bypass detection).
// Does NOT apply any policy migration. Documents CURRENT live behavior:
//   - legitimate assignment-only / event-only authorization must PASS
//   - revoked/inactive/unsupported bypasses must be DENIED; if the live generic
//     job_assigned_to_me policy allows them, they FAIL (open bypass finding)
import { createClient } from '@supabase/supabase-js';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const T = 'r43t-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

async function ins(table, rows) {
  const { data, error } = await supa.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}
// SELECT that never swallows errors: returns rows or throws. filters = [{column, values}]
async function sel(client, table, ...filters) {
  let q = client.from(table).select();
  for (const { column, values } of filters) q = q.in(column, values);
  const { data, error } = await q;
  if (error) throw new Error(`SELECT ${table}: ${error.message}`);
  return data ?? [];
}

const results = [];
let created = null;
const users = [];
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
  users.push(u);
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
// Authenticated client with FULL auth verification (getUser, JWT sub==profile, role, token).
async function asClient(user, profileId) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: 'TestPass123!' });
  if (error) throw new Error(`login ${user.email}: ${error.message}`);
  const { data: sess, error: se } = await c.auth.getSession();
  if (se || !sess?.session?.access_token) throw new Error(`no session/token: ${user.email}`);
  const { data: au, error: ue } = await c.auth.getUser();
  if (ue || !au?.user) throw new Error(`getUser failed: ${user.email}: ${ue?.message}`);
  if (au.user.id !== user.id) throw new Error(`getUser id mismatch for ${user.email}`);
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
    manager: U('manager'), revoked: U('revoked'), inactive: U('inactive'),
  };
  const usersMap = {};
  for (const k of Object.keys(emails)) usersMap[k] = await mkUser(emails[k]);
  const pid = {};
  for (const k of Object.keys(emails)) pid[k] = await ensureProfile(emails[k]);

  const roleId = async (key) => {
    const r = await supa.from('system_roles').select('id').eq('key', key);
    if (!r.data?.length) throw new Error('role not found: ' + key);
    return r.data[0].id;
  };
  const supportRole = await roleId('support'), prodRole = await roleId('production'),
        leaderRole = await roleId('leader'), managerRole = await roleId('manager');

  // --- one shared chain: account -> quote_request -> quote -> quote_version -> 7 qvi -> order -> 7 oi -> 7 jobs ---
  const acct = rid(), qrId = rid(), quoteId = rid(), quoteVerId = rid(), orderId = rid();
  const qviIds = [1,2,3,4,5,6,7].map(() => rid());
  const oiIds = [1,2,3,4,5,6,7].map(() => rid());
  const jobIds = { A: rid(), B: rid(), C: rid(), D: rid(), R: rid(), I: rid(), P: rid() };
  created = { acct, qrId, quoteId, quoteVerId, orderId, qviIds, oiIds, jobIds, pid, usersMap };
  await ins('customer_accounts', [{ id: acct, name: `Test ${T}`, status: 'active', created_at: now(), updated_at: now() }]);
  await ins('quote_requests', [{ id: qrId, account_id: acct, submitted_by_profile_id: pid.support1, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() }]);
  await ins('quotes', [{ id: quoteId, quote_request_id: qrId, created_by: pid.support1 }]);
  await ins('quote_versions', [{ id: quoteVerId, quote_id: quoteId, version_number: 1, status: 'draft', pricing_currency: 'USD',
    subtotal: 100, discount: 0, shipping: 0, tax: 0, total: 100, created_by: pid.support1,
    shipping_mode: 'chargeable', is_revision: false, created_at: now(), updated_at: now() }]);
  await ins('quote_version_items', qviIds.map((qid, i) => ({ id: qid, quote_version_id: quoteVerId, line_number: i + 1, description: `line ${i+1}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  await ins('orders', [{ id: orderId, quote_id: quoteId, quote_version_id: quoteVerId, account_id: acct, status: 'confirmed', total: 700, created_at: now(), updated_at: now() }]);
  await ins('order_items', oiIds.map((oid, i) => ({ id: oid, order_id: orderId, quote_version_item_id: qviIds[i], description: `oi ${i+1}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  const jobRows = [
    { id: jobIds.A, oi: oiIds[0], ref: `JOB-A-${T}` },
    { id: jobIds.B, oi: oiIds[1], ref: `JOB-B-${T}` },
    { id: jobIds.C, oi: oiIds[2], ref: `JOB-C-${T}` },
    { id: jobIds.D, oi: oiIds[3], ref: `JOB-D-${T}` },
    { id: jobIds.R, oi: oiIds[4], ref: `JOB-R-${T}` },
    { id: jobIds.I, oi: oiIds[5], ref: `JOB-I-${T}` },
    { id: jobIds.P, oi: oiIds[6], ref: `JOB-P-${T}` },
  ];
  await ins('production_jobs', jobRows.map((j) => ({ id: j.id, order_item_id: j.oi, job_type: 'digitizing', title: j.ref, status: 'queued', priority: 'normal', created_from: 'manual', job_reference: j.ref, created_at: now(), updated_at: now() })));
  // Job D terminal 'published'
  await supa.from('production_jobs').update({ status: 'published' }).eq('id', jobIds.D).select();
  // staff profiles
  const staff = { s1: rid(), s2: rid(), s3: rid(), cust: rid(), prod: rid(), lead: rid(), mgr: rid(), rev: rid(), inact: rid() };
  created.staff = staff;
  await ins('staff_profiles', [
    { id: staff.s1, profile_id: pid.support1, display_name: 'S1', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.s2, profile_id: pid.support2, display_name: 'S2', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.s3, profile_id: pid.support3, display_name: 'S3', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.cust, profile_id: pid.customer, display_name: 'Cust', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.prod, profile_id: pid.production, display_name: 'Prod', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.lead, profile_id: pid.leader, display_name: 'Lead', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.mgr, profile_id: pid.manager, display_name: 'Mgr', status: 'active', created_at: now(), updated_at: now() },
    { id: staff.rev, profile_id: pid.revoked, display_name: 'Rev', status: 'active', created_at: now(), updated_at: now() }, // ACTIVE staff but REVOKED role
    { id: staff.inact, profile_id: pid.inactive, display_name: 'Inact', status: 'inactive', created_at: now(), updated_at: now() }, // INACTIVE staff
  ]);
  // assignments
  await ins('job_assignments', [
    { job_id: jobIds.A, staff_profile_id: staff.s1, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null }, // support1 assignment (no event)
    { job_id: jobIds.B, staff_profile_id: staff.s2, assigned_by: pid.support2, assigned_at: now(), unassigned_at: null }, // support2 assignment (no event)
    { job_id: jobIds.R, staff_profile_id: staff.rev, assigned_by: pid.production, assigned_at: now(), unassigned_at: null }, // revoked support assignment (active staff)
    { job_id: jobIds.I, staff_profile_id: staff.inact, assigned_by: pid.production, assigned_at: now(), unassigned_at: null }, // inactive staff assignment
    { job_id: jobIds.P, staff_profile_id: staff.prod, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.P, staff_profile_id: staff.lead, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
    { job_id: jobIds.P, staff_profile_id: staff.mgr, assigned_by: pid.support1, assigned_at: now(), unassigned_at: null },
  ]);
  // workflow events: support1 own event on C (event-only); customer own event on D; production event on R (for revoked bypass via scoped)
  const evtRows = await ins('workflow_events', [
    { entity_type: 'production_job', entity_id: jobIds.C, event_type: 'job.delivered', action: 'deliver', actor_type: 'support', idempotency_key: `e1-${T}`, payload: {}, actor_profile_id: pid.support1, created_at: now() },
    { entity_type: 'production_job', entity_id: jobIds.D, event_type: 'job.published', action: 'publish', actor_type: 'customer', idempotency_key: `e2-${T}`, payload: {}, actor_profile_id: pid.customer, created_at: now() },
    { entity_type: 'production_job', entity_id: jobIds.R, event_type: 'job.published', action: 'publish', actor_type: 'production', idempotency_key: `e3-${T}`, payload: {}, actor_profile_id: pid.production, created_at: now() },
  ]);
  created.evtRows = evtRows;
  // role assignments: support1/2/3 active support; production/leader/manager their roles; revoked support REVOKED; inactive production
  await ins('user_role_assignments', [
    { profile_id: pid.support1, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.support2, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.support3, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.production, role_id: prodRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.leader, role_id: leaderRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.manager, role_id: managerRole, granted_at: now(), revoked_at: null },
    { profile_id: pid.revoked, role_id: supportRole, granted_at: now(), revoked_at: now() }, // revoked support role
    { profile_id: pid.inactive, role_id: prodRole, granted_at: now(), revoked_at: null }, // production role, inactive staff
  ]);
  // customer has NO role and NO staff assignment (own event only)
  // job_submission_versions for terminal Job D (broad support policy test)
  const jsvRows = await ins('job_submission_versions', [{ job_id: jobIds.D, submitted_by: pid.production, status: 'submitted', created_at: now() }]);
  created.jsvId = jsvRows[0].id;
  return created;
}

async function cleanup(c) {
  const jobIds = Object.values(c.jobIds);
  const evtIds = (c.evtRows || []).map((r) => r.id);
  const pids = Object.values(c.pid);
  try { await supa.from('job_submission_versions').delete().eq('id', c.jsvId); } catch (e) { console.log('cleanup jsv:', e.message); }
  try { if (evtIds.length) await supa.from('workflow_events').delete().in('id', evtIds); } catch (e) { console.log('cleanup events:', e.message); }
  try { await supa.from('job_assignments').delete().in('job_id', jobIds); } catch (e) { console.log('cleanup assignments:', e.message); }
  try { await supa.from('production_jobs').delete().in('id', jobIds); } catch (e) { console.log('cleanup jobs:', e.message); }
  try { await supa.from('order_items').delete().in('id', c.oiIds); } catch (e) { console.log('cleanup oi:', e.message); }
  try { await supa.from('orders').delete().eq('id', c.orderId); } catch (e) { console.log('cleanup orders:', e.message); }
  try { await supa.from('quote_version_items').delete().in('id', c.qviIds); } catch (e) { console.log('cleanup qvi:', e.message); }
  try { await supa.from('quote_versions').delete().eq('id', c.quoteVerId); } catch (e) { console.log('cleanup qv:', e.message); }
  try { await supa.from('quotes').delete().eq('id', c.quoteId); } catch (e) { console.log('cleanup quotes:', e.message); }
  try { await supa.from('quote_requests').delete().eq('id', c.qrId); } catch (e) { console.log('cleanup qr:', e.message); }
  try { await supa.from('customer_accounts').delete().eq('id', c.acct); } catch (e) { console.log('cleanup acct:', e.message); }
  try { await supa.from('user_role_assignments').delete().in('profile_id', pids); } catch (e) { console.log('cleanup ura:', e.message); }
  try { await supa.from('staff_profiles').delete().in('id', Object.values(c.staff)); } catch (e) { console.log('cleanup staff:', e.message); }
  try { await supa.from('profiles').delete().in('id', pids); } catch (e) { console.log('cleanup profiles:', e.message); }
  // verify cleanup left nothing
  const check = async (table, col, ids) => {
    const { data, error } = await supa.from(table).select(col).in(col, ids);
    if (error) throw new Error(`cleanup verify ${table}: ${error.message}`);
    return (data || []).length;
  };
  const leftovers = {
    jobs: await check('production_jobs', 'id', jobIds),
    events: await check('workflow_events', 'id', evtIds),
    assignments: await check('job_assignments', 'job_id', jobIds),
    jsv: await check('job_submission_versions', 'id', [c.jsvId]),
    ura: await check('user_role_assignments', 'profile_id', pids),
    staff: await check('staff_profiles', 'id', Object.values(c.staff)),
    oi: await check('order_items', 'id', c.oiIds),
    orders: await check('orders', 'id', [c.orderId]),
    qvi: await check('quote_version_items', 'id', c.qviIds),
    qv: await check('quote_versions', 'id', [c.quoteVerId]),
    quotes: await check('quotes', 'id', [c.quoteId]),
    qr: await check('quote_requests', 'id', [c.qrId]),
    acct: await check('customer_accounts', 'id', [c.acct]),
  };
  const totalLeft = Object.values(leftovers).reduce((a, b) => a + b, 0);
  if (totalLeft !== 0) throw new Error(`CLEANUP INCOMPLETE: ${JSON.stringify(leftovers)}`);
  for (const u of users) { try { await supaAdmin.auth.admin.deleteUser(u.id); } catch (e) { console.log('cleanup user:', e.message); } }
}

async function main() {
  created = await seed();
  const { jobIds, pid, staff } = created;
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
  };
  console.log('all clients verified: getUser id, JWT sub==profile, role=authenticated, token present');

  // helper assertions
  rec('HELPER support1->A (assignment-only, no event)', true, await helper(c.s1, jobIds.A));
  rec('HELPER support2->B (assignment-only, no event)', true, await helper(c.s2, jobIds.B));
  rec('HELPER support1->C (event-only, no assignment)', true, await helper(c.s1, jobIds.C));
  rec('HELPER support1->B (unrelated)', false, await helper(c.s1, jobIds.B));
  rec('HELPER support3->A/B/C/D (unrelated support)', false, (await helper(c.s3, jobIds.A)) || (await helper(c.s3, jobIds.B)) || (await helper(c.s3, jobIds.C)) || (await helper(c.s3, jobIds.D)));
  rec('HELPER revoked->R (revoked role, has assignment)', false, await helper(c.rev, jobIds.R));
  rec('HELPER inactive->I (not support)', false, await helper(c.inact, jobIds.I));

  // direct production_jobs SELECT (must NOT swallow errors)
  const jobsSeen = async (client) => (await sel(client, 'production_jobs', { column: 'id', values: Object.values(jobIds) })).map((r) => r.id);
  const s1Jobs = await jobsSeen(c.s1);
  rec('RLS support1 sees A (assignment)', true, s1Jobs.includes(jobIds.A));
  rec('RLS support1 sees C (event)', true, s1Jobs.includes(jobIds.C));
  rec('RLS support1 does NOT see B/D/R/I/P', false, [jobIds.B, jobIds.D, jobIds.R, jobIds.I, jobIds.P].some((id) => s1Jobs.includes(id)));
  rec('RLS support3 (unrelated) sees 0 jobs', 0, (await jobsSeen(c.s3)).length);
  rec('RLS customer sees 0 jobs', 0, (await jobsSeen(c.cust)).length);
  rec('RLS production sees P (legit assigned)', true, (await jobsSeen(c.prod)).includes(jobIds.P));
  rec('RLS leader sees P (legit assigned)', true, (await jobsSeen(c.lead)).includes(jobIds.P));
  // BYPASS FINDINGS (should be denied, currently allowed via job_assigned_to_me)
  rec('BYPASS revoked sees R (should be DENIED)', false, (await jobsSeen(c.rev)).includes(jobIds.R));
  rec('BYPASS inactive-staff sees I (should be DENIED)', false, (await jobsSeen(c.inact)).includes(jobIds.I));

  // direct job_assignments SELECT
  const assignsSeen = async (client) => (await sel(client, 'job_assignments', { column: 'job_id', values: Object.values(jobIds) })).map((r) => r.job_id);
  rec('RLS support1 sees own A assignment', true, (await assignsSeen(c.s1)).includes(jobIds.A));
  rec('BYPASS revoked sees R assignment (should be DENIED)', false, (await assignsSeen(c.rev)).includes(jobIds.R));
  rec('RLS support3 sees 0 assignments', 0, (await assignsSeen(c.s3)).length);

  // direct workflow_events SELECT
  const evtsSeen = async (client) => (await sel(client, 'workflow_events', { column: 'entity_id', values: Object.values(jobIds) })).map((r) => r.id);
  rec('RLS support1 sees own C event', true, (await evtsSeen(c.s1)).includes(created.evtRows[0].id));
  rec('RLS customer sees own D event (general own-event policy)', true, (await evtsSeen(c.cust)).includes(created.evtRows[1].id));
  rec('RLS customer does NOT see support1 C event', false, (await evtsSeen(c.cust)).includes(created.evtRows[0].id));
  rec('BYPASS revoked sees R event via scoped (should be DENIED)', false, (await evtsSeen(c.rev)).includes(created.evtRows[2].id));
  rec('RLS support3 sees 0 events', 0, (await evtsSeen(c.s3)).length);

  // direct job_submission_versions SELECT (broad support policy test on terminal Job D)
  const jsvSeen = async (client) => (await sel(client, 'job_submission_versions', { column: 'job_id', values: [jobIds.D] })).length;
  rec('BYPASS unrelated support3 reads D version (should be DENIED)', false, (await jsvSeen(c.s3)) > 0);
  rec('BYPASS support1 (not assigned/event on D) reads D version (should be DENIED)', false, (await jsvSeen(c.s1)) > 0);

  console.log(`\nSUMMARY: ${results.filter((r) => r.pass).length}/${results.length} passed; bypasses present: ${results.filter((r) => !r.pass && r.name.startsWith('BYPASS')).length}`);
}

try {
  await main();
} catch (e) {
  console.error('FATAL:', e.message);
  process.exitCode = 1;
} finally {
  if (created) { try { await cleanup(created); } catch (e) { console.error('CLEANUP FAILED:', e.message); process.exitCode = 1; } }
  for (const u of users) { try { await supaAdmin.auth.admin.deleteUser(u.id); } catch {} }
  const ok = results.length > 0 && results.every((r) => r.pass) && process.exitCode !== 1;
  process.exit(ok ? 0 : 1);
}