// Apply a forward-only migration to the TEST project (jzmfoirxibdlziiqsibt) only.
// REFUSES to run against any non-test target. Validates the CONNECTION TARGET
// (not just the API URL): the Supabase API host, the session-pooler username
// (which embeds the project ref as postgres.<ref> and routes the connection),
// and the live connected database. Does NOT touch the migration ledger.
// Usage: node apply_mig.mjs <migration-filename>
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const TEST_PROJECT_REF = 'jzmfoirxibdlziiqsibt';
const EXPECTED_DB = (process.env.APPLY_MIG_EXPECT_DB || 'postgres').trim();
const POOLER_HOST_RE = /pooler\.supabase\.com|supabase\.co/i;

const fail = (msg) => { console.error('REFUSING:', msg); process.exit(2); };

const file = process.argv[2];
if (!file) fail('usage: node apply_mig.mjs <migration-filename>');
if (!file.endsWith('.sql')) fail(`migration must be a .sql file (got: ${file})`);
const MIGRATION = new URL(`./supabase/migrations/${file}`, import.meta.url);
if (!fs.existsSync(MIGRATION)) fail(`migration not found: ${file}`);
const sql = fs.readFileSync(MIGRATION, 'utf8');

const supaUrl = process.env.SUPABASE_URL;
const poolUrl = process.env.SUPABASE_SESSION_POOL_URL;
if (!supaUrl) fail('SUPABASE_URL not set');
if (!poolUrl) fail('SUPABASE_SESSION_POOL_URL not set');

// 1) Project identity from the API URL.
let supaHost;
try { supaHost = new URL(supaUrl).host; } catch { fail('SUPABASE_URL is not a valid URL'); }
if (!supaHost.includes(TEST_PROJECT_REF)) {
  fail(`SUPABASE_URL host '${supaHost}' is not the test project ${TEST_PROJECT_REF}`);
}

// 2) Connection-target validation from the ACTUAL pooler connection string.
//    The pooler username embeds the project ref (postgres.<ref>) and is how the
//    pooler routes the connection to a project — this is the real connection target.
let poolUrlObj;
try { poolUrlObj = new URL(poolUrl); } catch { fail('SUPABASE_SESSION_POOL_URL is not a valid URL'); }
if (!POOLER_HOST_RE.test(poolUrlObj.host)) {
  fail(`SUPABASE_SESSION_POOL_URL host '${poolUrlObj.host}' is not a Supabase pooler/direct host`);
}
const poolUser = decodeURIComponent(poolUrlObj.username); // e.g. postgres.jzmfoirxibdlziiqsibt
if (!poolUser.includes(TEST_PROJECT_REF)) {
  fail(`connection target user '${poolUser}' does not reference the test project ${TEST_PROJECT_REF}`);
}
if (poolUrlObj.database && poolUrlObj.database !== EXPECTED_DB) {
  fail(`connection target database '${poolUrlObj.database}' != expected test database '${EXPECTED_DB}'`);
}

// 3) Connect and verify the LIVE session target (database must be the expected test DB).
const db = new pg.Client({ connectionString: poolUrl, connectionTimeoutMillis: 10000 });
try {
  await db.connect();
  const { rows } = await db.query('select current_database() as db');
  if (rows[0]?.db !== EXPECTED_DB) {
    fail(`live connected database '${rows[0]?.db}' != expected test database '${EXPECTED_DB}'`);
  }
  console.log(`Target: test project ${TEST_PROJECT_REF} | pooler ${poolUrlObj.host} | user ${poolUser} | db ${rows[0].db}`);
  await db.query(sql);
  console.log(`${file} applied.`);
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}