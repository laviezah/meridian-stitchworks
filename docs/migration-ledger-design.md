# Migration ledger — design (G0.3), not yet applied

## Problem

- The test database has **no migration ledger**: 0053–0101 were applied directly
  with a `pg` client (because `supabase db query -f` rejects multi-statement
  files), so "applied" is not recorded anywhere.
- Production ends at 0064; the test/GitHub tree is ahead (through 0101, incl. 0090,
  0100, 0101). That drift is exactly what a ledger prevents.
- Risk today: silent drift, ordering/gap mistakes, duplicate application, and an
  inability to prove what a given environment has run.

## Design (recommended)

Add a project ledger table and a guard, applied **additively** before the next
migration (0102+), and reconcile each environment separately.

```sql
create table if not exists public.migrations_applied (
  version    integer primary key,
  name       text not null,
  checksum   text,
  applied_at timestamptz not null default now(),
  applied_by text not null default current_user
);
```

Guard (`scripts/apply_mig.mjs` extension, or a new `scripts/ledger-check.mjs`):

1. Enumerate `supabase/migrations/*.sql` sorted by version.
2. Read the ledger for the target database.
3. **Refuse** (non-zero) if:
   - a version in the ledger is not present on disk (drift/delete),
   - a migration on disk is not in the ledger and there is a gap (a missing
     version between applied ones) — i.e. do not "fill in" silently,
   - two files share a version, or a version regresses (applied higher than a
     new lower one on a shared environment).
4. On a clean apply: insert the row (version, name, checksum) in the same
   transaction as the migration.
5. `--dry-run` prints the pending set without writing.

## Constraints / decisions needed

- The ledger table name and whether to also populate Supabase's own
  `supabase_migrations.schema_migrations` (CLI-tracked) are owner decisions.
- Do **not** backfill the production ledger or claim production runs 0100/0101
  without an owner decision and a verified connection — that would assert an
  unverified state.
- Apply to the test DB only after the design is confirmed; keep it additive
  (no schema behavior change).

## Status

**Mechanism implemented (test DB).** `scripts/ledger-check.mjs` (`--init` / `--dry-run` / `--record <v>`) and `public.migrations_applied (version bigint pk, name, checksum, applied_at, applied_by)` now exist in the test DB. `--dry-run` is clean: 99 on-disk migrations (through `20261223140947_...`), 0 ledger entries, 99 pending, no drift/duplicates. The ledger is **deliberately left empty** — backfilling would assert applied history that is not per-version verified (the existing object-existence reconciliation covers ~0001–0066; 0067–0101 need their own checks). `--record` is the operator step after each real apply (smoke-tested, then removed so the ledger stays honest).

**Findings:** migration filenames mix numeric (`1_`–`101_`, with gaps) and timestamp-based (`20261223140947_...`) names, so ordering-based "hole below max" detection is unreliable — the guard therefore refuses only drift (ledger entry not on disk) and duplicates, and treats pending as informational. A numeric `integer` version column would overflow the 14-digit timestamp names, so it is `bigint`.

**Still owner decisions:** backfilling the ledger (which versions to assert applied, per the reconciliation evidence), and the separate production reconciliation (do not backfill/claim production history without a verified connection).