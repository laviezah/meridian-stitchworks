// Apply a forward-only migration to the TEST project (jzmfoirxibdlziiqsibt) only.
// Refuses to run against any non-test project. Does NOT touch the migration ledger.
// Usage: node apply_mig.mjs <migration-filename>
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const file = process.argv[2];
if (!file) { console.error('usage: node apply_mig.mjs <migration.sql>'); process.exit(2); }
const MIGRATION = new URL(`./supabase/migrations/${file}`, import.meta.url);
const sql = fs.readFileSync(MIGRATION, 'utf8');
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
try {
  await db.connect();
  const host = new URL(process.env.SUPABASE_URL).host;
  if (!host.includes('jzmfoirxibdlziiqsibt')) {
    console.error('REFUSING: not the test project:', host);
    process.exit(2);
  }
  console.log('Target:', host, 'db:', (await db.query('select current_database() d')).rows[0].d);
  await db.query(sql);
  console.log(`${file} applied.`);
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
