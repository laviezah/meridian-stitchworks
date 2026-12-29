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
//  - a ledger version that is not on disk      -> drift, refuse
//  - two migration files with one version     -> duplicate, refuse
//  (No numeric "hole below max" rule: migration filenames mix numeric (1–101)
//   and timestamp-based (20261223140947_...) names, so ordering-based hole
//   detection is unreliable. Pending (on disk, not recorded) is informational.)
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

const readLedger = async () => {
  const r = await db.query('select version, name, checksum from public.migrations_applied order by version');
  return r.rows;
};

if (cmd === '--init') {
  await ensure();
  console.log('OK  public.migrations_applied ready');
  await db.end();
  process.exit(0);
}

const files = migrations();
const versionsOnDisk = new Set(files.map((f) => f.version));
const dupes = files.filter((f, i, a) => a.findIndex((g) => g.version === f.version) !== i);

const problems = [];
if (dupes.length) problems.push(`duplicate version(s) on disk: ${dupes.map((d) => d.version).join(', ')}`);

if (cmd === '--record') {
  const v = parseInt(args[1], 10);
  const f = files.find((x) => x.version === v);
  if (!f) {
    console.error(`FAIL --record ${v}: no such migration file`);
    await db.end();
    process.exit(1);
  }
  await ensure();
  await db.query(
    'insert into public.migrations_applied (version, name, checksum) values ($1,$2,$3) on conflict (version) do nothing',
    [f.version, f.name, f.checksum],
  );
  console.log(`OK  recorded ${f.version} (${f.name})`);
  await db.end();
  process.exit(0);
}

// --dry-run
let ledger = [];
try {
  ledger = await readLedger();
} catch (e) {
  console.log(`NOTE  public.migrations_applied absent (${e.message}); treating ledger as empty`);
}

const applied = new Set(ledger.map((r) => r.version));
const pending = files.filter((f) => !applied.has(f.version)).map((f) => f.version);

// drift: ledger version not on disk
for (const r of ledger) {
  if (!versionsOnDisk.has(r.version)) problems.push(`ledger v${r.version} not on disk (deleted/renamed)`);
}
console.log(`on-disk migrations: ${files.length} (through v${files.at(-1)?.version ?? '?'})`);
console.log(`ledger entries:     ${ledger.length}`);
console.log(`pending (on disk, not recorded): ${pending.length}${pending.length ? ` -> v${pending.slice(0, 5).join(', v')}...` : ''}`);
for (const p of problems) console.error(`PROBLEM ${p}`);

if (problems.length) {
  console.error(`\nFAILED: ${problems.length} ledger problem(s). Refusing to apply until resolved.`);
  await db.end();
  process.exit(1);
}
console.log('\nOK  ledger consistent with on-disk files (no drift/duplicates).');
await db.end();
process.exit(0);