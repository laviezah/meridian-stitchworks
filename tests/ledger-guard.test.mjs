// G0.3 guard tests: fail-closed behavior, content drift, duplicates, missing table,
// and --record verification. Runs against the test DB only (tests/lib/env.mjs refuses production).
// Leaves the ledger in its pre-test state (usually empty) and removes any fixtures.
import './lib/env.mjs';
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'scripts/ledger-check.mjs');
const DUPLICATE = resolve(ROOT, 'supabase/migrations/0102_duplicate_test.sql');
const DUPLICATE_NAME = '0102_duplicate_test.sql';
const VERSION = 102;
const MIGRATION = '0102_secure_migrations_ledger.sql';

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) {
    pass++;
    console.log('PASS', name);
  } else {
    fail++;
    console.log('FAIL', name, detail);
  }
};

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8' });

// The Supabase session pooler terminates TLS with a chain this Node build may not
// trust; apply_mig.mjs and the other DB tests use the same setting. This is a
// test-DB-only connection whose target is validated by tests/lib/env.mjs.
const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;

let original = [];
let tableMoved = false;
let duplicateCreated = false;

const resetLedger = async () => {
  await q('delete from public.migrations_applied');
  for (const row of original) {
    await q('insert into public.migrations_applied (version, name, checksum) values ($1, $2, $3)', [
      row.version,
      row.name,
      row.checksum,
    ]);
  }
};

const restore = async () => {
  if (tableMoved) {
    await q('alter table public.migrations_applied_g03_test_tmp rename to migrations_applied');
    tableMoved = false;
  }
  if (duplicateCreated) {
    rmSync(DUPLICATE, { force: true });
    duplicateCreated = false;
  }
  await resetLedger();
};

let remaining = null;

try {
  const exists = (await q("select to_regclass('public.migrations_applied') is not null as e"))[0].e;
  if (!exists) {
    const init = run(['--init']);
    ok('--init creates the ledger table when missing', init.status === 0, init.stderr || init.stdout);
  }

  original = await q('select version, name, checksum from public.migrations_applied order by version');

  // 1. clean dry-run
  let r = run(['--dry-run']);
  ok('clean dry-run exits 0', r.status === 0, r.stderr || r.stdout);
  ok('clean dry-run reports consistency', /OK  ledger matches on-disk files/.test(r.stdout + r.stderr), r.stdout);

  // 2. checksum drift
  await q(
    'insert into public.migrations_applied (version, name, checksum) values ($1, $2, $3) on conflict (version) do update set name = excluded.name, checksum = excluded.checksum',
    [VERSION, MIGRATION, 'deadbeef'],
  );
  r = run(['--dry-run']);
  ok('wrong checksum exits 1', r.status === 1, r.stderr || r.stdout);
  ok('wrong checksum is reported', /checksum mismatch/.test(r.stdout + r.stderr), r.stdout);
  await resetLedger();

  // 3. ledger version not on disk
  await q(
    'insert into public.migrations_applied (version, name, checksum) values ($1, $2, $3)',
    [999999, '999999_missing.sql', 'abc'],
  );
  r = run(['--dry-run']);
  ok('ledger-only version exits 1', r.status === 1, r.stderr || r.stdout);
  ok('ledger-only version is reported', /not on disk/.test(r.stdout + r.stderr), r.stdout);
  await resetLedger();

  // 4. duplicate on-disk version
  writeFileSync(DUPLICATE, '-- duplicate fixture for G0.3 guard test\n');
  duplicateCreated = true;
  r = run(['--dry-run']);
  ok('duplicate on-disk version exits 1', r.status === 1, r.stderr || r.stdout);
  ok('duplicate on-disk version is reported', /duplicate version/.test(r.stdout + r.stderr), r.stdout);
  rmSync(DUPLICATE, { force: true });
  duplicateCreated = false;

  // 5. missing ledger table fails closed
  await q('alter table public.migrations_applied rename to migrations_applied_g03_test_tmp');
  tableMoved = true;
  r = run(['--dry-run']);
  ok('missing ledger table exits 1', r.status === 1, r.stderr || r.stdout);
  ok('missing ledger table is reported', /is missing/.test(r.stdout + r.stderr), r.stdout);
  await q('alter table public.migrations_applied_g03_test_tmp rename to migrations_applied');
  tableMoved = false;

  // 6. --record happy path, idempotent replay, mismatch refusal
  r = run(['--record', String(VERSION)]);
  ok('--record writes the row', r.status === 0 && /OK  recorded 102/.test(r.stdout + r.stderr), r.stdout + r.stderr);
  r = run(['--record', String(VERSION)]);
  ok('--record replay is a verified no-op', r.status === 0 && /already recorded and matches disk/.test(r.stdout + r.stderr), r.stdout + r.stderr);
  await q('update public.migrations_applied set checksum = $1 where version = $2', ['bad', VERSION]);
  r = run(['--record', String(VERSION)]);
  ok('--record refuses a mismatched existing row', r.status === 1 && /differs from disk/.test(r.stdout + r.stderr), r.stdout + r.stderr);

  await resetLedger();
} catch (err) {
  fail++;
  console.log('FAIL  unexpected error:', err?.message ?? err);
} finally {
  await restore();
  remaining = (await q('select count(*)::int as n from public.migrations_applied'))[0].n;
  await db.end();
}

console.log(`\n== ${pass} passed, ${fail} failed ==`);
if (fail) process.exit(1);
console.log(`ledger rows after test: ${remaining} (expected ${original.length})`);