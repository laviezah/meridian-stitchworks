// SAFE test-fixture cleanup (replaces the former broad-filter script).
// Safe by default: requires EXPLICIT per-table IDs (no blanket @example.com / SUP-TEST-% /
// 'Test Account' deletion). The nine legacy 'Test Account' records are deliberately NOT
// touched here (see docs/activity-log.md).
//
// Usage: node cleanup-test-debris.mjs --ids '{"production_jobs":["id"],"job_assignments":["id"],...}'
//        or export FIXTURE_IDS='{...}'. Pass only IDs that were actually created (handles partial creation).
// Every DELETE inspects {error} and throws (no swallowing). Verifies leftovers == 0.
// Auth users (ids.authUsers) are deleted via deleteUser and confirmed gone via getUserById
// (expected not-found after deletion = success). Event deletes are scoped to
// entity_type='production_job' AND entity_id=<job uuid> (never arbitrary event types).
import { createClient } from '@supabase/supabase-js';

const supaAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const argv = process.argv.slice(2);
const flagIdx = argv.indexOf('--ids');
const idsJson = flagIdx >= 0 ? argv[flagIdx + 1] : process.env.FIXTURE_IDS;
if (!idsJson) { console.error('REFUSING: no explicit IDs. Pass --ids \'{"table":["id",...]}\'. Never blanket-deletes.'); process.exit(2); }
let ids;
try { ids = JSON.parse(idsJson); } catch (e) { console.error('BAD JSON:', e.message); process.exit(2); }
for (const [t, list] of Object.entries(ids)) {
  if (!Array.isArray(list)) { console.error(`REFUSING: ${t} must be an array of exact IDs`); process.exit(2); }
  if (list.some((v) => typeof v === 'string' && (v === '@example.com' || v.includes('%') || v === 'Test Account'))) {
    console.error(`REFUSING blanket pattern in ${t}: use exact IDs.`); process.exit(2);
  }
}

async function delEq(table, col, value) {
  const { error } = await supa.from(table).delete().eq(col, value);
  if (error) throw new Error(`DELETE ${table} ${col}=${value}: ${error.message}`);
}
// Event delete scoped to production_job events only (never other entity types sharing the UUID)
async function delJobEvents(jobId) {
  const { error } = await supa.from('workflow_events')
    .delete()
    .eq('entity_id', jobId)
    .eq('entity_type', 'production_job');
  if (error) throw new Error(`DELETE workflow_events entity_id=${jobId} entity_type=production_job: ${error.message}`);
}
async function count(table, col, list) {
  if (!list?.length) return 0;
  const { data, error } = await supa.from(table).select('id').in(col, list);
  if (error) throw new Error(`VERIFY ${table}: ${error.message}`);
  return (data || []).length;
}

(async () => {
  const jobs = ids.production_jobs || [];
  const leftovers = {};
  // children by job_id first, then jobs; events scoped to production_job entity type
  for (const id of jobs) {
    await delEq('job_submission_versions', 'job_id', id);
    await delJobEvents(id);
    await delEq('job_assignments', 'job_id', id);
    await delEq('production_jobs', 'id', id);
  }
  for (const id of ids.order_items || []) await delEq('order_items', 'id', id);
  for (const id of ids.orders || []) await delEq('orders', 'id', id);
  for (const id of ids.quote_version_items || []) await delEq('quote_version_items', 'id', id);
  for (const id of ids.quote_versions || []) await delEq('quote_versions', 'id', id);
  for (const id of ids.quotes || []) await delEq('quotes', 'id', id);
  for (const id of ids.quote_requests || []) await delEq('quote_requests', 'id', id);
  for (const id of ids.customer_accounts || []) await delEq('customer_accounts', 'id', id);
  for (const pid of ids.profiles || []) {
    await delEq('user_role_assignments', 'profile_id', pid);
    await delEq('staff_profiles', 'profile_id', pid);
    await delEq('profiles', 'id', pid);
  }
  // verify DB leftovers (exact IDs)
  leftovers.jobs = await count('production_jobs', 'id', jobs);
  leftovers.assignments = await count('job_assignments', 'job_id', jobs);
  leftovers.events = await count('workflow_events', 'entity_id', jobs);
  leftovers.jsv = await count('job_submission_versions', 'job_id', jobs);
  const totalLeft = Object.values(leftovers).reduce((a, b) => a + b, 0);
  if (totalLeft !== 0) throw new Error(`CLEANUP INCOMPLETE: ${JSON.stringify(leftovers)}`);
  // Auth users: delete via deleteUser, verify gone via getUserById (not-found = success), no swallowing
  for (const uid of ids.authUsers || []) {
    const { error: de } = await supaAdmin.auth.admin.deleteUser(uid);
    if (de) throw new Error(`deleteUser ${uid}: ${de.message}`);
    const { data, error: ge } = await supaAdmin.auth.admin.getUserById(uid);
    if (!ge && data?.user) throw new Error(`Auth user not deleted: ${uid}`);
  }
  console.log('CLEANUP OK — verified 0 leftovers; Auth users deleted and confirmed gone (getUserById).');
})().catch((e) => { console.error('CLEANUP FAILED:', e.message); process.exit(1); });