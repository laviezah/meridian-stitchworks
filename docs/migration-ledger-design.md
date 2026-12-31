# Migration ledger — design and status (G0.3)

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
  version    bigint primary key,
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

**Mechanism implemented (test DB), hardened, and table secured.**

- `scripts/ledger-check.mjs` (`--init` / `--dry-run` / `--record <v>`) and `public.migrations_applied (version bigint pk, name, checksum, applied_at, applied_by)` exist in the test DB.
- Hardening (G0.3 follow-up): `--dry-run` fails closed on a missing table or any ledger read error; every ledger row's `name` and SHA-256 `checksum` is compared with the on-disk file (content drift is a problem); `--record` rejects duplicate on-disk versions, verifies an existing row before writing, and refuses a mismatch (a matching replay exits 0). pg's bigint-as-text version is normalised before matching.
- Table secured (`0102_secure_migrations_ledger.sql`, applied to the test DB): RLS enabled, no policies, and all privileges revoked from `anon`/`authenticated`/`public`; `postgres`/`service_role` retain maintenance access (both BYPASSRLS). `anon` SELECT/INSERT returns 42501; service_role still reads 0 rows.
- Verification: 15/15 checks (clean dry-run, checksum mismatch, record/re-record/mismatch, duplicate on-disk, missing table, ledger left empty).
- The ledger is **deliberately left empty** — backfilling would assert applied history that is not per-version verified (the existing object-existence reconciliation covers ~0001–0066; 0067–0101 need their own checks). 0102 is applied but unrecorded pending that decision. `--dry-run` reports 100 on-disk migrations (through `20261223140947_...`), 0 ledger entries, 100 pending, no drift/duplicates.
- `npm run check` 0 errors/0 warnings (83 hints); `test:security:no-rls-tables` 28/28 on a clean rerun (one initial run hit a stale signup fixture, then passed).

**Findings:** migration filenames mix numeric (`1_`–`101_`, with gaps) and timestamp-based (`20261223140947_...`) names, so ordering-based "hole below max" detection is unreliable — the guard therefore refuses drift (ledger entry not on disk), content changes (name/checksum mismatch), and duplicates, and treats pending as informational. A numeric `integer` version column would overflow the 14-digit timestamp names, so it is `bigint`.

**Still owner decisions:** backfilling the ledger (which versions to assert applied, per the reconciliation evidence), and the separate production reconciliation (do not backfill/claim production history without a verified connection).