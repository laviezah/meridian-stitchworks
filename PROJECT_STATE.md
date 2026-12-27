# Meridian Stitchworks — Project State (local snapshot)

_Last updated: 2026-12-28. This is the current working snapshot; `docs/activity-log.md` is the detailed dated log. The `meridian_stitchworks` Cognee entry is the recall index. If this file and the activity log disagree on current state, update both; the log remains the history._

## Repository / git

- GitHub: `laviezah/meridian-stitchworks` (origin `https://github.com/laviezah/meridian-stitchworks`; distinct from Crystal Web Solution / `ethancrystal/crystalwebsolution.com`)
- Local: `C:\Users\moizjmj\Meridian Stitchworks`
- Branch: `main`; HEAD `1ce010d` "docs: update README and activity log for Senior Sales workspace and Support quote authority" (5 ahead of `origin/main`); prior `c313ea9`
- Working tree: docs/README.md (+1/+1), docs/platform-spec.md (+25), docs/architecture.md (+3/−1 earlier, +1 Phase 1 paragraph), docs/implementation-plan.md (Phase 1 replaced with scoped A–D + 13 acceptance tests), docs/security.md (+15 Phase 1 authorization model), docs/notifications.md (+5 Phase 1 events), docs/production-workflow.md (+5 Manager automation note), docs/activity-log.md (+20 Round 59), PROJECT_STATE.md (this snapshot) — documentation/state only. `docs/proof-sample-flow-scope.md` and `docs/baseline-2026-12-28.md` untouched.
- No commit, push or deploy by the agent without explicit authorization; test/dev Supabase only. The production project reference `vluuyfwxyeswwrvdwoiw` must never be used.

## Current phase

Phase 0 (in-place documentation reconciliation) is complete, and the Round 59 Phase 1 documentation reconciliation is complete: the role model, Senior Sales assignment/access, Support queue extension, acceptance tests and out-of-scope list are documented. Phase 1 implementation has not started; no code, migrations or database changes exist. `docs/proof-sample-flow-scope.md` remains its own separate scope.

## Fresh verification, 2026-12-28 (read-only, no writes)

- **Round 59 Phase 1 doc reconciliation:** all nine documents updated in place (README, platform-spec §57.7, architecture, security, implementation-plan Phase 1 scoped A–D + 13 acceptance tests, notifications, production-workflow, activity-log, PROJECT_STATE). No code/migrations/tests/DB/environment changes. Phase 1 explicitly excludes signup, intake hardening, pricing, approval/acceptance, Direct Orders, repeat orders, Free Trial and proof/sample work. Unresolved: who may create/revoke Support assignments (assigner role); legacy duplicate active job assignments need inspection before any uniqueness change.

- **Roles:** `src/lib/auth/session.ts` AppRole = admin | manager | leader | support | production | customer (no `senior_sales`); `assign-role.ts` ROLES = admin | manager | support | production (no leader, no senior_sales); `middleware.ts` PROTECTED_ROUTES has `/manager/release/`: support, `/manager/`: manager, `/production/`: production+leader, `/admin/`: admin, `/portal/`: customer — no `/sales/`, and the wrong-realm fallback only handles admin/support/manager/production/customer. Live `system_roles`: 5 rows — admin, leader, manager, production, support; no `senior_sales`. Active assignments: admin 120, leader 156, manager 297, production 160, support 119.
- **Test DB (`jzmfoirxibdlziiqsibt`):** `supabase_migrations.schema_migrations` is ABSENT (`to_regclass` null) — reconcile by object existence, do not assume 0081. `support_case_assignments`: `job_id uuid NOT NULL` → `production_jobs(id)`, no `quote_request_id`, no XOR CHECK; 316 active rows; 1 SELECT policy (`support_own_active_staff_profile_ids()`, active/unassigned); grants postgres + service_role only (authenticated has no write grants); indexes (job_id, staff_profile_id), (status), pkey — no unique active-per-staff constraint. Helpers: 9 `support_*` functions, all security definer, incl. `support_can_view_job`, `support_publish_job`, `support_deliver_job`, `support_own_active_staff_profile_ids`, `support_profile_ids`, `support_assigned_to_job`.
- **`accept_quote`:** invoker (`prosecdef=false`), executable by postgres/service_role only; locks the request, requires `submitted_by_profile_id = p_actor`, idempotent by `quote_id`, expiry gate, inserts order with `quote_id`/`quote_version_id` NOT NULL and copies `quote_version_items`. Current live `private.quote_requests_automate()` (0042/0043/0044; trigger from 0039) assigns the account's primary Manager, then least-loaded active Manager, and notifies.
- **Orders:** `quote_id`/`quote_version_id` NOT NULL; `order_items.quote_version_item_id` NOT NULL; constraints `order_one_per_quote_version` UNIQUE(quote_version_id) and composite FK (quote_version_id, quote_id) → quote_versions(id, quote_id); RLS select `account_visible(account_id)`, update `account_manageable(account_id)`.
- **Docs corrected during verification:** architecture.md and security.md now say the automation trigger is 0039 but the effective definition is `private.quote_requests_automate()` from 0042–0044 (primary Manager first, then least-loaded), and record the 0071 grants/policy facts.

## Last verified (before the doc-only edits)

- `production-journey` 120/120
- partner-order invariants 8/8
- `quote-accept` 38/38
- `security-identity-group-members` 15/15
- `no-rls-tables` 28/28
- `rls-denial-suite` 32/32
- `support-authz` 41/41
- `support-mutation-authz` 69/69
- `rpc-auth-audit` 20/20
- `npm run check` 0 errors / 0 warnings (71 hints)
- build Complete

The Round 57/58 doc edits are documentation-only and came after this baseline; no code, test or database baseline has changed since.

## Key constraints and open points

- Migrations are forward-only; no production writes/migrations/deploys; test/dev only.
- Q12: online sample approval via a high-resolution photograph of the actual physical sample, uploaded to the authenticated portal; not routed through the partner.
- Q11: receive-and-check with mandatory Meridian QC before dispatch.
- Proof/sample flow is scoped only; no implementation yet.
- Five Owner decisions are open: sample charges; who sets `sample_required`; Designer proof permissions; Support proof permissions; job-approval gating.
- Spec-integration findings: no Sales Rep role exists despite the required attribution path; quote creation must be two-step (Digitizing/Patches/Vector forms); the free trial is currently redeemed at quote creation, conflicting with the spec's first-Digitizing-order rule; proofs have no write path; the only proof gate is `partner_order_sent_guard`.

## Round 60 — Phase 1 implemented (2026-12-28)

- Migration `0081_phase1_roles_senior_sales_support_queue.sql` applied to test project `jzmfoirxibdlziiqsibt` only (ledger absent; verified via catalog queries). Added `senior_sales` role + widened key check; `support_case_assignments` nullable job_id/quote_request_id with XOR CHECK and one-active-owner partial unique index; new `senior_sales_assignments` table (primary/cover, RLS, SECURITY DEFINER RPCs); `quote_request_interactions` account-level extension (`account_id` NOT NULL, nullable `quote_request_id`, outcome/follow-up/visibility); `staff_profiles_select_self` policy.
- Source: `session.ts` (AppRole + filter), `assign-role.ts` (leader + senior_sales), `middleware.ts` (`/sales/` for senior_sales; leader→`/production/`, senior_sales→`/sales/`), new `/sales/` page and APIs (`/api/sales/accounts`, `/api/manager/sales-assignments`, `/api/support/queue|claim|assign|release`).
- Fixed during implementation: queue RPC aggregate ORDER BY scope; Manager authorization joins in assign/release; `staff_profiles` self-read policy required by the assignment policy.
- Tests: `tests/phase1-rls-authz.test.mjs` 28/28 (`npm run test:phase1:authz`). `astro check` 0 errors/0 warnings (194 files); build Complete.
- No commit/push/deploy; production untouched; test DB only.

## Next

1. Review Phase 1 diff and the 28/28 authorization suite; then Phase 2 (simplified signup/intake) per the reconciled plan.
2. Before any future uniqueness change on `support_case_assignments`, re-inspect legacy duplicate active rows (0081 added the partial unique index only for Quote Requests; production job rows are unaffected).

## Where things live

- This file: current local snapshot.
- `docs/activity-log.md`: dated rounds and detailed history.
- `docs/proof-sample-flow-scope.md`: proof/sample implementation scope.
- Cognee `meridian_stitchworks`: 2026-12-28 project-state entry and memory operating routine (recall index).
- Git: commits/pushes are the user's; the agent leaves changes uncommitted unless explicitly authorized.