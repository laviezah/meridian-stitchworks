# Migration ledger — design and status (G0.3)

## Purpose

The custom ledger records migration versions, filenames and SHA-256 checksums. It is separate from Supabase CLI migration history; neither history should be assumed complete without reconciling the actual database.

## Guard

`scripts/ledger-check.mjs` provides `--init`, `--dry-run` and `--record <version>`:

- `--init` creates `public.migrations_applied` if absent.
- `--dry-run` fails closed if the table cannot be read. It rejects duplicate on-disk versions, ledger versions missing from disk, filename mismatches and checksum mismatches. Unrecorded on-disk files are reported as pending; they are not assumed applied.
- `--record` accepts a version only when exactly one matching file exists, verifies an existing row before writing, and treats a matching replay as a no-op.
- The version column is `bigint` because the migration tree includes both ordinary numeric versions and 14-digit timestamp versions.

The guard imports `tests/lib/env.mjs`, which refuses the production project and requires the REST and PostgreSQL URLs to resolve to the same isolated test project. It never falls back to the production `.env.local` configuration.

## Ledger table and migration filename

`public.migrations_applied` has `version bigint` as its primary key, plus name, checksum, applied timestamp and actor. The table exists in the isolated test database and is intentionally empty pending per-version verification; no blanket historical backfill is authorized.

The ledger-security SQL is named `0103_secure_migrations_ledger.sql`. Windows originally named it `0102`, but Ubuntu already owns `0102_restore_quote_converted_workflow_event.sql`. Keeping both at 0102 would duplicate a migration version, so the ledger-security migration was renumbered to 0103 during convergence.

Read-only inspection of the test database confirms the ledger table exists, RLS is enabled, `anon` and `authenticated` cannot SELECT, `anon` cannot INSERT, and the ledger has zero rows. `supabase_migrations.schema_migrations` has no 0102/0103 entry. Windows-side notes say the lockdown SQL was previously applied under the old 0102 filename; the observed database security state agrees. No migration was rerun during convergence. Reconcile the database history before applying the canonical 0103 file to any environment.

## Verification

`tests/ledger-guard.test.mjs` runs with `npm run test:ledger`. It covers clean dry-run, checksum mismatch, ledger-only version, duplicate on-disk version, missing table, record/replay/mismatch, and restoring the ledger's pre-test contents.

## Boundaries

- Never backfill the ledger from assumptions. Record only versions whose application is independently verified.
- Do not apply migrations or deploy solely because a file exists in the repository.
- Production has not been accessed during this work. Production migration reconciliation remains a separate owner-authorized task.
