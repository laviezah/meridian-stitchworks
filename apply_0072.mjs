// Apply 0072 to the TEST project and verify the fix.
import fs from 'node:fs';
import pg from 'pg';

const MIGRATION = new URL('./supabase/migrations/0072_fix_support_assignment_lookup.sql', import.meta.url);
const sql = fs.readFileSync(MIGRATION, 'utf8');
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });

try {
  await db.connect();
  const host = new URL(process.env.SUPABASE_URL).host;
  if (!host.includes('jzmfoirxibdlziiqsibt')) {
    console.error('REFUSING: not the test project:', host);
    process.exit(2);
  }
  await db.query(sql);
  console.log('0072 applied.');

  // Verify the function now joins through staff_profiles
  const v = await db.query(`
    select prosrc from pg_proc where proname='support_assigned_to_job'
  `);
  const hasJoin = v.rows[0].prosrc.includes('staff_profiles') && v.rows[0].prosrc.includes('sp.profile_id = auth.uid()');
  console.log('support_assigned_to_job joins through staff_profiles:', hasJoin);
  if (!hasJoin) process.exitCode = 1;
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
