// Migration ledger guard (G0.3). Test database only.
//
// Fail-closed: loads the isolated test env (tests/lib/env.mjs), which refuses the
// production project reference and never falls back to .env.local. Never prints secrets.
//
// Usage:
//   node scripts/ledger-check.mjs --init              create public.migrations_applied (idempotent)
//   node scripts/ledger-check.mjs --dry-run           report applied/pending/drift; exit nonzero on problems
//   node scripts/ledger-check.mjs --record <version>   record an applied migration (version, name, checksum)
//
// Rules (see docs/migration-ledger-design.md):
//  - a ledger version that is not on disk            -> drift, refuse
//  - a ledger name/checksum that differs on disk     -> content drift, refuse
//  - two migration files with one version            -> duplicate, refuse
//  - any ledger read failure (including a missing table) -> refuse, never treat as empty
// (No numeric "hole below max" rule: migration filenames mix numeric (1–101)
//  and timestamp-based (20261223140947_...) names, so ordering-based hole
//  detection is unreliable. Pending (on disk, not recorded) is informational.)
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import '../tests/lib/env.mjs'; // fail-closed test env (refuses production)

const MIG_DIR = resolve('supabase/migrations');

function migrations() {
  return readdirSync(MIG_DIR)
    .filter((f) => /^(\d+)_.*\.sql$/.test(f))
    .map((f) => {
      const version = parseInt(f.slice(0, f.indexOf('_')), 10);
      const path = resolve(MIG_DIR, f);
      return { version, name: f, checksum: crypto.createHash('sha256').update(readFileSync(path)).digest('hex') };
    })
    .sort((a, b) => a.version - b.version);
}

const files = migrations();
const byVersion = new Map(files.map((f) => [f.version, f]));
const duplicateVersions = [
  ...new Set(files.filter((f, i, a) => a.findIndex((g) => g.version === f.version) !== i).map((f) => f.version)),
];

const args = process.argv.slice(2);
const cmd = args[0] || '--dry-run';

const db = new pg.Client({ connectionString: process.env.SUPABASE_SESSION_POOL_URL });
await db.connect();

const ensure = async () => {
  await db.query(`
    create table if not exists public.migrations_applied (
      version    bigint primary key,
      name       text not null,
      checksum   text,
      applied_at timestamptz not null default now(),
      applied_by text not null default current_user
    )`);
  // migration filenames are timestamp-based (e.g. 20261223140947_x.sql); ensure the
  // version column is bigint even if an earlier integer version was created.
  await db.query('alter table public.migrations_applied alter column version type bigint');
};

const tableExists = async () =>
  (await db.query("select to_regclass('public.migrations_applied') is not null as exists")).rows[0].exists;

const readLedger = async () => {
  const r = await db.query('select version, name, checksum from public.migrations_applied order by version');
  // pg returns bigint as text; normalise before matching against on-disk numbers.
  return r.rows.map((row) => ({ ...row, version: Number(row.version) }));
};

const problems = [];
if (duplicateVersions.length) problems.push(`duplicate version(s) on disk: ${duplicateVersions.join(', ')}`);

if (cmd === '--init') {
  await ensure();
  console.log('OK  public.migrations_applied ready');
  await db.end();
  process.exit(0);
}

if (cmd === '--record') {
  const v = Number.parseInt(args[1], 10);
  if (!Number.isInteger(v)) {
    console.error('FAIL --record: expected a numeric migration version');
    await db.end();
    process.exit(1);
  }
  const f = byVersion.get(v);
  if (!f) {
    console.error(`FAIL --record ${v}: no such migration file`);
    await db.end();
    process.exit(1);
  }
  if (duplicateVersions.length) {
    console.error(`FAIL --record ${v}: duplicate version(s) on disk: ${duplicateVersions.join(', ')}`);
    await db.end();
    process.exit(1);
  }

  await ensure();
  await db.query('begin');
  try {
    const existing = await db.query(
      'select version, name, checksum from public.migrations_applied where version = $1 for update',
      [v],
    );
    if (existing.rowCount > 0) {
      const row = existing.rows[0];
      if (row.name !== f.name || row.checksum !== f.checksum) {
        await db.query('rollback');
        console.error(
          `FAIL --record ${v}: ledger row differs from disk (ledger ${row.name} ${row.checksum}; disk ${f.name} ${f.checksum})`,
        );
        process.exit(1);
      }
      await db.query('rollback');
      console.log(`OK  ${v} already recorded and matches disk (${f.name})`);
      await db.end();
      process.exit(0);
    }
    await db.query(
      'insert into public.migrations_applied (version, name, checksum) values ($1, $2, $3)',
      [f.version, f.name, f.checksum],
    );
    await db.query('commit');
    console.log(`OK  recorded ${v} (${f.name})`);
    await db.end();
    process.exit(0);
  } catch (err) {
    await db.query('rollback').catch(() => {});
    console.error(`FAIL --record ${v}: ${err.message}`);
    await db.end();
    process.exit(1);
  }
}

// --dry-run
if (!(await tableExists())) {
  console.error('FAIL  public.migrations_applied is missing; run --init first.');
  await db.end();
  process.exit(1);
}

let ledger;
try {
  ledger = await readLedger();
} catch (err) {
  console.error(`FAIL  could not read public.migrations_applied: ${err.message}`);
  await db.end();
  process.exit(1);
}

for (const row of ledger) {
  const f = byVersion.get(row.version);
  if (!f) problems.push(`ledger v${row.version} not on disk (deleted/renamed)`);
  else {
    if (row.name !== f.name) problems.push(`ledger v${row.version} name mismatch: ledger=${row.name} disk=${f.name}`);
    if (row.checksum !== f.checksum) {
      problems.push(`ledger v${row.version} checksum mismatch: ledger=${row.checksum} disk=${f.checksum}`);
    }
  }
}

console.log(`on-disk migrations: ${files.length} (through v${files.at(-1)?.version ?? '?'})`);
console.log(`ledger entries:     ${ledger.length}`);
const pending = files.filter((f) => !ledger.some((r) => r.version === f.version)).map((f) => f.version);
console.log(`pending (on disk, not recorded): ${pending.length}${pending.length ? ` -> v${pending.slice(0, 5).join(', v')}...` : ''}`);
for (const p of problems) console.error(`PROBLEM ${p}`);

if (problems.length) {
  console.error(`\nFAILED: ${problems.length} ledger problem(s). Refusing to apply until resolved.`);
  await db.end();
  process.exit(1);
}
console.log('\nOK  ledger matches on-disk files (versions, names, checksums; no drift/duplicates).');
await db.end();
process.exit(0);