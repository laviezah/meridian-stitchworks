# Meridian Stitchworks — Partner Readiness (Ubuntu authority)

Act as lead engineer, architect, Supabase/database engineer, security reviewer and QA lead. Make the existing Meridian platform demonstrably operational across Owner/Admin, Manager, Team Leader and Designer, with Support integrated into quote, communication and delivery. This is one connected application and one source of truth, not four parallel apps.

## Authority and safety
- Authoritative worktree: `/home/kiran/Meridian Stitchworks`, branch `ubuntu-round74`. Windows `main` is a comparison/source checkout only.
- Check branch, HEAD, upstream and working tree before each task. Preserve all changes.
- Test project only: `jzmfoirxibdlziiqsibt`. Production `vluuyfwxyeswwrvdwoiw` is off-limits: no reads, writes, migrations, config or deployment.
- No push, merge, rebase or deployment without separate approval. No destructive cleanup.
- Reuse existing auth, roles, canonical records, RPCs, RLS, Storage and UI. No duplicate quote/order/CRM/production systems, unnecessary tables/migrations or parallel implementations.

## Verified facts to preserve
- Existing `admin` role and role-grant staff-profile trigger. `/admin/` now has a functional live overview using the existing client, unassigned-client, Manager and business-verification APIs. Existing /admin/clients/ and /admin/business-verifications/ pages remain the canonical management workspaces. Staff directory, staff lifecycle/role controls, authorized activity and consolidated reporting remain to be completed.
- Manager workspace and `/manager/production` exist. Managers see assigned clients, assign Leaders and give final production approval.
- No separate `/leader/` or `/designer/` route yet; Leader and Designer share role-branched `/production/`.
- Designer file-upload UI already exists in `src/pages/production/index.astro` and calls `/api/files/upload` before versioned submission. Verify/improve it; do not rebuild or duplicate it.
- Support remains on its assigned-case/release flow and does not see Leader/Designer Today/All filters; it publishes only the exact Manager-approved submission.
- Production chain exists: Manager assigns Leader → Leader assigns Designer → Designer submits → Leader checks/returns → Manager approves/returns → Support publishes the exact approved version and records delivery. `production-journey` is API/cookie E2E, not browser proof.
- Leader UI now has job-specific eligible Designer assignment, a structured Pass/Fail review checklist, and Today/All delegated-job filters. Today/All filters now exist on the shared /production/ workspace. Today uses the canonical job received/created date in America/Chicago; All shows all currently active jobs assigned to that user. Leader candidate Designer rosters are loaded for a specific delegated job only. Remaining gaps are Designer workload/availability context, progress/clarification workflows, separate Leader/Designer routes, and real browser E2E.
- `production_roster()` is now replaced by a job/role-scoped production_roster(job_id, assignment_role) returning only active staff with the trusted, non-revoked role and matching Designer skill. `assign_production_job()` now independently validates active trusted operational role, non-revoked role grant, job-specific Designer skill, and the Manager-to-Leader-to-Designer delegation chain.
- Ubuntu `0102_restore_quote_converted_workflow_event.sql` is preserved. Ledger security is `0103_secure_migrations_ledger.sql`; never create a second 0102.
- Round 75 baseline: production journey 144 passed / 0 failed after role/skill, structured checklist and Today/All enforcement, check 0 errors / 0 warnings (83 hints) and `build:test` complete. The completed run includes role-specific Today/All, date-boundary and Manager-scope assertions. These are API/cookie E2E results, not proof of browser-tested role workspaces. Both new migrations are test-only on jzmfoirxibdlziiqsibt; production was not accessed.

## Controlled work
1. Audit first. Read `docs/PROJECT_STATE.md`, `docs/activity-log.md`, architecture, platform-spec, security, production-workflow, implementation-plan and proof-sample-flow-scope; then inspect routes, APIs, migrations, RLS, RPCs and tests. Produce an evidence matrix covering code, working UI, API, DB/RLS, E2E and gaps. Separate API tests from browser tests.
2. **Owner/Admin:** complete the live overview and staff workspace: existing client oversight, Manager assignments and verification pages are linked from the dashboard. Next add a scoped staff directory and role lifecycle only after auditing/enforcing Q9 one-primary-role at the server/database boundary; then add authorized activity and reporting from existing records. No new Owner role or impersonation system. Hide secrets and unnecessary customer PII.
3. **Manager:** complete assigned-client operations, planning, Leader assignment, workload/deadline visibility, submission inspection, final approval and structured revision decisions. Never bypass Leader review.
4. **Team Leader:** provide a useful role-specific workspace (dedicated route or simplest secure landing): Today/All delegated jobs, job packet/instructions, eligible Designer roster, assignment/reassignment history, progress, structured first-level checklist, approve-check or return with reasons, revision monitoring and notifications. Restrict to delegated jobs within Manager scope.
5. **Designer/Digitizer:** use clear Designer terminology without renaming the existing `production` role or breaking authorization. Preserve/improve existing upload/submission. Provide My Jobs/Today, job packet, requirements, local-software outputs, self-QA, file versions, clarification, revision feedback and resubmission. Only active assigned jobs/files; no commercial/financial or unrelated records.
6. **One real journey:** on the same records Quote Request → authorized quote → customer acceptance → canonical Order → jobs → Manager assigns Leader → Leader assigns Designer → Designer submits real files → Leader checks/returns → Manager approves → Support publishes exact approved version → delivery/completion → Owner monitors history. Preserve UUID relationships, current human references, idempotency, lineage, notifications, RLS and revision/replacement rules. Do not introduce sequential order numbers.
7. **Usability/browser tests:** role-specific navigation/actions, loading/empty/error/success states, responsive screens and confirmations. Browser E2E for each role and the shared journey, including negative authorization. No fabricated DB assertions.
8. **Docs:** update existing docs in place, keep one canonical description, preserve activity-log history and proof-sample-flow-scope. Record actual routes, procedures, DB/API enforcement, tests and gaps.

## Definition of done
Each role authenticates and performs its work; UI and server/DB permissions match; one shared journey succeeds on canonical records with files, revisions, notifications and audit; no dead actions or false placeholders; browser tests demonstrate each workspace; test/demo identities/data are ready; docs match implementation; production remains untouched.

Report exact files, tests/results, UI versus API evidence, blockers, Git and deployment state. Never call a skipped, blocked or untested feature complete.
