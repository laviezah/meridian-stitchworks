# Project State — Meridian Stitchworks

Snapshot: 2026-12-31 (Round 75 + convergence). No push/deploy/production access; test/dev only.

## Current focus

- Round 75 closed the outstanding G0.1 matrix failures by fixing fixtures/test-DB state, not the authorization gate: `test:rls` 32/0 (missing `account_id` fixture), `test:workflow` 37/0 (verified-customer fixture via the existing admin RPC + forward-only `0102` restoring the dropped `quote.converted_to_order` workflow_event, applied to the test DB), `test:auth:audit` 21/0 and `test:quote:immutability` 24/0 (same unverified-account fixture gap). Gate intact throughout.

## Verified baselines

- Full matrix (standalone; chained E2E pollutes the shared test DB): rls 32/0, workflow 37/0, quote:accept 41/0, production:journey 120/0, e2e:api 72/0 (standalone), e2e:repeat 30/0, direct-repeat 14/0, phase21:verification 20/0, auth:audit 21/0, quote:immutability 24/0, security:no-rls-tables 28/0, security:identity-group-members 15/0, manager 14/0+22/0, phase1:integrity82 11/11, phase1:authz 28/28, signup:hold 27/0, e2e:signup 51/0, order-replacement 12/12, replacement-api-e2e 13/0, replacement-order-e2e 19/0. `npm run check` 0 errors/0 warnings; test build Complete.

## Blockers (not claimed)

- Fresh 0090–0101 migration rehearsal through a genuinely fresh isolated database: no Docker/local Supabase and no disposable project authorization. Production drift 0065–0101 not applied. Railway deploy gated on migration reconciliation + a verified backup/PITR (neither done).

## Next

- Owner review of the Round 75 fixture closures; apply 0102 via the normal chain on any fresh DB; then the isolated-DB rehearsal, grandfathering decision, and Railway deploy (last, gated).

## Owner/Admin test bootstrap — Round 75

- The existing Owner/Admin test identities were provisioned on the isolated `meridian-test` project during prior Windows-side Round 75 work. Ubuntu convergence did not create, remove or re-verify those accounts.
- Profile and staff display names were synchronized through the existing profile/staff-profile architecture. Role assignment uses `system_roles` and `user_role_assignments`; the existing grant trigger creates staff profiles; customer accounts use `create_customer_account_at_signup`.
- `scripts/seed-owners.mjs` is a reusable test-only utility pinned to the test project. It is idempotent, reads verification status only, and never sets passwords, writes verification state or prints account identifiers.
- The utility was syntax-checked and its help path exercised only. It was **not run** against Supabase during convergence. `owners.seed.json` and recovery-link files remain local-only and are not committed.
