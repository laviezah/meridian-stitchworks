// Direct support_authorized_jobs() (ACTIVE queue) + support_authorized_job_history()
// (HISTORICAL) RPC authorization tests (0080). Proves the SECURITY DEFINER helpers
// authorize the CALLER inside the function and SEPARATE active vs historical:
//  - active queue = actively assigned jobs only (excludes acted-on-not-assigned);
//  - history = jobs acted on (publish/deliver) that are NOT actively assigned;
//  - entity_type filter excludes non-production_job events in both;
//  - revoked Support / non-Support / anonymous get 42501 on BOTH functions.
// Direct RPC (not HTTP). Fixture tracked by exact id; any failure exits nonzero.
// TEST project jzmfoirxibdlziiqsibt only.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const T = 'r53-' + crypto.randomUUID().slice(0, 8);
const U = (n) => `${n}-${T}@example.com`;
const rid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const PW = 'TestPass123!';

async function ins(table, rows) {
  const { data, error } = await supaAdmin.from(table).insert(rows).select();
  if (error) throw new Error(`INSERT ${table}: ${error.message}`);
  return data;
}
const results = [];
function rec(name, expected, got) {
  const pass = expected === got;
  results.push({ name, expected, got, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  (expected=${JSON.stringify(expected)} got=${JSON.stringify(got)})`);
}
async function expectDenied42501(label, client, fn = 'support_authorized_jobs') {
  const { data, error } = await client.rpc(fn);
  const isAuthz = error && error.code === '42501';
  rec(label, true, !!isAuthz);
  if (!error) console.log('      -> ALLOWED (unexpected): ' + JSON.stringify(data));
  else if (!isAuthz) console.log('      -> ERROR not 42501: ' + error.code + ' / ' + error.message);
  return { data, error };
}
async function helperIds(client, fn = 'support_authorized_jobs') {
  const { data, error } = await client.rpc(fn);
  if (error) return { error };
  return { ids: ((data ?? [])).map((j) => j.id).sort() };
}
async function helperHistoryIds(client) {
  return helperIds(client, 'support_authorized_job_history');
}
async function mkUser(email) {
  const { data, error } = await supaAdmin.auth.admin.createUser({ email, password: PW, email_confirm: true });
  let uid = data?.user?.id;
  if (!uid) {
    if (error && /already/i.test(error.message)) {
      const { data: l } = await supaAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const u = (l?.users || []).find((x) => x.email === email);
      if (!u) throw new Error(`user not found: ${email}`);
      uid = u.id;
    } else throw new Error(`createUser ${email}: ${error?.message}`);
  }
  const { data: prof } = await supaAdmin.from('profiles').select('id').eq('id', uid).maybeSingle();
  if (!prof) await supaAdmin.from('profiles').insert({ id: uid, email }).select('id');
  return { id: uid, email };
}
async function asClient(user) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: user.email, password: PW });
  if (error) throw new Error(`login ${user.email}: ${error.message}`);
  const { data: sess } = await c.auth.getSession();
  if (!sess?.session?.access_token) throw new Error(`no session: ${user.email}`);
  return c;
}
const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

const created = { userIds: [], jobIds: [], oiIds: [], qviIds: [], pids: {}, staff: {}, saIds: [], weIds: [], users: {}, chain: null };

async function seed() {
  const supH = await mkUser(U('supH'));   // active Support, assigned to jobA, acted on jobB (not assigned)
  const supRev = await mkUser(U('supRev')); // Support role REVOKED, but active staff + active assignment on jobA
  const nonSup = await mkUser(U('nonSup')); // Production role, NO support role
  Object.assign(created.pids, { supH: supH.id, supRev: supRev.id, nonSup: nonSup.id });
  created.users = { supH, supRev, nonSup };
  created.userIds.push(supH.id, supRev.id, nonSup.id);

  const roleId = async (key) => {
    const r = await supaAdmin.from('system_roles').select('id').eq('key', key);
    if (!r.data?.length) throw new Error('role not found: ' + key);
    return r.data[0].id;
  };
  const supportRole = await roleId('support'), prodRole = await roleId('production');

  // Staff profiles (all active; supRev's staff is active but its ROLE is revoked — isolates the role check)
  const staff = { supH: rid(), supRev: rid(), nonSup: rid() };
  Object.assign(created.staff, staff);
  await ins('staff_profiles', ['supH', 'supRev', 'nonSup'].map((k) => ({ id: staff[k], profile_id: created.pids[k], display_name: k, status: 'active', created_at: now(), updated_at: now() })));

  // Role assignments: supH support active; supRev support REVOKED; nonSup production only (no support)
  await ins('user_role_assignments', [
    { profile_id: created.pids.supH, role_id: supportRole, granted_at: now(), revoked_at: null },
    { profile_id: created.pids.supRev, role_id: supportRole, granted_at: now(), revoked_at: now() }, // revoked
    { profile_id: created.pids.nonSup, role_id: prodRole, granted_at: now(), revoked_at: null },
  ]);

  // Account + quote chain (one order, four jobs)
  const acctA = rid(), qrA = rid(), quoteA = rid(), qvA = rid(), orderA = rid();
  await ins('customer_accounts', [{ id: acctA, name: `R53 ${T}`, status: 'active', created_at: now(), updated_at: now() }]);
  await ins('quote_requests', [{ id: qrA, account_id: acctA, submitted_by_profile_id: created.pids.supH, category: 'digitizing', status: 'submitted', created_at: now(), updated_at: now() }]);
  await ins('quotes', [{ id: quoteA, quote_request_id: qrA, created_by: created.pids.supH }]);
  await ins('quote_versions', [{ id: qvA, quote_id: quoteA, version_number: 1, status: 'draft', pricing_currency: 'USD', subtotal: 1000, discount: 0, shipping: 0, tax: 0, total: 1000, created_by: created.pids.supH, shipping_mode: 'chargeable', is_revision: false, created_at: now(), updated_at: now() }]);
  await ins('orders', [{ id: orderA, quote_id: quoteA, quote_version_id: qvA, account_id: acctA, status: 'confirmed', total: 1000, created_at: now(), updated_at: now() }]);
  created.chain = { acctA, qrA, quoteA, qvA, orderA };

  const jobKeys = ['jobA', 'jobB', 'jobQuoteOnly', 'jobControl'];
  const jobIds = {}, oiIds = {}, qviIds = {};
  for (const k of jobKeys) { jobIds[k] = rid(); oiIds[k] = rid(); qviIds[k] = rid(); }
  Object.assign(created.jobIds, jobIds); created.oiIds = oiIds; created.qviIds = qviIds;
  await ins('quote_version_items', jobKeys.map((k, i) => ({ id: qviIds[k], quote_version_id: qvA, line_number: i + 1, description: `line ${k}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  await ins('order_items', jobKeys.map((k) => ({ id: oiIds[k], order_id: orderA, quote_version_item_id: qviIds[k], description: `item ${k}`, quantity: 1, unit_price: 100, amount: 100, pricing_mode: 'priced', service_category: 'digitizing', created_at: now() })));
  const statusOf = { jobA: 'manager_approved', jobB: 'published', jobQuoteOnly: 'queued', jobControl: 'queued' };
  await ins('production_jobs', jobKeys.map((k) => ({
    id: jobIds[k], order_item_id: oiIds[k], job_type: 'digitizing', title: `R53-${k}-${T}`,
    status: statusOf[k], priority: 'normal', created_from: 'manual', job_reference: `R53-${k}-${T}`,
    current_submission_id: null, approved_submission_id: null, published_submission_id: null, delivered_submission_id: null,
    created_at: now(), updated_at: now(),
  })));

  // Support assignments: jobA -> supH (active) AND jobA -> supRev (active, but role revoked)
  const sca = await ins('support_case_assignments', [
    { job_id: jobIds.jobA, staff_profile_id: staff.supH, assigned_by: created.pids.supH, assigned_at: now(), unassigned_at: null, status: 'active' },
    { job_id: jobIds.jobA, staff_profile_id: staff.supRev, assigned_by: created.pids.supH, assigned_at: now(), unassigned_at: null, status: 'active' },
  ]);
  created.saIds = sca.map((r) => r.id);

  // Action history for supH:
  //  - jobB: production_job job.published event by supH -> should appear (action branch; supH NOT assigned to jobB)
  //  - jobQuoteOnly: QUOTE-type job.published event by supH -> must NOT appear (entity_type filter)
  const ev1 = await ins('workflow_events', [{
    entity_type: 'production_job', entity_id: jobIds.jobB, event_type: 'job.published',
    action: 'publish', actor_profile_id: created.pids.supH, actor_type: 'profile',
    idempotency_key: `r53-b-${crypto.randomUUID()}`, payload: {}, created_at: now(),
  }]);
  const ev2 = await ins('workflow_events', [{
    entity_type: 'quote', entity_id: jobIds.jobQuoteOnly, event_type: 'job.published',
    action: 'publish', actor_profile_id: created.pids.supH, actor_type: 'profile',
    idempotency_key: `r53-q-${crypto.randomUUID()}`, payload: {}, created_at: now(),
  }]);
  created.weIds = [...ev1.map((r) => r.id), ...ev2.map((r) => r.id)];

  // Fixture facts (prove the branches):
  // supH is NOT assigned to jobB/jobQuoteOnly/jobControl (only jobA).
  const myAssign = await supaAdmin.from('support_case_assignments').select('job_id').eq('staff_profile_id', staff.supH).is('unassigned_at', null).eq('status', 'active');
  const myJobIds = (myAssign.data ?? []).map((r) => r.job_id).sort();
  rec('fixture: supH assigned only to jobA', [jobIds.jobA].sort().join(','), myJobIds.join(','));
  // supH has a production_job publish event on jobB, and a quote event on jobQuoteOnly.
  const evsB = await supaAdmin.from('workflow_events').select('entity_id, entity_type').eq('actor_profile_id', created.pids.supH).in('entity_id', [jobIds.jobB, jobIds.jobQuoteOnly]);
  rec('fixture: supH production_job event on jobB', true, (evsB.data ?? []).some((e) => e.entity_id === jobIds.jobB && e.entity_type === 'production_job'));
  rec('fixture: supH quote-type event on jobQuoteOnly', true, (evsB.data ?? []).some((e) => e.entity_id === jobIds.jobQuoteOnly && e.entity_type === 'quote'));
}

async function cleanup() {
  const del = async (table, col, ids) => {
    const { error } = await supaAdmin.from(table).delete().in(col, ids);
    if (error) throw new Error(`cleanup ${table}: ${error.message}`);
  };
  if (created.weIds.length) await del('workflow_events', 'id', created.weIds);
  if (created.saIds.length) await del('support_case_assignments', 'id', created.saIds);
  if (created.jobIds.length) await del('job_submission_versions', 'job_id', created.jobIds);
  if (created.jobIds.length) await del('job_assignments', 'job_id', created.jobIds);
  if (created.jobIds.length) await del('production_jobs', 'id', created.jobIds);
  if (created.oiIds.length) await del('order_items', 'id', created.oiIds);
  if (created.qviIds.length) await del('quote_version_items', 'id', created.qviIds);
  const ch = created.chain;
  if (ch) {
    await del('orders', 'id', [ch.orderA]);
    await del('quote_versions', 'id', [ch.qvA]);
    await del('quotes', 'id', [ch.quoteA]);
    await del('quote_requests', 'id', [ch.qrA]);
    await del('customer_accounts', 'id', [ch.acctA]);
  }
  await del('staff_profiles', 'id', Object.values(created.staff));
  await del('user_role_assignments', 'profile_id', Object.values(created.pids));
  await del('profiles', 'id', Object.values(created.pids));
  for (const uid of created.userIds) {
    const { error } = await supaAdmin.auth.admin.deleteUser(uid);
    if (error) console.log('      (cleanup warn deleteUser):', error.message);
  }
}

try {
  await seed();
  const cSupH = await asClient(created.users.supH);
  const cSupRev = await asClient(created.users.supRev);
  const cNonSup = await asClient(created.users.nonSup);

  // 1. ACTIVE QUEUE (support_authorized_jobs) = assigned-only: jobA, NOT jobB.
  const q = await helperIds(cSupH);
  rec('active queue: assigned jobA present', true, !q.error && q.ids.includes(created.jobIds.jobA));
  rec('active queue: EXCLUDES historical jobB (acted-on, not assigned)', false, !q.error && q.ids.includes(created.jobIds.jobB));
  rec('active queue: EXCLUDES jobQuoteOnly (entity_type filter)', false, !q.error && q.ids.includes(created.jobIds.jobQuoteOnly));
  rec('active queue: EXCLUDES jobControl (no authorization)', false, !q.error && q.ids.includes(created.jobIds.jobControl));
  rec('active queue sees exactly {jobA}', created.jobIds.jobA, q.error ? null : q.ids.join(','));

  // 2. HISTORY (support_authorized_job_history) = acted-on-not-assigned: jobB, NOT jobA.
  const hist = await helperHistoryIds(cSupH);
  rec('history: acted-on jobB present', true, !hist.error && hist.ids.includes(created.jobIds.jobB));
  rec('history: EXCLUDES assigned jobA (belongs to active queue)', false, !hist.error && hist.ids.includes(created.jobIds.jobA));
  rec('history: EXCLUDES jobQuoteOnly (entity_type filter)', false, !hist.error && hist.ids.includes(created.jobIds.jobQuoteOnly));
  rec('history: EXCLUDES jobControl (no authorization)', false, !hist.error && hist.ids.includes(created.jobIds.jobControl));
  rec('history sees exactly {jobB}', created.jobIds.jobB, hist.error ? null : hist.ids.join(','));

  // 3. Partition: active ∪ history == {jobA, jobB}, no overlap.
  const union = [...(q.ids ?? []), ...(hist.ids ?? [])].sort();
  const inter = (q.ids ?? []).filter((id) => (hist.ids ?? []).includes(id));
  rec('active ∪ history == {jobA, jobB} (partition)', [created.jobIds.jobA, created.jobIds.jobB].sort().join(','), union.join(','));
  rec('active ∩ history == {} (no overlap)', '', inter.join(','));

  // 4. Revoked Support cannot call EITHER function (42501) despite active assignment/profile.
  await expectDenied42501('revoked Support cannot use active queue (42501)', cSupRev, 'support_authorized_jobs');
  await expectDenied42501('revoked Support cannot use history (42501)', cSupRev, 'support_authorized_job_history');

  // 5. Non-Support authenticated user cannot use either (42501).
  await expectDenied42501('non-Support cannot use active queue (42501)', cNonSup, 'support_authorized_jobs');
  await expectDenied42501('non-Support cannot use history (42501)', cNonSup, 'support_authorized_job_history');

  // 6. Anonymous cannot execute either (42501, no grant).
  await expectDenied42501('anonymous cannot execute active queue (42501)', anonClient, 'support_authorized_jobs');
  await expectDenied42501('anonymous cannot execute history (42501)', anonClient, 'support_authorized_job_history');
} catch (e) {
  console.error('SEED/ASSERTION ERROR:', e.message);
  process.exitCode = 1;
} finally {
  try { await cleanup(); } catch (e) { console.error('CLEANUP ERROR:', e.message); process.exitCode = 1; }
  const failed = results.filter((r) => !r.pass);
  console.log(`\nRESULT: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length) { console.log('Failures:', failed.map((f) => f.name).join('; ')); process.exitCode = 1; }
}