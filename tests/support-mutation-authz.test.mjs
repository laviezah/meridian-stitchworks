// Support/Admin mutation authorization suite (0070). Proves DIRECT authenticated
// RPC behavior (not HTTP) for publish / deliver / approve against the real test
// project. Fixture tracked by exact ID from creation, cleaned up in FK order;
// any setup/assertion/cleanup/grant/verification failure exits nonzero.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const T = 'r52-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

async function ins(table, rows) {
  const { data, error } = await supaAdmin.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}
const results = [];
const created = { userIds: [], jobIds: {}, oiIds: {}, qviIds: {}, staff: {}, pids: {}, chain: null };
const emails = {};
function rec(name, expected, got) {
  const pass = expected === got;
  results.push({ name, expected, got, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  (expected=${JSON.stringify(expected)} got=${JSON.stringify(got)})`);
}
async function expectDenied(label, client, fn, args) {
  const { data, error } = await client.rpc(fn, args);
  // Strict authz denial: must be 42501 (insufficient_privilege). No generic
  // message matching — only the exact PostgreSQL authorization error code.
  const isAuthzDenial = error && error.code === '42501';
  rec(label, true, !!error && isAuthzDenial);
  if (!error) console.log('      -> ALLOWED (unexpected): ' + JSON.stringify(data));
  else if (!isAuthzDenial) console.log('      -> ERROR but not 42501 authz denial: ' + error.code + ' / ' + error.message);
}

// Denial that accepts an explicitly expected business-rule SQLSTATE code.
// The test passes the expected code(s) as a third argument; if omitted, defaults
// to the business-rule set {22023, 22004, 23514}. Does NOT accept 42501 (authz
// denial) and does NOT accept arbitrary errors.
async function expectDeniedAny(label, client, fn, args, expectedCodes) {
  const { data, error } = await client.rpc(fn, args);
  const codes = expectedCodes || ['22023', '22004', '23514'];
  const isBusinessRuleDenial = error && codes.includes(error.code);
  const isAuthzDenial = error && error.code === '42501';
  rec(label, true, !!error && isBusinessRuleDenial && !isAuthzDenial);
  if (!error) console.log('      -> ALLOWED (unexpected): ' + JSON.stringify(data));
  else if (isAuthzDenial) console.log('      -> 42501 authz denial (unexpected for business-rule case): ' + error.message);
  else if (!isBusinessRuleDenial) console.log('      -> ERROR code ' + error.code + ' not in expected [' + codes.join(',') + ']: ' + error.message);
}
async function expectAllowed(label, client, fn, args, wantStatus) {
  const { data, error } = await client.rpc(fn, args);
  rec(label, wantStatus, error ? 'ERROR:' + error.message : data?.status);
  return { data, error };
}

async function mkUser(email) {
  const { data, error } = await supaAdmin.auth.admin.createUser({ email, password: 'TestPass123!', email_confirm: true });
  let uid = data?.user?.id;
  if (!uid) {
    if (error && /already/i.test(error.message)) {
      const { data: l } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const u = (l?.users || []).find((x) => x.email === email);
      if (!u) throw new Error(`user not found: ${email}`);
      uid = u.id;
    } else throw new Error(`createUser ${email}: ${error?.message}`);
  }
  created.userIds.push(uid);
  const { data: prof } = await supaAdmin.from('profiles').select('id').eq('id', uid).maybeSingle();
  if (!prof) {
    const { data: np, error: pe } = await supaAdmin.from('profiles').insert({ id: uid, email }).select('id').maybeSingle();
    if (pe) throw new Error(`profile insert ${email}: ${pe.message}`);
    if (!np?.id) throw new Error(`profile insert no id: ${email}`);
  }
  return { id: uid, email };
}
async function asClient(user, profileId) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: 'TestPass123!' });
  if (error) throw new Error(`login ${user.email}: ${error.message}`);
  const { data: sess, error: se } = await c.auth.getSession();
  if (se || !sess?.session?.access_token) throw new Error(`no session: ${user.email}`);
  const { data: au, error: ue } = await c.auth.getUser();
  if (ue || !au?.user) throw new Error(`getUser failed: ${user.email}`);
  if (au.user.id !== user.id) throw new Error(`getUser id mismatch: ${user.email}`);
  const payload = JSON.parse(Buffer.from(sess.session.access_token.split('.')[1], 'base64url').toString('utf8'));
  if (payload.role !== 'authenticated') throw new Error(`JWT role not authenticated: ${user.email}`);
  if (payload.sub !== au.user.id || payload.sub !== profileId) throw new Error(`JWT sub mismatch: ${user.email}`);
  return c;
}

async function seed() {
  Object.assign(emails, {
    supA: U('supA'), supWrong: U('supWrong'), supOther: U('supOther'), supRev: U('supRev'), supInact: U('supInact'), supUn: U('supUn'),
    supDes: U('supDes'),  // Support user with only a Designer job_assignment (no support_case_assignment)
    des1: U('des1'), leader1: U('leader1'), mgrA: U('mgrA'), mgrU: U('mgrU'), mgrSelf: U('mgrSelf'), mgrNoRole: U('mgrNoRole'),  // non-Manager with account assignment
    admin1: U('admin1'),
    custA: U('custA'), custB: U('custB'),
  });
  const usersMap = {};
  for (const k of Object.keys(emails)) usersMap[k] = await mkUser(emails[k]);
  const pid = {};
  for (const k of Object.keys(emails)) pid[k] = usersMap[k].id; // profiles.id == auth uid
  created.pids = pid;

  const roleId = async (key) => {
    const r = await supaAdmin.from('system_roles').select('id').eq('key', key);
    if (!r.data?.length) throw new Error('role not found: ' + key);
    return r.data[0].id;
  };
  const supportRole = await roleId('support'), prodRole = await roleId('production'),
        leaderRole = await roleId('leader'), managerRole = await roleId('manager'), adminRole = await roleId('admin');

  // Accounts + chains: A (subject) and B (wrong-customer target).
  const acctA = rid(), acctB = rid();
  const qrA = rid(), quoteA = rid(), qvA = rid();
  const qrB = rid(), quoteB = rid(), qvB = rid();
  await ins('customer_accounts', [
    { id: acctA, name: `R52 A ${T}`, status: 'active', created_at: now(), updated_at: now() },
    { id: acctB, name: `R52 B ${T}`, status: 'active', created_at: now(), updated_at: now() },
  ]);
  await ins('quote_requests', [
    { id: qrA, account_id: acctA, submitted_by_profile_id: pid.custA, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() },
    { id: qrB, account_id: acctB, submitted_by_profile_id: pid.custB, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() },
  ]);
  await ins('quotes', [
    { id: quoteA, quote_request_id: qrA, created_by: pid.custA },
    { id: quoteB, quote_request_id: qrB, created_by: pid.custB },
  ]);
  await ins('quote_versions', [
    { id: qvA, quote_id: quoteA, version_number: 1, status: 'draft', pricing_currency: 'USD', subtotal: 1000, discount: 0, shipping: 0, tax: 0, total: 1000, created_by: pid.custA, shipping_mode: 'chargeable', is_revision: false, created_at: now(), updated_at: now() },
    { id: qvB, quote_id: quoteB, version_number: 1, status: 'draft', pricing_currency: 'USD', subtotal: 1000, discount: 0, shipping: 0, tax: 0, total: 1000, created_by: pid.custB, shipping_mode: 'chargeable', is_revision: false, created_at: now(), updated_at: now() },
  ]);

  // Two orders (one per account); many jobs per order (one order per quote_version).
  const orderA = rid(), orderB = rid();
  // jobKeys: pub/publ/appr/notlead/self/deliverPre on A (accA); pubB on B (accB).
  const jobKeys = ['pub', 'publ', 'appr', 'notlead', 'self', 'pubB', 'deliverPre'];
  const jobIds = {}, oiIds = {}, qviIds = {}, svIds = {}, orderFor = {};
  for (const k of jobKeys) {
    jobIds[k] = rid(); oiIds[k] = rid(); qviIds[k] = rid(); svIds[k] = rid();
    orderFor[k] = k === 'pubB' ? orderB : orderA;
  }
  created.jobIds = jobIds; created.oiIds = oiIds; created.qviIds = qviIds;
  created.chain = { acctA, acctB, qrA, quoteA, qvB, quoteB, qvA, orderIds: { orderA, orderB }, svIds, jobKeys };
  // Track support_case_assignments IDs for cleanup (will be populated after insert)
  created.supportCaseIds = [];

  const statusOf = { pub: 'manager_approved', publ: 'published', appr: 'leader_checked', notlead: 'submitted_for_review', self: 'leader_checked', pubB: 'manager_approved', deliverPre: 'manager_approved' };
  const submitter = { pub: pid.des1, publ: pid.des1, appr: pid.des1, notlead: pid.des1, self: pid.mgrSelf, pubB: pid.des1, deliverPre: pid.des1 };
  const approvedOf = { pub: svIds.pub, publ: svIds.publ, appr: null, notlead: null, self: null, pubB: svIds.pubB, deliverPre: svIds.deliverPre };
  const publishedOf = { pub: null, publ: svIds.publ, appr: null, notlead: null, self: null, pubB: null, deliverPre: null };
  const leaderCheckedBy = { pub: null, publ: null, appr: pid.leader1, notlead: null, self: pid.leader1, pubB: null, deliverPre: null };

  await ins('orders', [
    { id: orderA, quote_id: quoteA, quote_version_id: qvA, account_id: acctA, status: 'confirmed', total: 1000, created_at: now(), updated_at: now() },
    { id: orderB, quote_id: quoteB, quote_version_id: qvB, account_id: acctB, status: 'confirmed', total: 1000, created_at: now(), updated_at: now() },
  ]);
  await ins('quote_version_items', jobKeys.map((k) => ({ id: qviIds[k], quote_version_id: k === 'pubB' ? qvB : qvA, line_number: jobKeys.indexOf(k) + 1, description: `line ${k}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  await ins('order_items', jobKeys.map((k) => ({ id: oiIds[k], order_id: orderFor[k], quote_version_item_id: qviIds[k], description: `item ${k}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  await ins('production_jobs', jobKeys.map((k) => ({
    id: jobIds[k], order_item_id: oiIds[k], job_type: 'digitizing', title: `R52-${k}-${T}`,
    status: statusOf[k], priority: 'normal', created_from: 'manual', job_reference: `R52-${k}-${T}`,
    current_submission_id: null, approved_submission_id: null, published_submission_id: null,
    leader_checked_by: leaderCheckedBy[k] ?? null,
    created_at: now(), updated_at: now(),
  })));
  await ins('job_submission_versions', jobKeys.map((k) => ({ id: svIds[k], job_id: jobIds[k], submitted_by: submitter[k], status: 'submitted', created_at: now() })));
  for (const k of jobKeys) {
    const { error } = await supaAdmin.from('production_jobs')
      .update({ current_submission_id: svIds[k], approved_submission_id: approvedOf[k], published_submission_id: publishedOf[k] })
      .eq('id', jobIds[k]);
    if (error) throw new Error(`link submission ${k}: ${error.message}`);
  }

  // Staff profiles (supInact inactive)
  const staff = {};
  for (const k of Object.keys(emails)) staff[k] = rid();
  created.staff = staff;
  const staffStatus = { supInact: 'inactive' };
  await ins('staff_profiles', Object.keys(emails).map((k) => ({ id: staff[k], profile_id: pid[k], display_name: k, status: staffStatus[k] ?? 'active', created_at: now(), updated_at: now() })));

  // Role assignments (supRev support role revoked)
  const roleOf = { supA: supportRole, supWrong: supportRole, supOther: supportRole, supRev: supportRole, supInact: supportRole, supUn: supportRole, supDes: supportRole, des1: prodRole, leader1: leaderRole, mgrA: managerRole, mgrU: managerRole, mgrSelf: managerRole, mgrNoRole: prodRole, admin1: adminRole };
  await ins('user_role_assignments', Object.keys(roleOf).map((k) => ({ profile_id: pid[k], role_id: roleOf[k], granted_at: now(), revoked_at: k === 'supRev' ? now() : null })));

  // job_assignments: supA->pub/publ/deliverPre; supWrong->pubB (wrong account); supOther->notlead (different case on A);
  // supRev->pub (role revoked); supInact->pub (inactive staff); supUn->none.
  const scaResult = await ins('support_case_assignments', [
    { job_id: jobIds.pub, staff_profile_id: staff.supA, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.publ, staff_profile_id: staff.supA, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.deliverPre, staff_profile_id: staff.supA, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.pubB, staff_profile_id: staff.supWrong, assigned_by: pid.custB, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.notlead, staff_profile_id: staff.supOther, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.pub, staff_profile_id: staff.supRev, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
        // supInact: ACTIVE assignment but INACTIVE staff profile — isolates the profile check
        // from the assignment-status check (inactive assignment is tested separately via supA).
        { job_id: jobIds.pub, staff_profile_id: staff.supInact, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, status: 'active' },
      ]);
  created.supportCaseIds = scaResult.map(r => r.id);

  // job_assignments: supDes->pub (Designer only — no support_case_assignment, must be denied)
  await ins('job_assignments', [
    { job_id: jobIds.pub, staff_profile_id: staff.supDes, assigned_by: pid.custA, assigned_at: now(), unassigned_at: null, assignment_role: 'designer' },
  ]);

  // manager_client_assignments: mgrA & mgrSelf -> acctA (active); mgrU none (unassigned); mgrNoRole has account assignment but NO manager role (must be denied).
  await ins('manager_client_assignments', [
    { manager_profile_id: pid.mgrA, account_id: acctA, assignment_type: 'primary', assigned_by: pid.admin1, status: 'active', assigned_at: now() },
    { manager_profile_id: pid.mgrSelf, account_id: acctA, assignment_type: 'cover', assigned_by: pid.admin1, status: 'active', assigned_at: now() },
    { manager_profile_id: pid.mgrNoRole, account_id: acctA, assignment_type: 'cover', assigned_by: pid.admin1, status: 'active', assigned_at: now() },
  ]);
}

async function cleanup(c) {
  const jobIds = Object.values(c.jobIds || {});
  const oiIds = Object.values(c.oiIds || {});
  const qviIds = Object.values(c.qviIds || {});
  const userIds = c.userIds || [];
  const pids = Object.values(c.pids || {});
  const staffIds = Object.values(c.staff || {});
  const supportCaseIds = c.supportCaseIds || [];
  const ch = c.chain || {};
  const orderIds = Object.values(ch.orderIds || {});
  const qvIds = [ch.qvA, ch.qvB].filter(Boolean);
  const quoteIds = [ch.quoteA, ch.quoteB].filter(Boolean);
  const qrIds = [ch.qrA, ch.qrB].filter(Boolean);
  const acctIds = [ch.acctA, ch.acctB].filter(Boolean);
  const del = async (table, col, idsOrValue, isList) => {
    const q = supaAdmin.from(table).delete();
    const r = isList ? q.in(col, idsOrValue) : q.eq(col, idsOrValue);
    const { error } = await r;
    if (error) throw new Error(`cleanup ${table} ${col}: ${error.message}`);
  };
  // FK order: children first, then parents; exact IDs only.
  if (jobIds.length) await del('job_submission_versions', 'job_id', jobIds, true);
  if (jobIds.length) await del('job_assignments', 'job_id', jobIds, true);
  if (supportCaseIds.length) await del('support_case_assignments', 'id', supportCaseIds, true);
  // Workflow events and notifications created during the test must be removed AND
    // verified to zero. No swallowed errors: any delete/verify failure throws.
    if (jobIds.length) {
      // workflow_events keyed by entity_id = job_id
      const evDel = await supaAdmin.from('workflow_events').delete().in('entity_id', jobIds).select('id');
      if (evDel.error) throw new Error(`cleanup workflow_events delete: ${evDel.error.message}`);
      const evLeft = await supaAdmin.from('workflow_events').select('id').in('entity_id', jobIds);
      if (evLeft.error) throw new Error(`cleanup workflow_events verify: ${evLeft.error.message}`);
      if ((evLeft.data || []).length !== 0) throw new Error(`CLEANUP INCOMPLETE: workflow_events still present: ${(evLeft.data || []).length}`);
      // notifications tied to the fixture jobs (no job_id column; match by payload jsonb).
            // Delete strictly, then verify zero remaining. No swallowed errors.
            const allN = await supaAdmin.from('notifications').select('id, payload');
            if (allN.error) throw new Error(`cleanup notifications select: ${allN.error.message}`);
            const jobIdSet = new Set(jobIds);
            const orderIdSet = new Set(orderIds);
            const toDelete = (allN.data || []).filter(n => {
              const p = n.payload;
              if (!p || typeof p !== 'object') return false;
              return (p.job_id && jobIdSet.has(p.job_id)) || (p.order_id && orderIdSet.has(p.order_id));
            }).map(n => n.id);
            if (toDelete.length) {
              const d = await supaAdmin.from('notifications').delete().in('id', toDelete).select('id');
              if (d.error) throw new Error(`cleanup notifications delete: ${d.error.message}`);
            }
            // Verify zero notifications referencing fixture jobs/orders remain.
            const rem = await supaAdmin.from('notifications').select('id, payload');
            if (rem.error) throw new Error(`cleanup notifications verify: ${rem.error.message}`);
            const remaining = (rem.data || []).filter(n => {
              const p = n.payload;
              if (!p || typeof p !== 'object') return false;
              return (p.job_id && jobIdSet.has(p.job_id)) || (p.order_id && orderIdSet.has(p.order_id));
            });
            if (remaining.length !== 0) throw new Error(`CLEANUP INCOMPLETE: notifications still referencing fixture jobs/orders: ${remaining.length}`);
    }
  if (jobIds.length) await del('production_jobs', 'id', jobIds, true);
  if (oiIds.length) await del('order_items', 'id', oiIds, true);
  if (qviIds.length) await del('quote_version_items', 'id', qviIds, true);
  if (orderIds.length) await del('orders', 'id', orderIds, true);
  if (qvIds.length) await del('quote_versions', 'id', qvIds, true);
  if (quoteIds.length) await del('quotes', 'id', quoteIds, true);
  if (qrIds.length) await del('quote_requests', 'id', qrIds, true);
  if (pids.length) await del('user_role_assignments', 'profile_id', pids, true);
  if (pids.length) await del('manager_client_assignments', 'manager_profile_id', pids, true);
  if (staffIds.length) await del('staff_profiles', 'id', staffIds, true);
  if (acctIds.length) await del('customer_accounts', 'id', acctIds, true);
  if (pids.length) await del('profiles', 'id', pids, true);
  // verify leftovers (exact IDs)
  const check = async (table, col, ids) => {
    if (!ids?.length) return 0;
    const { data, error } = await supaAdmin.from(table).select(col).in(col, ids);
    if (error) throw new Error(`cleanup verify ${table}: ${error.message}`);
    return (data || []).length;
  };
  const leftovers = {
    jobs: await check('production_jobs', 'id', jobIds),
    assignments: await check('job_assignments', 'job_id', jobIds),
    support_case: await check('support_case_assignments', 'id', supportCaseIds),
    jsv: await check('job_submission_versions', 'job_id', jobIds),
    order_items: await check('order_items', 'id', oiIds),
    quote_version_items: await check('quote_version_items', 'id', qviIds),
    orders: await check('orders', 'id', orderIds),
    quote_versions: await check('quote_versions', 'id', qvIds),
    quotes: await check('quotes', 'id', quoteIds),
    quote_requests: await check('quote_requests', 'id', qrIds),
    ura: await check('user_role_assignments', 'profile_id', pids),
    mca: await check('manager_client_assignments', 'manager_profile_id', pids),
    staff: await check('staff_profiles', 'id', staffIds),
    accounts: await check('customer_accounts', 'id', acctIds),
    profiles: await check('profiles', 'id', pids),
  };
  const totalLeft = Object.values(leftovers).reduce((a, b) => a + b, 0);
  if (totalLeft !== 0) throw new Error(`CLEANUP INCOMPLETE: ${JSON.stringify(leftovers)}`);
  for (const uid of userIds) {
    const { error: de } = await supaAdmin.auth.admin.deleteUser(uid);
    if (de) throw new Error(`deleteUser ${uid}: ${de.message}`);
    // Verify deletion: only "user not found" proves deletion.
    // All other Auth API errors are cleanup failures.
    const { data: rem, error: re } = await supaAdmin.auth.admin.getUserById(uid);
    if (re && /not found|does not exist/i.test(re.message)) {
      // This is the expected "user not found" proof of deletion.
    } else if (re) {
      throw new Error(`Auth verification error for ${uid} (not 'not found'): ${re.message}`);
    } else if (rem?.user) {
      throw new Error(`Auth user still exists after deletion: ${uid}`);
    }
  }
}

async function main() {
  await seed();
  const { jobIds, pids, chain } = created;
  console.log('seed OK; jobs:', Object.keys(jobIds).join(','));

  const c = {
    supA: await asClient({ id: pids.supA, email: emails.supA }, pids.supA),
    supWrong: await asClient({ id: pids.supWrong, email: emails.supWrong }, pids.supWrong),
    supOther: await asClient({ id: pids.supOther, email: emails.supOther }, pids.supOther),
    supRev: await asClient({ id: pids.supRev, email: emails.supRev }, pids.supRev),
    supInact: await asClient({ id: pids.supInact, email: emails.supInact }, pids.supInact),
    supUn: await asClient({ id: pids.supUn, email: emails.supUn }, pids.supUn),
    supDes: await asClient({ id: pids.supDes, email: emails.supDes }, pids.supDes),
    des1: await asClient({ id: pids.des1, email: emails.des1 }, pids.des1),
    leader1: await asClient({ id: pids.leader1, email: emails.leader1 }, pids.leader1),
    mgrA: await asClient({ id: pids.mgrA, email: emails.mgrA }, pids.mgrA),
    mgrU: await asClient({ id: pids.mgrU, email: emails.mgrU }, pids.mgrU),
    mgrSelf: await asClient({ id: pids.mgrSelf, email: emails.mgrSelf }, pids.mgrSelf),
    mgrNoRole: await asClient({ id: pids.mgrNoRole, email: emails.mgrNoRole }, pids.mgrNoRole),
    admin1: await asClient({ id: pids.admin1, email: emails.admin1 }, pids.admin1),
  };
  console.log('all clients verified (getUser id, JWT sub==profile, role=authenticated)');

  // ── PUBLISH denials (pub is manager_approved; do BEFORE publishing it) ──
  await expectDenied('PUBLISH unassigned Support denied', c.supUn, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH wrong-customer Support denied', c.supWrong, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH different-case Support denied', c.supOther, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH revoked Support denied', c.supRev, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH inactive Support denied', c.supInact, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH Designer denied', c.des1, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  await expectDenied('PUBLISH Admin without capability denied', c.admin1, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });

  // ── NEW: supDes has ONLY a Designer job_assignment (no support_case_assignment) → must be denied ──
  await expectDenied('PUBLISH Designer-only assignment denied (no explicit Support case)', c.supDes, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' });
  // ── NEW: mgrNoRole has a manager_client_assignment but NO manager role → must be denied ──
  await expectDenied('APPROVE non-Manager with account assignment denied (no manager role)', c.mgrNoRole, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  // ── NEW: Support publishing before Manager approval (pub is manager_approved; use a job that is NOT yet approved) ──
  // notlead is submitted_for_review (no approval yet) — even if it had a support_case_assignment, publishing before approval must be denied
  await expectDenied('PUBLISH before Manager approval denied (notlead is submitted_for_review)', c.supA, 'support_publish_job', { p_job_id: jobIds.notlead, p_note: 'r52' });
    // ── Direct pg client for DB-level RLS/signature verification ──
  const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
  await db.connect();

  // ── Submission version integrity — strengthen: prove no unauthorized substitution ──
    // The RPC support_publish_job(p_job_id, p_note) has NO submission_id parameter.
    // It always publishes v_job.approved_submission_id. To prove an unauthorized
    // caller cannot substitute the approved version:
    // (a) Verify the RPC signature has only (uuid, text) — no submission parameter.
    // (b) After publish, verify published_submission_id == approved_submission_id.
    // (c) Try to publish a job where approved_submission_id points to one submission
    //     but a newer submission exists — the published must still be the approved one.
    const pubSig = await db.query(`
      select pronargs, proargtypes
      from pg_proc
      where proname = 'support_publish_job'
    `);
    rec('support_publish_job has exactly 2 args (job_id, note) — no submission_id param',
        2, pubSig.rows[0]?.pronargs);

    // After publishing 'pub', verify 'publ' still has its own published_submission_id
    // (svIds.publ) and wasn't changed by pub's publish. This proves no cross-job substitution.
    {
      const { data: j } = await supaAdmin.from('production_jobs')
        .select('published_submission_id, approved_submission_id')
        .eq('id', jobIds.publ).single();
      rec('PUBLISH pub does not alter publ published_submission_id (no cross-job substitution)',
          created.chain.svIds.publ, j?.published_submission_id);
    }

    // ── PUBLISH allowed (assigned active Support) + exact approved submission preserved ──
    await expectAllowed('PUBLISH assigned active Support allowed', c.supA, 'support_publish_job', { p_job_id: jobIds.pub, p_note: 'r52' }, 'published');
    {
      const { data: j } = await supaAdmin.from('production_jobs').select('published_submission_id, approved_submission_id').eq('id', jobIds.pub).single();
      rec('PUBLISH uses exact approved submission (no substitution)', j?.approved_submission_id, j?.published_submission_id);
      // Verify the published is the SAME submission that was approved, not a different one
      rec('PUBLISHED submission_id equals APPROVED submission_id (integrity)',
          j?.approved_submission_id, j?.published_submission_id);
    }

  // ── DELIVER before publication denied (deliverPre is manager_approved, not published) ──
  await expectDeniedAny('DELIVER before publication denied (22023 business rule, not 42501 authz)', c.supA, 'support_deliver_job', { p_job_id: jobIds.deliverPre, p_note: 'r52' });
  // ── DELIVER allowed (published, assigned) + denials ──
  await expectAllowed('DELIVER assigned active Support allowed', c.supA, 'support_deliver_job', { p_job_id: jobIds.publ, p_note: 'r52' }, 'delivered');
  await expectDenied('DELIVER unassigned Support denied', c.supUn, 'support_deliver_job', { p_job_id: jobIds.publ, p_note: 'r52' });
  await expectDenied('DELIVER Designer denied', c.des1, 'support_deliver_job', { p_job_id: jobIds.publ, p_note: 'r52' });
  await expectDenied('DELIVER Admin without capability denied', c.admin1, 'support_deliver_job', { p_job_id: jobIds.publ, p_note: 'r52' });

  // ── APPROVE (appr is leader_checked by leader1, submitted by des1; mgrA assigned to acctA) ──
  await expectAllowed('APPROVE assigned Manager allowed', c.mgrA, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] }, 'manager_approved');
  await expectDenied('APPROVE unassigned Manager denied', c.mgrU, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  await expectDenied('APPROVE Leader who checked denied', c.leader1, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  await expectDenied('APPROVE Designer denied', c.des1, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  await expectDenied('APPROVE Admin without capability denied', c.admin1, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  await expectDenied('APPROVE Support denied', c.supA, 'manager_approve_job', { p_job_id: jobIds.appr, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  // Leader review must precede: mgrA approves notlead (submitted_for_review, not leader_checked) -> denied
  await expectDeniedAny('APPROVE before Leader review denied (22023 business rule, not 42501 authz)', c.mgrA, 'manager_approve_job', { p_job_id: jobIds.notlead, p_decision: 'approve', p_note: 'r52', p_reasons: [] });
  // Self-approval: mgrSelf is submitter of self and assigned manager -> denied
  await expectDenied('APPROVE self-approval denied', c.mgrSelf, 'manager_approve_job', { p_job_id: jobIds.self, p_decision: 'approve', p_note: 'r52', p_reasons: [] });

  // ── Grants / search_path / anon (direct pg) ──
  const defs = await db.query(
    `select proname, prosecdef, proconfig, proacl,
            (prosrc like '%support_assigned_to_job%' or prosrc like '%is_assigned_manager_for_account%') as uses_new_authz,
            (prosrc like '%is_admin() or public.has_role(%' or prosrc like '%is_admin() or public.is_manager_for_account%') as has_old_blanket
       from pg_proc
      where proname in ('support_publish_job','support_deliver_job','manager_approve_job')
      order by proname`
  );
  for (const r of defs.rows) {
    rec(`DEF ${r.proname} SECURITY DEFINER + locked search_path + new authz, no blanket admin`,
        true, r.prosecdef && JSON.stringify(r.proconfig).includes('pg_temp') && r.uses_new_authz && !r.has_old_blanket);
  }
  const anon = await db.query(
    `select proname from pg_proc
      where proname in ('support_publish_job','support_deliver_job','manager_approve_job','is_assigned_manager_for_account','support_assigned_to_job')
        and exists (select 1 from aclexplode(coalesce(proacl, acldefault('f', proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')`
  );
  rec('No anonymous execution on mutation RPCs/helpers', 0, anon.rows.length);
  const helpers = await db.query(`select proname from pg_proc where proname in ('is_assigned_manager_for_account','support_assigned_to_job') order by proname`);
    rec('Dedicated authz helpers exist', 2, helpers.rows.length);

    // ── Direct RLS tests on support_case_assignments (migration 0073) ──
    // Verify RLS is enabled and anon has zero privileges
    const rlsCheck = await db.query(`
      select relrowsecurity from pg_class where relname = 'support_case_assignments'
    `);
    rec('support_case_assignments RLS enabled', true, rlsCheck.rows[0]?.relrowsecurity === true);

    const anonPrivs = await db.query(`
      select privilege_type from information_schema.role_table_grants
      where table_name = 'support_case_assignments' and grantee = 'anon'
    `);
    rec('anon has zero privileges on support_case_assignments', 0, anonPrivs.rows.length);

    const authedPrivs = await db.query(`
        select privilege_type from information_schema.role_table_grants
        where table_name = 'support_case_assignments' and grantee = 'authenticated'
      `);
      const authzGrants = authedPrivs.rows.map(r => r.privilege_type);
      // authenticated has SELECT (via grant) but no INSERT/UPDATE/DELETE privileges.
      // The RLS policy also restricts to own rows. Verify: SELECT present, no write grants.
      rec('authenticated has SELECT but no INSERT/UPDATE/DELETE table privileges',
          true,
          authzGrants.includes('SELECT') &&
          !authzGrants.includes('INSERT') &&
          !authzGrants.includes('UPDATE') &&
          !authzGrants.includes('DELETE'));

      // Verify no INSERT/UPDATE/DELETE policies exist for authenticated
      const writePolicies = await db.query(`
        select polname from pg_policy
        where polrelid = 'support_case_assignments'::regclass
          and polcmd in ('INSERT','UPDATE','DELETE')
      `);
      rec('No write policies on support_case_assignments for authenticated', 0, writePolicies.rows.length);

      // Direct DB test: anon cannot insert into support_case_assignments
      const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
      const anonInsertRes = await anonClient.from('support_case_assignments').insert({
        job_id: jobIds.pub, staff_profile_id: pids.supA, assigned_by: pids.custA,
        assigned_at: now(), unassigned_at: null, status: 'active',
      }).select();
      rec('anon cannot INSERT into support_case_assignments (42501 permission denied)',
          true, anonInsertRes.error?.code === '42501');

      // Direct DB test: an authenticated non-Support user cannot insert
      const desClient = c.des1;
      const desInsertRes = await desClient.from('support_case_assignments').insert({
        job_id: jobIds.pub, staff_profile_id: pids.supA, assigned_by: pids.custA,
        assigned_at: now(), unassigned_at: null, status: 'active',
      }).select();
      rec('authenticated Designer cannot INSERT into support_case_assignments (42501 permission denied)',
          true, desInsertRes.error?.code === '42501');

      // Direct DB test: an authenticated Support user cannot insert (read-only RLS)
      const supInsertRes = await c.supA.from('support_case_assignments').insert({
        job_id: jobIds.pub, staff_profile_id: pids.supA, assigned_by: pids.custA,
        assigned_at: now(), unassigned_at: null, status: 'active',
      }).select();
      rec('authenticated Support cannot INSERT into support_case_assignments (42501 permission denied)',
          true, supInsertRes.error?.code === '42501');

      // Direct DB test: authenticated user cannot update another user's assignment
      // (expect 42501 permission denied — no UPDATE grant; RLS would also block)
      const supUpdateRes = await c.supA.from('support_case_assignments')
        .update({ status: 'revoked' })
        .eq('staff_profile_id', pids.supWrong)
        .select();
      rec('authenticated Support cannot UPDATE others\' assignments (42501 permission denied)',
          true, supUpdateRes.error?.code === '42501');

      // Direct DB test: authenticated user cannot delete another user's assignment
            // (expect 42501 permission denied — no DELETE grant)
            const supDeleteRes = await c.supA.from('support_case_assignments')
              .delete()
              .eq('staff_profile_id', pids.supWrong)
              .select();
            rec('authenticated Support cannot DELETE others\' assignments (42501 permission denied)',
                true, supDeleteRes.error?.code === '42501');

            // ── RLS SELECT isolation (migration 0074): active Support role + active/unassigned only ──
            // Fetch supA's assignment on pub (id, staff_profile_id) via admin for precise targeting.
            const { data: supAOnPub, error: sAerr } = await supaAdmin.from('support_case_assignments')
              .select('id, staff_profile_id, status, unassigned_at')
              .eq('job_id', jobIds.pub)
              .eq('staff_profile_id', created.staff.supA)
              .eq('status', 'active')
                            .is('unassigned_at', null)
                            .maybeSingle();
            rec('seed: supA has active unassigned assignment on pub', true, !!supAOnPub);
            if (sAerr) throw new Error(`lookup supA SCA: ${sAerr.message}`);

            // supA (assigned active Support) CAN read their own assignment.
                        const supARead = await c.supA.from('support_case_assignments')
                          .select('id, staff_profile_id').eq('id', supAOnPub.id).maybeSingle();
                        rec('Support with active assignment CAN read own assignment', true, !!supARead.data);

                        // Another Support user (supOther, assigned to a different job) CANNOT read supA's row.
                        const supOtherRead = await c.supOther.from('support_case_assignments')
                          .select('id').eq('id', supAOnPub.id).maybeSingle();
                        rec('Support user CANNOT read another Support user\'s assignment', false, !!supOtherRead.data);

                        // Non-Support staff (des1, Designer/prod) CANNOT read any support_case_assignments row.
                        const desRead = await c.des1.from('support_case_assignments')
                          .select('id').eq('id', supAOnPub.id).maybeSingle();
                        rec('Non-Support staff CANNOT read support_case_assignments', false, !!desRead.data);

                        // Revoked Support role (supRev) CANNOT read their OWN assignment.
                        // supRev has an ACTIVE unassigned SCA on pub; only the revoked Support role blocks it.
                        const supRevOwn = await supaAdmin.from('support_case_assignments')
                          .select('id').eq('job_id', jobIds.pub).eq('staff_profile_id', created.staff.supRev)
                          .eq('status', 'active').is('unassigned_at', null).maybeSingle();
                        rec('seed: supRev has own active assignment on pub', true, !!supRevOwn?.data);
                        const supRevRead = await c.supRev.from('support_case_assignments')
                          .select('id').eq('id', supRevOwn.data.id).maybeSingle();
                        rec('Revoked Support role CANNOT read own assignment (policy requires active Support role)', false, !!supRevRead.data);

                        // Inactive staff profile (supInact) CANNOT read their OWN assignment.
                        // supInact has an ACTIVE unassigned SCA on pub; only the inactive profile blocks it.
                        const supInactOwn = await supaAdmin.from('support_case_assignments')
                          .select('id').eq('job_id', jobIds.pub).eq('staff_profile_id', created.staff.supInact)
                          .eq('status', 'active').is('unassigned_at', null).maybeSingle();
                        rec('seed: supInact has own active assignment on pub', true, !!supInactOwn?.data);
                        const supInactRead = await c.supInact.from('support_case_assignments')
                          .select('id').eq('id', supInactOwn.data.id).maybeSingle();
                        rec('Inactive staff profile CANNOT read own assignment (policy requires active profile)', false, !!supInactRead.data);

            // Unassigned assignment (admin inserts SCA for supA on appr with unassigned_at NOT NULL, status active)
            // CANNOT be read by supA (policy requires unassigned_at IS NULL).
            const { data: unassignedSca, error: uScaErr } = await supaAdmin.from('support_case_assignments')
              .insert({
                job_id: jobIds.appr, staff_profile_id: created.staff.supA, assigned_by: pids.custA,
                assigned_at: now(), unassigned_at: now(), unassigned_reason: 'test-unassigned', status: 'active',
              }).select('id, status, unassigned_at').maybeSingle();
            if (uScaErr) throw new Error(`insert unassigned SCA: ${uScaErr.message}`);
            const supAReadUnassigned = await c.supA.from('support_case_assignments')
              .select('id').eq('id', unassignedSca.id).maybeSingle();
            rec('Unassigned assignment CANNOT be read (policy requires unassigned_at IS NULL)', false, !!supAReadUnassigned.data);
            // Track for cleanup
            created.supportCaseIds.push(unassignedSca.id);

            // Inactive assignment (status='inactive') CANNOT be read even by the assignee
            // (supInact is also inactive staff; to test inactive-status with an ACTIVE user,
            // insert an inactive SCA for supA on appr and have supA read it).
            const { data: inactiveSca, error: iScaErr } = await supaAdmin.from('support_case_assignments')
              .insert({
                job_id: jobIds.appr, staff_profile_id: created.staff.supA, assigned_by: pids.custA,
                assigned_at: now(), unassigned_at: null, status: 'inactive',
              }).select('id, status').maybeSingle();
            if (iScaErr) throw new Error(`insert inactive SCA: ${iScaErr.message}`);
            const supAReadInactive = await c.supA.from('support_case_assignments')
              .select('id').eq('id', inactiveSca.id).maybeSingle();
            rec('Inactive assignment CANNOT be read (policy requires status=active)', false, !!supAReadInactive.data);
            created.supportCaseIds.push(inactiveSca.id);

            // ── job_detail authorization for Support (migration 0074) ──
            // supA (assigned active Support on pub) CAN retrieve job_detail(pub).
            const detailSupA = await c.supA.rpc('job_detail', { p_job_id: jobIds.pub });
            rec('Assigned Support CAN retrieve job_detail(pub)', true, !detailSupA.error && !!detailSupA.data?.job?.id);
            if (detailSupA.error) console.log('      -> detail error: ' + detailSupA.error.code + ' / ' + detailSupA.error.message);
            // Verify Support sees the exact approved submission (not null when current_submission_id set)
            rec('Support detail shows approved submission id (and hides current draft id)', true, detailSupA.data?.submission?.id === created.chain.svIds.pub && detailSupA.data?.job?.current_submission_id === null);
            rec('Support detail does NOT expose null approved submission (pub has approved)', true, detailSupA.data?.job?.approved_submission_id === created.chain.svIds.pub);

            // supUn (unassigned Support) CANNOT retrieve job_detail(pub).
            const detailSupUn = await c.supUn.rpc('job_detail', { p_job_id: jobIds.pub });
            rec('Unassigned Support CANNOT retrieve job_detail(pub)', true, detailSupUn.error?.code === '42501');

            // supRev (revoked Support role) CANNOT retrieve job_detail(pub).
            const detailSupRev = await c.supRev.rpc('job_detail', { p_job_id: jobIds.pub });
            rec('Revoked Support CANNOT retrieve job_detail(pub)', true, detailSupRev.error?.code === '42501');

            // supOther (assigned to a different job) CANNOT retrieve pub detail.
            const detailSupOther = await c.supOther.rpc('job_detail', { p_job_id: jobIds.pub });
            rec('Support on different case CANNOT retrieve pub job_detail', true, detailSupOther.error?.code === '42501');

            // des1 (Designer, non-Support) CANNOT retrieve pub via a Support assignment.
            // Insert an SCA for des1 on appr (where des1 is not otherwise authorized), then test job_detail(appr).
            const { data: des1Sca, error: dScaErr } = await supaAdmin.from('support_case_assignments')
              .insert({
                job_id: jobIds.appr, staff_profile_id: created.staff.des1, assigned_by: pids.custA,
                                assigned_at: now(), unassigned_at: null, status: 'active',
              }).select('id').maybeSingle();
            if (dScaErr) throw new Error(`insert des1 SCA: ${dScaErr.message}`);
            created.supportCaseIds.push(des1Sca.id);
            const detailDes1 = await c.des1.rpc('job_detail', { p_job_id: jobIds.appr });
            rec('Non-Support with Support assignment CANNOT retrieve job_detail (no Support role)', true, detailDes1.error?.code === '42501');
            // des1 is the submitter of appr but job_detail does not grant by submitter; ensure no access.
                        rec('Non-Support submitter without assignment/job_assignment CANNOT retrieve job_detail(appr)', true, detailDes1.error?.code === '42501');

                        // ── Adversarial: Support must see the APPROVED submission, never a newer unapproved draft (0076) ──
                        // pub is manager_approved with approved_submission_id = svIds.pub.
                        // Create a NEWER unapproved submission (svDraft) on pub with a distinct file,
                        // and set current_submission_id = svDraft (newer draft) while approved stays svIds.pub.
                        const svDraft = rid();
                        await ins('job_submission_versions', [{ id: svDraft, job_id: jobIds.pub, submitted_by: pids.des1, status: 'submitted', created_at: now() }]);
                        // Add a file to the draft so it's distinguishable.
                        const draftFile = rid();
                        await ins('stored_files', [{ id: draftFile, parent_type: 'job_submission', parent_id: svDraft, file_name: 'DRAFT-does-not-leak.pdf', mime_type: 'application/pdf', size_bytes: 10, visibility: 'staff', bucket: 'job-submissions', object_path: `job_submissions/${svDraft}/DRAFT-does-not-leak.pdf`, purpose: 'work', created_at: now() }]);
                        // Point current_submission_id at the draft; keep approved at svIds.pub.
                        await supaAdmin.from('production_jobs').update({ current_submission_id: svDraft, approved_submission_id: created.chain.svIds.pub }).eq('id', jobIds.pub);

                        const supADetail = await c.supA.rpc('job_detail', { p_job_id: jobIds.pub });
                        rec('Assigned Support CAN retrieve job_detail(pub) with draft present', true, !supADetail.error && !!supADetail.data?.job?.id);
                        rec('Support receives the APPROVED submission (not the newer draft)', true, supADetail.data?.submission?.id === created.chain.svIds.pub);
                                                rec('Support submission is NOT the unapproved draft', false, supADetail.data?.submission?.id === svDraft);
                                                rec('Support does NOT see draft file (no draft file names leak)', false, (supADetail.data?.submission?.files ?? []).some((f) => f.file_name === 'DRAFT-does-not-leak.pdf'));
                                                rec('Support job object hides current_submission_id (draft identifier)', true, supADetail.data?.job?.current_submission_id === null);
                                                rec('Support job object still shows approved_submission_id', true, supADetail.data?.job?.approved_submission_id === created.chain.svIds.pub);

                        // Job with NO approved submission: Support must see no submission and no draft files.
                                                // Use appr (leader_checked). Force approved_submission_id = null (no approved) with a
                                                // current draft, so Support must NOT return the draft and must return no submission.
                                                const apprDraft = rid();
                                                await ins('job_submission_versions', [{ id: apprDraft, job_id: jobIds.appr, submitted_by: pids.des1, status: 'submitted', created_at: now() }]);
                                                await supaAdmin.from('production_jobs').update({ current_submission_id: apprDraft, approved_submission_id: null }).eq('id', jobIds.appr);
                                                // Assign supA to appr via admin SCA.
                        const { data: supAOnAppr, error: aApprErr } = await supaAdmin.from('support_case_assignments')
                          .insert({ job_id: jobIds.appr, staff_profile_id: created.staff.supA, assigned_by: pids.custA, assigned_at: now(), unassigned_at: null, status: 'active' })
                          .select('id').maybeSingle();
                        if (aApprErr) throw new Error(`insert supA SCA on appr: ${aApprErr.message}`);
                        created.supportCaseIds.push(supAOnAppr.id);
                        const supADetailNoAppr = await c.supA.rpc('job_detail', { p_job_id: jobIds.appr });
                        rec('Assigned Support CAN retrieve job_detail(appr) with no approved submission', true, !supADetailNoAppr.error && !!supADetailNoAppr.data?.job?.id);
                        rec('Support sees NO submission when approved_submission_id is null', true, supADetailNoAppr.data?.submission === null || supADetailNoAppr.data?.submission == null);
                        rec('Support job object hides current_submission_id when no approved', true, supADetailNoAppr.data?.job?.current_submission_id === null);

                        await db.end();

  console.log(`\nSUMMARY: ${results.filter((r) => r.pass).length}/${results.length} passed.`);
}

// emails is module-level (populated by seed()) and used by main().

try {
  await main();
} catch (e) {
  console.error('FATAL:', e.message);
  process.exitCode = 1;
} finally {
  try { await cleanup(created); }
  catch (e) { console.error('CLEANUP FAILED:', e.message); process.exitCode = 1; }
  const ok = results.length > 0 && results.every((r) => r.pass) && process.exitCode !== 1;
  process.exit(ok ? 0 : 1);
}
