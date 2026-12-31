# Project State — Meridian Stitchworks

Snapshot: 2026-12-31 (Round 75, convergence, production eligibility and Leader checklist hardening). No push/deploy/production access; test/dev only.

## Current focus

- Round 75 closed the outstanding G0.1 matrix failures by fixing fixtures/test-DB state, not the authorization gate: `test:rls` 32/0 (missing `account_id` fixture), `test:workflow` 37/0 (verified-customer fixture via the existing admin RPC + forward-only `0102` restoring the dropped `quote.converted_to_order` workflow_event, applied to the test DB), `test:auth:audit` 21/0 and `test:quote:immutability` 24/0 (same unverified-account fixture gap). Gate intact throughout.

- Current post-convergence work hardens the existing production assignment boundary and Leader review. Test migrations 20261231155601_secure_production_assignment_eligibility.sql and 20261231160851_leader_review_structured_checklist.sql are applied to meridian-test only. Manager roster is job-specific and Leader-only; Designer roster is job-specific, Production-role and skill-filtered; direct Manager-to-Designer assignment is denied. Leader checklist outcomes are validated and stored in the existing leader_check_results field. No new tables were added.
- Latest production journey: 144 passed / 0 failed, including role/skill denial, required checklist completion/failure, Leader and Designer Today/All assignment-role/date scoping, Manager queue separation, result persistence, resubmission, Manager approval, Support publishing/delivery, revision lineage and cross-account authorization. npm run check: 0 errors / 0 warnings (83 hints); npm run build:test: Complete.


## Verified baselines

- Full matrix (standalone; chained E2E pollutes the shared test DB): rls 32/0, workflow 37/0, quote:accept 41/0, production:journey 120/0, e2e:api 72/0 (standalone), e2e:repeat 30/0, direct-repeat 14/0, phase21:verification 20/0, auth:audit 21/0, quote:immutability 24/0, security:no-rls-tables 28/0, security:identity-group-members 15/0, manager 14/0+22/0, phase1:integrity82 11/11, phase1:authz 28/28, signup:hold 27/0, e2e:signup 51/0, order-replacement 12/12, replacement-api-e2e 13/0, replacement-order-e2e 19/0. `npm run check` 0 errors/0 warnings; test build Complete.

## Blockers (not claimed)

- Fresh 0090–0101 migration rehearsal through a genuinely fresh isolated database: no Docker/local Supabase and no disposable project authorization. Production drift 0065–0101 not applied. Railway deploy gated on migration reconciliation + a verified backup/PITR (neither done).

## Next

- Next, add real authenticated browser tests for Owner/Admin, Manager, Leader, Designer and Support. Then complete the remaining workspace presentation gaps without duplicating records: complete the new /admin/ live overview with staff directory and role lifecycle after auditing/enforcing Q9 one-primary-role in the server/database; provide clearer separate Leader/Designer navigation (the current shared /production/ route already has role-labelled content); add Designer workload/availability context and complete progress/clarification flows. API/cookie E2E is not browser proof. Keep the isolated fresh-database rehearsal, migration reconciliation, grandfathering decision and any Railway deploy gated; production remains untouched.

## Owner/Admin test bootstrap — Round 75

- The existing Owner/Admin test identities were provisioned on the isolated `meridian-test` project during prior Windows-side Round 75 work. Ubuntu convergence did not create, remove or re-verify those accounts.
- Profile and staff display names were synchronized through the existing profile/staff-profile architecture. Role assignment uses `system_roles` and `user_role_assignments`; the existing grant trigger creates staff profiles; customer accounts use `create_customer_account_at_signup`.
- `scripts/seed-owners.mjs` is a reusable test-only utility pinned to the test project. It is idempotent, reads verification status only, and never sets passwords, writes verification state or prints account identifiers.
- The utility was syntax-checked and its help path exercised only. It was **not run** against Supabase during convergence. `owners.seed.json` and recovery-link files remain local-only and are not committed.


## Post-convergence production eligibility and Leader checklist (2026-12-31)

- Test-only migrations applied: 20261231155601_secure_production_assignment_eligibility.sql and 20261231160851_leader_review_structured_checklist.sql. Existing job_assignments, staff_profiles, staff_skills, system_roles, user_role_assignments, job_checklists and production_jobs.leader_check_results remain the one source of truth; no tables were added.
- UI updates: /manager/production uses the job-scoped Leader roster; /production/ uses the assigned Leader's job-scoped Designer roster and renders existing job_checklists as Pass/Fail controls with optional notes. Existing Designer file upload/submission was not replaced.
- Verified: npm run check 0 errors / 0 warnings (83 hints); npm run build:test complete; node --check tests/production-journey.test.mjs; git diff --check; npm run test:production:journey 144 passed / 0 failed. The completed journey covers role/skill, checklist and Today/All boundaries, Manager queue separation, production and revision delivery, release isolation and cross-account denial. The previous run briefly encountered a quote-request statement timeout; the completed 144/144 run is green. No production access.
- Remaining presentation gaps: /admin/ now provides a live overview linked to existing management pages, but staff directory/role lifecycle and reporting are not yet built; role controls remain withheld pending Q9 one-primary-role enforcement; Leader and Designer still share the /production/ route despite role-labelled workspaces; Designer workload/availability context and parts of progress/clarification are incomplete; authenticated browser evidence for each role is not yet complete. Do not call the whole partner-readiness definition of done complete.
- Git: working tree changes are uncommitted; branch remains ubuntu-round74, 9 commits ahead / 0 behind. No commit/push/merge/rebase/deploy.
