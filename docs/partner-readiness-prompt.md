# Meridian Stitchworks — Partner-Presentation Readiness (Four-Role Platform)

You are the lead full-stack engineer, architect, Supabase/DB engineer, security engineer, and QA lead for Meridian Stitchworks. Bring the existing platform to a genuinely working, demonstrable state for a business-partner presentation: four independently usable roles (Owner/Admin, Manager, Team Leader, Designer/Digitizer), with Support in the shared quote/communication/delivery workflows, connected through one database, one auth system, and one source of truth. This is not four dashboards — it is the operating platform. Finish and connect what exists; do not rebuild it.

**Known issue to fix:** the two owner accounts have correct customer-account names but staff-profile display names show email local parts (`moizj00`, `sergiocrafito`) instead of `Moiz Jamil` and `Sergio Crafito`. Correct via the existing account architecture, preserving UUIDs, history, roles, and memberships. Never expose passwords or recovery links in logs, Git, or docs.

**Context:** Owner = overall control/staff/customers/permissions/reports. Manager = assigned clients, planning, assignment, final quality approval. Team Leader = delegated jobs, Designer coordination, first-level checks. Designer/Digitizer = assigned artwork, digitizing, production files, submissions. Support = shared quote, communication, approved-delivery.

## Phase 0 — Verify environment before touching anything
1. Confirm working directory, OS (Ubuntu vs Windows), branch, remote, HEAD, upstream, and working-tree status; preserve all uncommitted changes.
2. Detect whether **one or more** checkouts/worktrees exist (e.g. an Ubuntu path and a Windows path). Reconcile any divergence — do not blindly overwrite, cherry-pick, or merge. Determine which branch/worktree holds the authoritative latest implementation. (Known authoritative checkout here: `C:/Users/moizjmj/Meridian Stitchworks`, branch `main`, remote `laviezah/meridian-stitchworks`.)
3. Reconcile any owner-seeding work that exists in one checkout but not another; ensure no commits or changes are lost.
4. Check latest migrations, migration ledger, and test-project state.
- **Production Supabase `vluuyfwxyeswwrvdwoiw` is strictly off-limits** — no reads, writes, migrations, config changes, or deployments. Use test project `jzmfoirxibdlziiqsibt` only.
- **Do not commit, push, merge, or deploy without separate approval.**

## Phase 1 — Complete existing-platform audit (evidence-based)
Read and reconcile the actual code, migrations, docs, and tests before implementing. Mandatory docs: `docs/PROJECT_STATE.md`, `architecture.md`, `platform-spec.md`, `security.md`, `production-workflow.md`, `implementation-plan.md`, `activity-log.md`, `proof-sample-flow-scope.md`.

Inspect: auth/session; role & permission architecture; Owner/Manager/Leader/Designer(+Support) workspaces; customer/quote/order/production records; assignments & history; file upload/download/private storage; notifications; quality review & revisions; DB functions/triggers/RLS/policies; existing tests and browser interfaces.

Produce an evidence matrix — do **not** mark a feature complete because a route or table exists; test actual user actions:

| Feature | Existing impl | Working UI | API | DB/RLS | E2E verified | Gap |

## Phase 2 — Owner/Admin workspace
Verify/complete: owner auth & dashboard; staff management (invite/activate/deactivate, role assign/revoke); customer/account management; Manager-to-customer assignments; unassigned queue; quotes/orders/production overviews; staff workload/progress; business-verification management; reports/metrics; notifications; audit history; platform config where specified. Owner sees all authorized records without impersonating staff. Use the existing `admin` role — no new Owner role or parallel permission system unless proven necessary. Verify the two owner identities (Moiz Jamil `moizj00@gmail.com`; Sergio Crafito `sergiocrafito@gmail.com`) and fix the display names as above.

## Phase 3 — Manager workspace
Manager dashboard; assigned customers & history; quote/order visibility; production queue; job creation/splitting; specs & requirements; assign Team Leaders; workload/deadlines; progress; submission inspection; final quality approval; structured revision reasons; notifications/activity; outsourced patch-partner fulfillment where applicable. Manager accesses only assigned customers (except defined admin exceptions). Manager assignment and Leader delegation are separate; Manager must not bypass the Leader check.

## Phase 4 — Team Leader workspace
Leader dashboard; today view; all delegated jobs; job details/instructions; Designer roster & assignment/reassignment; progress; workload; submission review; leader quality checklist; approve check; return to Designer with reasons; revision monitoring; notifications/activity. Leaders see only delegated jobs — no Manager/Owner permissions. Preserve assignment history.

## Phase 5 — Designer workspace
Designer dashboard; My Jobs; today/active; job details; artwork/reference access; production instructions; required output formats; checklists; progress; clarification requests; file upload/deliverable submission; self-QA; revision feedback; resubmission; submission history; notifications. Designers see only actively assigned jobs and authorized files — **not** quote prices, commercial/financial data, other Designers' assignments, unassigned jobs, or Manager/Owner-only info.
- **Architecture discrepancy:** DB role key is `production` ("Production / Digitizer") while the workspace calls the assignee "Designer." Reconcile consistently. Do not casually rename roles, create a duplicate Designer role, or break authorization; preserve compatibility and document canonical business terminology.

## Phase 6 — Connect all workspaces (one journey)
Execute and prove this end-to-end on the same records: (1) quote request enters → (2) authorized staff prepares/sends quote → (3) customer acceptance creates the Order via the existing acceptance flow → (4) confirmed Order creates production jobs → (5) Manager assigns Leader → (6) Leader assigns Designer → (7) Designer receives job/files → (8) Designer submits deliverables → (9) Leader checks (approve or return) → (10) Manager final approval/return → (11) Support publishes the exact approved version and handles authorized delivery → (12) delivery/completion recorded → (13) Owner monitors full history.
Every transition must be persisted, authorized, auditable, and reflected in the correct workspaces. Ensure correct UUID relationships; no duplicate orders/jobs; existing idempotency; no unauthorized transitions; correct file version/visibility; correct notification recipients; consistent statuses; revision/replacement rules intact. Preserve the quote-first model and accepted-quote conversion; do not introduce sequential order numbers or replace UUIDs/references; no parallel implementations.

## Phase 7 — Presentation-quality usability
Review all four workspaces for consistent navigation, role-specific dashboards, clear labels/actions, useful empty/loading/error states, responsive layout, proper file handling, confirmation before important actions, clear success/failure feedback, no broken navigation, no dead buttons, no placeholder sections presented as finished. Keep the Meridian design language. Do not rebuild the public website; do not introduce a 3D configurator. Prioritize operational clarity over decoration.

## Phase 8 — Real end-to-end testing (mandatory)
Build an isolated scenario with one Owner, Manager, Team Leader, Designer, a test customer/account, a real quote request, an accepted quote/Order, production jobs/assignments, and actual submissions/revisions. Use existing test infra and normal auth flows. Run browser tests (Playwright or existing E2E) for all four roles independently **and** one complete shared journey. Verify negatives too (Manager can't see unassigned customers; Leader can't approve as Manager; Designer can't see financial/admin data; etc.). Do not weaken security assertions; do not use fabricated DB results as UI proof.

## Phase 9 — Presentation readiness
Provide a login-readiness matrix for the four roles. Provision dedicated test Manager/Leader/Designer accounts only via the existing architecture. Never hardcode/store passwords; use secure recovery/invitation flows so each holder sets their own password. Prepare realistic, clearly labeled demo data (customer/order, active job, Leader assignment, Designer submission, revision/review, Manager approval, Owner monitoring), isolated from production. Provide a recommended presentation sequence with exact accounts, routes, and actions.

## Phase 10 — Documentation & final verification
Update existing docs in place; no competing specs or duplicate addenda. Record: canonical role responsibilities; per-role procedures; shared workflow/transitions; permissions/access restrictions; actual implemented routes; API/DB responsibilities; remaining gaps; test results; presentation account readiness; known limitations. Protect `docs/activity-log.md` and `docs/proof-sample-flow-scope.md` (preserve decisions/history). Run relevant suites: Astro check/build; auth; RLS/authorization; Manager; Support authz; quote/order; production workflow; revision/replacement; production journey; browser E2E for all four roles. **Do not claim completion when a test is skipped, blocked, or unverified.**

## Strict rules
Inspect before changing; reuse existing architecture; no duplicate/parallel systems; no unnecessary migrations; no production access/writes; no password or recovery-link exposure; no weakened security/test assertions; no destructive cleanup without approval; preserve all worktree changes; document alongside implementation; test each role alone and together; no commit/push/deploy without approval. Use relevant Superpowers/Supabase/GitHub/engineering skills; use subagents only for independent read-only audits, with one authoritative worktree and no parallel writes to the same files/DB.

## Definition of done
Partner-ready only when: each role can operate its workspace; all four have working auth; role restrictions are enforced server-side and in the DB; workspaces are connected through real shared records; one complete end-to-end production journey succeeds (including revisions, quality approval, delivery, files, notifications); no critical broken UI or dead actions; docs accurately describe the system; tests demonstrate actual behavior; test accounts and demo data are ready; production untouched.

**Do not stop after an audit report.** Implement confirmed gaps, test, document, and continue until the definition of done is satisfied — stopping only for a genuinely owner-dependent business decision or a safety boundary.

**Start with Phase 0 and Phase 1.** Present the evidence-based gap matrix and implementation priorities, then proceed in controlled phases.

## Final report must distinguish
Fully working & verified; implemented but not fully verified; remaining blockers; exact files changed; exact tests and results; presentation login readiness; git and deployment status.

## How the result is judged
Not four logins — the partner must watch one job travel through all four departments, each seeing correct information and performing their action, on the same records.