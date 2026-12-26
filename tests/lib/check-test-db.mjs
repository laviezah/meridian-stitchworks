// Test-database diagnostic (TEST project only). Every query is awaited and any
// failure is reported and treated as a failure (nonzero exit) — never silently
// interpreted as empty data. An empty result set is legitimate (0 rows); only a
// query ERROR is a failure. The CLI migration ledger may be absent in this
// database (pre-existing missing ledger) — that is reported, not papered over.
import pg from 'pg';

const url = process.env.SUPABASE_SESSION_POOL_URL;
if (!url) {
  console.error('FAIL: SUPABASE_SESSION_POOL_URL not set');
  process.exit(1);
}

const db = new pg.Client({ connectionString: url });
const failures = [];

// Returns the row array on success, or null on query ERROR (recorded as a failure).
async function q(label, sql) {
  try {
    const r = await db.query(sql);
    console.log(`OK   ${label} (${r.rows.length} rows)`);
    return r.rows;
  } catch (e) {
    failures.push(label);
    console.error(`FAIL ${label}: ${e.message}`);
    return null;
  }
}

await db.connect();

const ledger = await q('migration ledger (supabase_migrations.schema_migrations)',
  'select version, name, inserted_at from supabase_migrations.schema_migrations order by version');
if (ledger === null) {
  console.error('NOTE: ledger table absent — the CLI migration ledger is missing in this database (pre-existing). Actual definitions below are authoritative.');
}

const tables = await q('public tables',
  `select tablename from pg_tables where schemaname = 'public' order by tablename`);
if (tables) {
  for (const t of tables) console.log('  table: ' + t.tablename);
}

const rls = await q('tables with RLS enabled',
  `select tablename from pg_tables where schemaname = 'public' and rowsecurity order by tablename`);
if (rls) {
  console.log('  RLS enabled on: ' + (rls.length ? rls.map((t) => t.tablename).join(', ') : '(none)'));
}

const keyTables = ['production_jobs','job_assignments','job_submission_versions','workflow_events','staff_profiles','user_role_assignments','system_roles','manager_client_assignments'];
for (const tn of keyTables) {
  const rows = await q(`count ${tn}`, `select count(*)::int as c from public."${tn}"`);
  if (rows) console.log(`  ${tn}: ${rows[0].c} rows`);
}

const pol = await q('production_jobs policies',
  `select policyname, cmd, roles::text as roles from pg_policies where schemaname = 'public' and tablename = 'production_jobs' order by policyname`);
if (pol) {
  for (const p of pol) console.log(`  policy ${p.policyname} (${p.cmd}) roles=${p.roles}`);
}

const fns = await q('workflow RPC definitions (prosecdef/config/acl)',
  `select proname, prosecdef, proconfig, proacl from pg_proc
   where proname in ('support_publish_job','support_deliver_job','manager_approve_job','support_can_view_job')
   order by proname`);
if (fns) {
  for (const f of fns) console.log(`  ${f.proname}: definer=${f.prosecdef} config=${JSON.stringify(f.proconfig)} acl=${f.proacl}`);
}

const helpers = await q('role/assignment helpers',
  `select proname from pg_proc where proname in ('is_admin','has_role','is_manager_for_account','is_assigned_manager_for_account','support_assigned_to_job','managed_account_ids','job_order_account_id') order by proname`);
if (helpers) {
  for (const h of helpers) console.log('  helper: ' + h.proname);
}

await db.end();

if (failures.length) {
  console.error(`\nRESULT: ${failures.length} query failure(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nRESULT: all queries succeeded.');
