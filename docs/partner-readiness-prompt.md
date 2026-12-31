# Meridian Stitchworks — Partner Readiness (Ubuntu authority)

Act as lead engineer, architect, Supabase/database engineer, security reviewer and QA lead. Make the existing Meridian platform demonstrably operational across Owner/Admin, Manager, Team Leader and Designer, with Support integrated into quote, communication and delivery. This is one connected application and one source of truth, not four parallel apps.

## Authority and safety
- Authoritative worktree: `/home/kiran/Meridian Stitchworks`, branch `ubuntu-round74`. Windows `main` is a comparison/source checkout only.
- Check branch, HEAD, upstream and working tree before each task. Preserve all changes.
- Test project only: `jzmfoirxibdlziiqsibt`. Production `vluuyfwxyeswwrvdwoiw` is off-limits: no reads, writes, migrations, config or deployment.
- No push, merge, rebase or deployment without separate approval. No destructive cleanup.
- Reuse existing auth, roles, canonical records, RPCs, RLS, Storage and UI. No duplicate quote/order/CRM/production systems, unnecessary tables/migrations or parallel implementations.

## Verified facts to preserve
- Existing `admin` role and role-grant staff-profile trigger. `/admin/` landing is a placeholder; existing Admin customer/Manager assignment and business-verification APIs/pages must be reused.
- Manager workspace and `/manager/production` exist. Managers see assigned clients, assign Leaders and give final production approval.
- No separate `/leader/` or `/designer/` route yet; Leader and Designer share role-branched `/production/`.
- Designer file-upload UI already exists in `src/pages/production/index.astro` and calls `/api/files/upload` before versioned submission. Verify/improve it; do not rebuild or duplicate it.
- Production chain exists: Manager assigns Leader → Leader assigns Designer → Designer submits → Leader checks/returns → Manager approves/returns → Support publishes the exact approved version and records delivery. `production-journey` is API/cookie E2E, not browser proof.
- Leader UI has basic Designer assignment and approve/return. Dedicated Today/All lists, eligible Designer roster/workload/skills, structured Leader checklist UI and parts of clarification/progress workflows remain incomplete.
- `production_roster()` returns all active staff; `assign_production_job()` checks target staff is active but does not fully verify operational role and skill eligibility. Enforce this in the canonical DB/domain operation, not just the picker.
- Ubuntu `0102_restore_quote_converted_workflow_event.sql` is preserved. Ledger security is `0103_secure_migrations_ledger.sql`; never create a second 0102.
- Round 75 baseline: production journey 120/120, documented regression matrix green, check 0/0 and `build:test` complete. Re-run relevant suites after changes; old API results are not browser proof.

## Controlled work
1. Audit first. Read `docs/PROJECT_STATE.md`, `docs/activity-log.md`, architecture, platform-spec, security, production-workflow, implementation-plan and proof-sample-flow-scope; then inspect routes, APIs, migrations, RLS, RPCs and tests. Produce an evidence matrix covering code, working UI, API, DB/RLS, E2E and gaps. Separate API tests from browser tests.
2. **Owner/Admin:** replace placeholder using existing APIs: staff lifecycle/roles, client oversight, Manager assignments, verification queue, authorized activity and reporting. No new Owner role or impersonation system. Hide secrets and unnecessary customer PII.
3. **Manager:** complete assigned-client operations, planning, Leader assignment, workload/deadline visibility, submission inspection, final approval and structured revision decisions. Never bypass Leader review.
4. **Team Leader:** provide a useful role-specific workspace (dedicated route or simplest secure landing): Today/All delegated jobs, job packet/instructions, eligible Designer roster, assignment/reassignment history, progress, structured first-level checklist, approve-check or return with reasons, revision monitoring and notifications. Restrict to delegated jobs within Manager scope.
5. **Designer/Digitizer:** use clear Designer terminology without renaming the existing `production` role or breaking authorization. Preserve/improve existing upload/submission. Provide My Jobs/Today, job packet, requirements, local-software outputs, self-QA, file versions, clarification, revision feedback and resubmission. Only active assigned jobs/files; no commercial/financial or unrelated records.
6. **One real journey:** on the same records Quote Request → authorized quote → customer acceptance → canonical Order → jobs → Manager assigns Leader → Leader assigns Designer → Designer submits real files → Leader checks/returns → Manager approves → Support publishes exact approved version → delivery/completion → Owner monitors history. Preserve UUID relationships, current human references, idempotency, lineage, notifications, RLS and revision/replacement rules. Do not introduce sequential order numbers.
7. **Usability/browser tests:** role-specific navigation/actions, loading/empty/error/success states, responsive screens and confirmations. Browser E2E for each role and the shared journey, including negative authorization. No fabricated DB assertions.
8. **Docs:** update existing docs in place, keep one canonical description, preserve activity-log history and proof-sample-flow-scope. Record actual routes, procedures, DB/API enforcement, tests and gaps.

## Definition of done
Each role authenticates and performs its work; UI and server/DB permissions match; one shared journey succeeds on canonical records with files, revisions, notifications and audit; no dead actions or false placeholders; browser tests demonstrate each workspace; test/demo identities/data are ready; docs match implementation; production remains untouched.

Report exact files, tests/results, UI versus API evidence, blockers, Git and deployment state. Never call a skipped, blocked or untested feature complete.
