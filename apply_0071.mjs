// Apply 0071 to the TEST project (jzmfoirxibdlziiqsibt) and verify.
// Refuses to run against any other project. Does NOT touch the ledger.
import fs from 'node:fs';
import pg from 'pg';

const MIGRATION = new URL('./supabase/migrations/0071_support_case_assignments.sql', import.meta.url);
const sql = fs.readFileSync(MIGRATION, 'utf8');
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });

try {
  await db.connect();
  const host = new URL(process.env.SUPABASE_URL).host;
  if (!host.includes('jzmfoirxibdlziiqsibt')) {
    console.error('REFUSING: not the test project:', host);
    process.exit(2);
  }
  const d = (await db.query('select current_database() d')).rows[0].d;
  console.log('Target host:', host, '| database:', d);

  await db.query(sql);
  console.log('0071 applied.');

  // Verify the table exists and the function is updated
  const v = await db.query(`
    select proname, prosecdef, proconfig,
           (prosrc like '%support_case_assignments%') as uses_new_table,
           (prosrc like '%is_admin%' or prosrc like '%has_role%') as has_old_approach
      from pg_proc
     where proname in ('support_assigned_to_job','is_assigned_manager_for_account')
     order by proname
  `);
  console.log('Function verification:');
  for (const r of v.rows) {
    console.log(`  ${r.proname}: secdef=${r.prosecdef} uses_new_table=${r.uses_new_table} has_old_approach=${r.has_old_approach}`);
  }

  // Verify the table
  const t = await db.query(`select count(*)::int as n from information_schema.tables where table_schema='public' and table_name='support_case_assignments'`);
  console.log('support_case_assignments table exists:', t.rows[0].n === 1);
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
