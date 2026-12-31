# Meridian Stitchworks — Project State (local snapshot)

_Last updated: 2026-12-31. Historical Round 59+ detail remains below; `docs/activity-log.md` is the detailed dated log. The `meridian_stitchworks` Cognee entry is the recall index. If this file and the activity log disagree on current state, update both; the log remains the history._

## Current checkout authority — 2026-12-31

- `/home/kiran/Meridian Stitchworks` on `ubuntu-round74` is the single authoritative implementation worktree.
- Continue development in Ubuntu. Windows `main` is a comparison/source checkout only.
- Preserve Ubuntu Round 75 work and substantive Windows-only improvements. EOL-only churn, scratch files and recovery credentials are excluded from Git. The local owner seed JSON is present in Ubuntu with mode 0600 and remains ignored.
- Ubuntu's quote-conversion restore remains migration 0102; ledger security is migration 0103.
- Production is off-limits. No push or deployment without approval.

## Repository / git

- GitHub: `laviezah/meridian-stitchworks` (origin `https://github.com/laviezah/meridian-stitchworks`; distinct from Crystal Web Solution / `ethancrystal/crystalwebsolution.com`)
- **Authoritative development checkout:** `/home/kiran/Meridian Stitchworks`, branch `ubuntu-round74`, tracking `origin/ubuntu-round74`. Continue implementation here.
- **Windows comparison checkout:** `C:\Users\moizjmj\Meridian Stitchworks`, branch `main`. Its committed, substantive unique work has been selectively integrated into Ubuntu; tracked working-tree edits were EOL-only and were not copied. Do not resume implementation in Windows.
- **Migration numbering:** Ubuntu `0102_restore_quote_converted_workflow_event.sql` is preserved; ledger lockdown is `0103_secure_migrations_ledger.sql`. Never duplicate 0102.
- **Git/deployment rule:** no push, merge, rebase or deploy without explicit authorization; production Supabase remains off-limits. See `docs/activity-log.md` for convergence details.
- No commit, push or deploy by the agent without explicit authorization; test/dev Supabase only. The production project reference `vluuyfwxyeswwrvdwoiw` must never be used.

## Historical phase status — Round 59 snapshot

Phase 0 (in-place documentation reconciliation) is complete, and the Round 59 Phase 1 documentation reconciliation is complete: the role model, Senior Sales assignment/access, Support queue extension, acceptance tests and out-of-scope list are documented. Phase 1 implementation has not started; no code, migrations or database changes exist. `docs/proof-sample-flow-scope.md` remains its own separate scope.

## Fresh verification, 2026-12-28 (read-only, no writes)

- **Round 59 Phase 1 doc reconciliation:** all nine documents updated in place (README, platform-spec §57.7, architecture, security, implementation-plan Phase 1 scoped A–D + 13 acceptance tests, notifications, production-workflow, activity-log, PROJECT_STATE). No code/migrations/tests/DB/environment changes. Phase 1 explicitly excludes signup, intake hardening, pricing, approval/acceptance, Direct Orders, repeat orders, Free Trial and proof/sample work. Unresolved: who may create/revoke Support assignments (assigner role); legacy duplicate active job assignments need inspection before any uniqueness change.

- **Roles:** `src/lib/auth/session.ts` AppRole = admin | manager | leader | support | production | customer (no `senior_sales`); `assign-role.ts` ROLES = admin | manager | support | production (no leader, no senior_sales); `middleware.ts` PROTECTED_ROUTES has `/manager/release/`: support, `/manager/`: manager, `/production/`: production+leader, `/admin/`: admin, `/portal/`: customer — no `/sales/`, and the wrong-realm fallback only handles admin/support/manager/production/customer. Live `system_roles`: 5 rows — admin, leader, manager, production, support; no `senior_sales`. Active assignments: admin 120, leader 156, manager 297, production 160, support 119.
- **Test DB (`jzmfoirxibdlziiqsibt`):** `supabase_migrations.schema_migrations` is ABSENT (`to_regclass` null) — reconcile by object existence, do not assume 0081. `support_case_assignments`: `job_id uuid NOT NULL` → `production_jobs(id)`, no `quote_request_id`, no XOR CHECK; 316 active rows; 1 SELECT policy (`support_own_active_staff_profile_ids()`, active/unassigned); grants postgres + service_role only (authenticated has no write grants); indexes (job_id, staff_profile_id), (status), pkey — no unique active-per-staff constraint. Helpers: 9 `support_*` functions, all security definer, incl. `support_can_view_job`, `support_publish_job`, `support_deliver_job`, `support_own_active_staff_profile_ids`, `support_profile_ids`, `support_assigned_to_job`.
- **`accept_quote`:** invoker (`prosecdef=false`), executable by postgres/service_role only; locks the request, requires `submitted_by_profile_id = p_actor`, idempotent by `quote_id`, expiry gate, inserts order with `quote_id`/`quote_version_id` NOT NULL and copies `quote_version_items`. Current live `private.quote_requests_automate()` (0042/0043/0044; trigger from 0039) assigns the account's primary Manager, then least-loaded active Manager, and notifies.
- **Orders:** `quote_id`/`quote_version_id` NOT NULL; `order_items.quote_version_item_id` NOT NULL; constraints `order_one_per_quote_version` UNIQUE(quote_version_id) and composite FK (quote_version_id, quote_id) → quote_versions(id, quote_id); RLS select `account_visible(account_id)`, update `account_manageable(account_id)`.
- **Docs corrected during verification:** architecture.md and security.md now say the automation trigger is 0039 but the effective definition is `private.quote_requests_automate()` from 0042–0044 (primary Manager first, then least-loaded), and record the 0071 grants/policy facts.

## Historical verification baseline — 2026-12-28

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

## Round 61 — Phase 1 integrity closure (2026-12-28)

- Migration `0082_phase1_assignment_integrity_constraints.sql` applied to test project `jzmfoirxibdlziiqsibt`: `quote_requests_id_account_key`, `quote_request_interactions_request_account_fk` (composite FK), `senior_sales_assignments_single_active_cover` (partial unique index), and a hardened `senior_sales_assign_account` rejecting a second active cover with 22023 (idempotent for the same cover).
- `/api/manager/sales-assignments` returns 409 on cover conflicts.
- Tests: `tests/phase1-integrity82.test.mjs` 11/11; `tests/phase1-rls-authz.test.mjs` 28/28. `astro check` 0/0; build Complete.
- Preflight: no pre-existing equivalent constraints/indexes; 0 mismatched or duplicate rows.
- Local `.git/hooks/pre-commit` blocks commits during this closure; HEAD remains `293dd00`; no commit/push/deploy; production not accessed.

## Round 62 — Phase 2 simplified signup (2026-12-28)

- Signup requires name/email/password only; company optional. Migration 0083 adds a 4-arg signup RPC (full-name fallback, NULL business signal, 3-arg unchanged), a `can_submit_quote_request` helper (membership + confirmed email), a tightened `quote_requests` INSERT policy, onboarding RPCs (`customer_update_business_profile`, `customer_my_profile`), and `qt_ref_seq` USAGE.
- New `/api/account/profile` (GET/PUT) and `/onboarding` page. Customers cannot set verification/approval status.
- Tests: `tests/phase2-signup-intake.test.mjs` 15/15; signup-rpc-security 12/12; signup-hold 27/27; security-no-rls-tables 28/28; phase1 authz 28/28. `astro check` 0/0; build Complete.
- Q24 deferred: no mail/intake architecture exists and no parallel intake system was created; the quote boundary rejects unbacked requests.
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`.

## Round 63 — Phase 2.1 business-verification foundation (2026-12-28)

- Migration 0084: account-level `customer_business_verifications` (pending/unverified/verified/needs_info/rejected, actor/time/reason/notes), new-account trigger starts pending with no legacy backfill, details update re-opens pending, admin/manager audited RPC + `/api/admin/business-verification`, customer read RPC, `can_create_order` helper, RLS (customer read-own only).
- Quote permissions unchanged (membership + confirmed email). Order enforcement NOT applied: legacy inventory 279 accounts, 184 with orders (386 orders), 173 provisional with orders, 27 accounts without identity group, 5 confirmed groups, no pending holds. Owner decision on grandfathering required before wiring `can_create_order` into accept_quote/direct/repeat creation.
- Tests: `tests/phase21-business-verification.test.mjs` 11/11; Phase 2 signup 15/15; signup-hold 27/27. Pre-existing suites phase1-rls-authz/quote-accept/order-quote-both-level report user-creation/login errors (recorded; not attributable to 0084 via trigger-disable control).
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`.

## Round 64 — Phase 2.1 legacy review / test baseline (2026-12-28)

- Read-only inventory: 294 accounts, 185 with Orders, 174 provisional with Orders, 28 without identity group, 0 multi-owner, 5 verification rows (test-created ACC-/OQBL- accounts), no pending holds; CSV at docs/legacy-verification-review-2026-12-28.csv with "owner review required" for all rows (no inferred verification).
- Authority discrepancy: 0084 RPC/API allow admin or scoped managers; agreed scope was Admin/Owner. Recommend restricting to admin (owner only if intended); not changed.
- Trigger: any detail change reopens pending only from unverified/pending; verified stays verified; no audit history for detail changes. Recommend material-vs-ordinary split and history; not modified.
- Order enforcement not applied; recommend checking can_create_order inside accept_quote's transaction before order insert; no-charge replacements need an owner decision. No order functions modified.
- Test harness fixed: phase1 mkUser paginates/create response (28/28); e2e suites rebuilt with .env.test.local (quote-accept 38/38, both-level 11/11). Phase 2.1 11/11, Phase 2 15/15, hold 27/27.
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD 293dd00; diff-check 0.

## Round 65 — Phase 2.2 (2026-12-28)

- 0085: Admin-only verification RPC/API (managers no longer certify), append-only verification events table, material business-name change -> pending with history from the prior status (even verified/rejected), phone/address -> no re-verification + contact_update event, admin GET review queue (no record/unverified/pending/needs_info) and admin-only POST.
- Phase 2.1 tests 20/20; prepared E2E 38/38 and 11/11; Phase 2 15/15; hold 27/27; phase1 authz 28/28.
- Test runner: scripts/prepare-test-build.mjs verifies the test ref, refuses production, rebuilds with .env.test.local; npm test:e2e:prepared.
- Order gate not enforced (legacy grandfathering decision pending); no-charge replacement exception documented, not wired. No backfill, no Phase 3; production not accessed; pre-commit guard intact; HEAD 2dfe060 (approved base); this commit adds the mobile overflow fix; diff-check 0.

## Round 66 — Phase 2.3 (2026-12-28)

- Admin workspace `/admin/business-verifications/`: filters (status/orders/identity/provenance/search), detail panel, Verify/Request info/Reject/Return actions via the existing API/RPC; Admin-only, Manager/anonymous denied. 0086 queue RPC, 0087/0088 column grants hide notes from customers, 0089 queue execute restricted to service role. No new verification system; no Order enforcement/backfill.
- Legacy inventory regenerated from the live test DB: 300 accounts, all created 2026-12-25..28; 0 Established, 251 Test-created, 49 Uncertain. The live test DB has no pre-2026-12-25 established accounts; the prior 294 inventory was test data here. CSV regenerated by scripts/regenerate-legacy-inventory.mjs. No automatic verification/backfill/bulk changes/deletions.
- Homepage: removed the PatchStudio3D import/section from index.astro; build passes; built HTML has no configurator markup/canvas, retains the estimator; shared component remains for App.tsx; other sections untouched.
- Tests: phase23 25/25; phase21 20/20; phase2 15/15; hold 27/27; phase1-rls-authz 28/28; integrity 11/11 (mkUser harness fix); prepared E2E 38/38, 11/11, 25/25; astro check 0 errors/0 warnings (76 hints); build Complete.
- HEAD 293dd00; no commits/pushes/deploys/production; pre-commit guard intact; diff-check 0; no order-enforcement/backfill/Phase 3.


## Round 67 — Phase 3 decisions recorded; shared-Order schema increment (no commit/push/deploy; production not accessed)

### Three Order decisions recorded (adopted recommendations)
1. **Legacy customer verification:** Admin-reviewed only. Never infer verification from Order history, active status, email confirmation, identity-group status or membership. The test database contains no genuine legacy population (300 accounts, all created 2026-12-25..28: 251 test-created, 49 uncertain, 0 established); the real customer population must be reviewed separately through the authorized process. No backfill.
2. **Quote acceptance:** Business verification must be required inside the shared, transaction-safe Order creation operation. Quote Requests remain open for confirmed-email customers with authorized membership, including eligible provisional businesses; creating a commercial Order requires verified identity.
3. **No-charge quality replacement:** A genuine quality correction linked to a legitimate existing Order may be created with Manager approval, a recorded reason and preserved original-Order lineage; it is not a new commercial sale and does not consume another trial. Any additional billable scope follows the normal quote and business-verification process.

### Phase 3 shape
Quote First → accepted Quote → Order; Direct Order → Order without a fabricated Quote; Repeat Order → new Order from an existing Order with preserved lineage. All three converge on one transaction-safe Order creation operation with consistent identity, pricing and authorization checks, while preserving the distinction between an Order, its design items, variations and production jobs.

### Schema increment
- 0090 adds `orders.origin` (`quote` default; CHECK quote/direct/repeat), makes `orders.quote_id`/`quote_version_id` nullable for Direct/Repeat while requiring them for quote-origin Orders, adds `orders.parent_order_id` for repeat/replacement lineage, and makes `order_items.quote_version_item_id` nullable. Existing quote-origin rows/flows keep their values; this is additive and does not wire enforcement or replace `accept_quote` yet.
- Next increment: the shared creation RPC/transaction and its call sites, plus the replacement exception and verification enforcement, after the legacy transition is operational.

## Round 68 — Homepage mobile overflow fix (implemented; committed as the next commit after 2dfe060)

- Issue: at 820×1180 and 390×844, `scrollWidth` was 1640/780 versus 820/390 (horizontal overflow). Cause: the off-canvas fixed mobile nav drawer (`#mobile-nav-drawer`, `translate-x-full`) extended the document scroll area; `body { overflow-x: hidden }` does not clip fixed descendants.
- Fix: `overflow-x: clip` on `html` in `src/styles/global.css`.
- Verification: rebuilt; at 1440×900, 820×1180 and 390×844, `scrollWidth == innerWidth`; no configurator markup/controls, estimator present, one hero canvas; the mobile drawer opens within 0–390, closes with Escape, and overflow remains resolved while open. `npm run check` 0 errors/0 warnings (76 hints); `npm run build` Complete.

## Round 69 — Customer signup (email + password) and Order/Quote security (implemented; verified; no commit/push/deploy)

### Confirmed gaps
- `0090` supplied the origin/lineage schema as an unstaged draft; `0091` added the shared creation RPC, but the private helper resolved the quote request with a record-vs-uuid select, and the public `accept_quote`/Direct/Repeat entry points passed `p_require_verification = false`. Direct/Repeat had no caller-membership check, so a customer could target another account; signup still required a full name. `0092`/`0093`/`0094` fixed the reconcile trigger, quote resolution and item guard in earlier work in this session.

### Changes
- New `0095_phase3_order_signup_consolidation.sql`, applied to test project `jzmfoirxibdlziiqsibt` in one transaction:
  - `private.create_order_internal`: resolves the quote request by joining `quotes`→`quote_requests` into scalars; returns `order_reference`; enforces business verification for Quote First/Direct/Repeat; accepts null/0 Direct/Repeat unit prices by using the approved arrangement (only a non-zero non-matching price is tampered); requires direct-order activation only for Direct; keeps idempotent single-Order creation and the lineage/guard behaviour.
  - `public.accept_quote`: verification-gated, returns `order_reference`, updates the quote version/request atomically, and notifies the assigned Manager (or Admin/Owner when unassigned) with a dedupe key; retries return the existing Order idempotently.
  - `public.create_direct_order` / `public.create_repeat_order`: require an active caller membership in the target/parent account (42501 before any Order), require verification, and pass `p_require_verification = true`.
  - `create_customer_account_at_signup` (4-arg): full name is optional; the account label falls back to the email local part, then `"Customer"`; service-role only, no role/ownership grants.
  - Grants/exposure for the public Direct/Repeat/management/accept functions; private function revoked from `public`/`anon`/`authenticated`.
- `0091` and `0093` sources updated to the same definitions (public membership checks, `$function$;` terminator) for fresh-install/history consistency.
- `src/lib/customer-signup.ts`: full name optional; `fullNameValue` is safe when undefined; password minimum 8 retained; no privileged role/ownership input.
- `src/pages/signup.astro`: Full name labelled optional with placeholder; copy says name/company can be added afterwards.
- Tests: `quote-accept` now verifies the happy-path account and adds an unverified-account gate + verified conversion (41 assertions); new `direct-repeat-orders.test.mjs` (14) covers activation, null/0 prices, tampering, idempotency, membership/cross-account blocking, repeat without activation, and RLS isolation; `phase2-signup-intake` allows a blank full name (15); `signup-recovery` invalid-input cases drop the now-optional fields (10); `production-journey` verifies accounts before quote acceptance (120). `package.json` adds `test:direct-repeat` and includes it in `test:e2e:prepared`.
- Excluded/unstaged: `0090_phase3_shared_order_schema.sql` (pre-existing unapproved draft) and `docs/legacy-verification-review-2026-12-28.csv` (private review CSV) — not staged/modified/deleted. Pre-commit hook left intact.

### Verification (real output)
- `npm run test:e2e:prepared`: 41/41 quote-accept + 11/11 order-quote-both-level + 14/14 direct-repeat + 25/25 phase23 = 91/91, exit 0.
- `npm run test:production:journey`: 120/120, exit 0.
- `test:phase21:verification` 20/20; `test:phase2:signup` 15/15; `test:signup:unit` 10/10; `test:signup:rpc:security` 12/12; `test:signup:hold` 27/27; `test:welcome:trial` 19/19; `test:security:no-rls-tables` 28/28; `test:security:identity-group-members` 15/15.
- `npm run check`: 0 errors / 0 warnings (77 hints); `npm run build`: Complete.
- `tests/signup-e2e.test.mjs`: updated for optional full name/company, length-only password rule and 12s/6-attempt 429 backoff, but the run was blocked by the external Supabase email-send rate limit (429) and did not reach a final result; this is environmental, not a code defect. The integration signup suites above are green. Rerun the E2E when the rate-limit window clears.
- No commit/push/deploy; production not accessed; pre-commit hook intact; 0090/CSV unstaged.

### Remaining / blockers
1. No customer-facing API/UI entry point calls `create_direct_order`/`create_repeat_order` yet; the server-side capability and tests are verified. Wire a direct-order entry point (or confirm quote-first is the only customer path) before launch.
2. Commit/push is blocked by `.git/hooks/pre-commit` (intentionally blocks commits; contents preserved). The operator must remove/recreate it when ready; the user reviews diffs. No commit/push performed.
3. `signup-e2e` needs a rerun after the external email rate-limit window clears.

## Round 70 — Build-environment protection, corrected pre-commit guard, parked-file decisions (implemented; verified; no commit/push/deploy)

### Build environment protection
- `scripts/assert-build-env.mjs` (npm `prebuild`) + `scripts/lib/build-env.mjs`: resolve `SUPABASE_URL` / `PUBLIC_SUPABASE_URL` / `SUPABASE_SESSION_POOL_URL` / `DATABASE_URL` with process.env winning, then `.env.local`, then `.env`; extract the project ref; refuse (exit 1, no key values printed) when the resolved project is production `vluuyfwxyeswwrvdwoiw`, when the keys disagree, or when no ref exists. Success prints only mode/ref/keys.
- `package.json`: `prebuild` guard; `build:test` = `node scripts/prepare-test-build.mjs`; `build:production` = `node scripts/build-production.mjs`; `test` = `npm run check && npm run build:test && node scripts/verify-dist.mjs`; `test:e2e:api` and `test:e2e:signup` now prepare the test build first.
- `prepare-test-build.mjs` rewritten: reads `.env.test.local`, refuses missing/mixed/production refs, wipes `dist`, builds with `node node_modules/astro/astro.js` (no shell), writes and verifies `dist/.build-env.json` as `test/<ref>`.
- `build-production.mjs`: requires `ALLOW_PRODUCTION_BUILD=1` and a consistent production resolution, wipes `dist`, builds, writes/verifies a production marker.
- The compiled server reads Supabase config at request time, so `dist` cannot be fingerprinted by ref; `dist` is wiped per build and the marker records the environment.

### Pre-commit guard
- The disabled hook (`pre-commit.disabled-phase1-closure`) was a blanket blocker installed during the Round 61 integrity closure. It had no condition, so it blocked the verified Round 69 commit even though that closure was long complete. That is why the Round 69 commit was blocked.
- Replaced with `.git/hooks/pre-commit` enforcing durable rules: forward-only migrations (modify/delete of an existing `supabase/migrations/*` blocked — deletions included via `--diff-filter=ACDMR`), the parked PII CSV blocked, env files blocked. `--no-verify` remains the deliberate bypass. Disabled copy retained for rollback.
- Tested in a throwaway repository: 8/8 (3 allowed, 5 blocked: modified migration, deleted migration, PII CSV, `.env.local`, `.env.test.local`).

### Untracked files
- `0090_phase3_shared_order_schema.sql` — **required**, not a superseded draft: it is the only DDL for `orders.origin`, nullable `quote_id`/`quote_version_id` with the quote-origin CHECK, `orders.parent_order_id`, and nullable `order_items.quote_version_item_id`. 0095 has no DDL and depends on those columns; a fresh DB applying only tracked migrations would fail at 0095. Recommended: commit with 0095. Not staged.
- `docs/legacy-verification-review-2026-12-28.csv` — **parked**: private 300-account review export with owner email/phone/address/notes, generated by `scripts/regenerate-legacy-inventory.mjs`, not read by the app. Keep untracked; the hook blocks it. Not staged/deleted/modified.

### Verification (real output)
- `npm run build` with `.env.local` (production): refused, exit 1, no compile.
- Mixed test REST + production `DATABASE_URL`: refused (mismatch).
- `npm run build:production` without opt-in: refused. With opt-in and production refs: built, marker `production/vluuyfwxyeswwrvdwoiw`. With consistent test refs and opt-in: refused (not production).
- `npm run build:test`: built, marker `test/jzmfoirxibdlziiqsibt`.
- `npm run test`: check 0/0 (77 hints) + test build + `verify-dist` all PASS, exit 0.
- `npm run test:e2e:prepared`: quote-accept 41/41, order-quote 11/11, direct-repeat 14/14, phase23 25/25, exit 0.
- Hook suite: 8/8.

### Git / safety — resolved in Round 71
- `5ee002a` (which included `.tmp-hooktest.sh` and a nested-repo gitlink) was replaced by `b921cf9` and `ad0d51f` by `96ce391` in the Round 71 rewrite; the temp paths are gone from all history and the CSV is purged. `origin/main` unchanged.
- Production build was exercised and `dist` restored to a test build (marker `test/jzmfoirxibdlziiqsibt`).
- No commit/push/deploy by this work; production project not written to.

## Round 71 — Local history cleanup, private CSV purge, closure (completed locally; no push/deploy)

### History inspection (before rewriting)
- Local `main` was 3 commits ahead of `origin/main` (`42b0467`): `070a5c5`, `ad0d51f`, `5ee002a`.
- `ad0d51f` and `5ee002a` were contained in no remote branch or tag; `origin/feat/quote-api` (`856cfb9`) did not contain them. `origin/main` remained `42b0467`. Nothing was shared, so a local rewrite was safe and no force-push was needed.
- Backups outside the repository: `C:/Users/moizjmj/meridian-private-backup/2026-12-29/repo-all.bundle` (complete history, `git bundle verify` passed) and a copy of the CSV.

### Rewrite
- `96ce391` replaces `ad0d51f`: contains only `supabase/migrations/0090_phase3_shared_order_schema.sql`; the message was reworded to drop the CSV reference; author, committer and dates preserved.
- `b921cf9` replaces `5ee002a`: build scripts and `package.json` only; `.tmp-hooktest.sh` and the `.tmp-hooktest/repo` gitlink removed; author/dates preserved.
- `070a5c5` and `42b0467` unchanged. Rewrite HEAD `b921cf9` (3 ahead of `origin/main`); the Round 71 documentation commit is its child.

### CSV purge
- The CSV exists in no commit, tag, remote ref or reachable object — verified before and after `git reflog expire --expire=now --all` and `git gc --prune=now`; no unreachable objects remain.
- The working-tree copy was deleted after the private backup. `.gitignore` now ignores `docs/legacy-verification-review-*.csv`, and the pre-commit hook blocks re-adding it.

### 0090 preserved
- `96ce391` contains the migration unchanged. It is the only DDL for `orders.origin`, nullable `quote_id`/`quote_version_id` with the quote-origin CHECK, `orders.parent_order_id`, and nullable `order_items.quote_version_item_id`; 0095 (in `b921cf9`) has no DDL and depends on those columns. Numeric order 0090 < 0091–0095 is correct; documented in `docs/build-environments.md`. Not modified, duplicated or removed.

### Docs / integrity / tests
- `PROJECT_STATE.md` and `docs/activity-log.md` finalized (this round); `docs/build-environments.md` included; `.gitignore` safeguard added.
- Hook retested after the rewrite: 8/8 (3 allowed, 5 blocked).
- `npm run build` blocked on the production ref; `npm run build:test` builds and marks `test/jzmfoirxibdlziiqsibt`; `npm run test` check 0/0 + test build + `verify-dist` PASS.
- `npm run test:e2e:prepared`: 41/41, 11/11, 14/14, 25/25 (91 assertions). `npm run test:production:journey`: 120/120.
- `signup-e2e` not run: external email rate limit. Recorded as outstanding; recommend a controlled test-project solution (email capture/mailbox bypass in the test project) rather than retries.

### Git / safety
- No push, no deploy, no production Supabase access. `origin/main` unchanged at `42b0467`. The cleanup commit is local only.

## Round 72 — Customer signup E2E closure (implemented and verified locally; no push/deploy)

**Problem**: `npm run test:e2e:signup` could not complete the lifecycle. The test project's mail sender is rate-limited (429 `over_email_send_rate_limit`), and the old suite retried the same address up to 6× (12 s) — repeated attempts against the rate-limited service — and never confirmed mail or logged in.

**Controlled test mailbox** (`tests/lib/test-mailbox.mjs`): users are created through the Admin API without sending mail (`email_confirm: false`), then confirmed by completing the real confirmation-link flow — Admin `generateLink({ type: 'signup' })` → GET the action link (303) → session token exchange. That exercises Supabase's actual token verification and session issuance without delivered email. The public signup endpoint is still called directly. No production project access; no auth configuration was weakened.

**Suite rewrite** (`tests/signup-e2e.test.mjs`, 49 assertions): request validation (400 cases, password length boundary), registration (public route when the rate limit allows, otherwise the same provisioning RPC), provisioning records (profile `identity_kind = customer`, account, owner membership, identity signals, provisional identity group, no automatic trial), confirmation (real token flow; unconfirmed control cannot sign in), login/session (app login sets cookies, `/portal/` 200 renders the account, `/admin/` redirects a customer, anonymous `/portal/` redirects to `/login/`, wrong password 401), RLS isolation (own visible; other profile/account/memberships not visible in both directions), duplicate email (400, no second user/account), duplicate business-name hold (202 with no account/owner/one group when the rate limit allows; 429 note otherwise), failure/recovery (invalid email 400, deleted unconfirmed user cleaned up), and role assignment. At most one public attempt per case, no 429 retry loop, and per-run cleanup of users/accounts (verified 0 leftover TAG accounts).

**Genuine defect fixed**: Supabase returns an identity-less stub (new id, empty `identities`, no session) for an already-registered address under enumeration protection. The old route treated it as a new user, called the RPC with that id (`auth user not found`) and returned 500. `handleCustomerSignup` now rejects an identity-less stub (or an email mismatch) with 400 before provisioning; a missing `identities` field in mocks/older responses is not treated as a stub, so unit and phase2 mocks still pass. Covered by the E2E duplicate-email assertion.

**Results**: signup E2E 49/49; `test:phase2:signup` 15/15; `test:signup:rpc:security` 12/12; `test:signup:hold` 27/27; `test:signup:unit` 0 failures; `test:production:journey` 120/120; `npm run check` 0 errors/0 warnings; `npm run test` build + verify-dist pass. `test:e2e:api` remains 64/8 — pre-existing and unrelated (verified identical with the guard stashed): notifications 500 and business-verification 403 from test-DB fixture state.

**Outstanding**: the public route's happy path is exercised only when the project's mail rate limit allows; otherwise the suite uses the same provisioning RPC and records it. The three product decisions (legacy grandfathering, Direct/Repeat entry point, admin inventory review) are reviewed separately with recommendations; no business rules were invented.

## Round 73 — Customer ordering eligibility and repeat orders (Phase 1 partial; Phase 2 report delivered; Phase 3 not started)

**Phase 1A — deterministic public signup sequence (done, verified).**
New `tests/signup-endpoint-di.test.mjs`, run via `npm run test:signup:endpoint` (3/3 pass). It uses the existing DI seam in `src/lib/customer-signup.ts`: the `auth.signUp` stub creates the Auth user through the Admin API with `email_confirm: false` (no mail — the test project is rate-limited), and the real provisioning RPC runs. Covered: handler -> Auth user -> `create_customer_account_at_signup` -> 201 with account/owner membership/signals/group; invalid body 400 with no user; provisioning failure 500 with Auth-user cleanup (no orphan). This makes the successful public signup sequence deterministic without email delivery or weakening auth; the real HTTP endpoint and confirmation-link E2E remain in `test:e2e:signup`.

**Phase 1B — API E2E complete (72/72, two consecutive runs).**
The remaining failures were: (1) the notifications GET hit SQLSTATE 57014 (statement timeout) because the planner chose a seq scan under the OR of the two permissive SELECT policies (`recipient_profile_id = auth.uid()` and `is_admin()`); (2) the `quote.accepted` audit event was missing because 0095's `accept_quote` delegates to `private.create_order_internal`, which logs `order.created` but not the acceptance event. Fixes: 0096 redefines `accept_quote` to insert the `quote.accepted` activity event on the quote_request in the same transaction as the order; the notifications route now also passes an explicit `recipient_profile_id = user.id` equality (RLS still scopes the query; the constant lets the planner use the new index). 0097 adds the `(recipient_profile_id, created_at desc)` index. Verified: api-e2e 72/72 on two consecutive isolated runs. Notifications GET returns 200 with the caller's own rows only; the audit assertion passes with entity_type `quote_request` and entity_id = the quote request id.

**Phase 1B — API E2E fixture isolation (historical: 69/72 before the fixes above).**
Root cause of 6 of the 8 failures: the fixture created accounts with `create_customer_account`, which leaves business verification pending, so quote accept 403'd. The test now verifies both accounts with an authenticated admin session (`admin_set_business_verification` requires `auth.uid()`; the service-role client gets "authentication required"). This fixed the verification/order/accept failures. Remaining 3: `GET /api/notifications` 500 (x2 assertions) and `audit quote.accepted`. The notifications route returns a generic 500 without logging the DB error, and the audit assertion looks for `quote.accepted` on the quote-request entity while the accept path may log a different entity/action — not yet diagnosed/fixed. The fixture change is uncommitted; the suite is not green, so no green-claim commit was made for it.
Note: `.env.local` points at the production project, but all DB-mutating tests use `tests/lib/env.mjs`, which prefers `.env.test.local` and rejects the production ref; api-e2e therefore ran against the test project (the stale header comment saying `.env.local` is inaccurate).

**Phase 2 — legacy eligibility classification (report delivered, no activation/mutation).**
`docs/legacy-eligibility-classification.md` (aggregate-only, no PII) analyzes the private CSV:
- 300 accounts (not 279), 186 with orders (not 184), 175 provisional with orders (not 173), 29 without an identity group (not 27). The brief's 184 matches only the `no_record`-with-orders subset.
- Classification: 251 `EXCL-T` (83.7%), 49 `REV-A` (16.3%), 0 `ELIG-G`, 0 `UNK`.
- All 186 order-bearing accounts are 177 `test_created` or 9 `uncertain`; every row has `test_created`/`uncertain` provenance and `no_record` (289) or `pending` (11) verification — no verified/legacy provenance.
- Overlap: the 29 no-identity accounts are all `uncertain` and a subset of the 49 `REV-A`; 9 have one order, 20 none; 32 no-email = 29 no-identity + 3 with a group; 26 no-business-name is a subset of the 29; the 4 confirmed groups are 3 test_created + 1 uncertain.
- Data-quality: the extract looks like a synthetic/test fixture — all accounts created 25–28 Dec 2026, no decision/event/material-change history, empty `events_json`, no cutoff/legacy flag, no orders table. The zero-eligible result is an evidence gap, not proof that no legitimate customers exist.
- Recommendation: do not activate grandfathering or modify records; reconcile the export/brief counts; obtain an owner-approved cutoff and evidence standard; dry-run classification; queue the 49 for Admin review; keep the 251 test-scoped accounts out. No records were changed; no Supabase/project was accessed.

**Phase 3 — Direct/Repeat/Replacement entry points (not started).**
The RPCs already exist and are tested: `create_direct_order`, `create_repeat_order` (idempotency, lineage, tampering, cross-account), and `create_replacement_order` (authorized admin/manager only, no-charge, `order_relationships`, reason/authorized_by). The remaining work is customer-facing entry points (repeat-order API/portal page; replacement request with authorization) plus E2E for idempotency/lineage/no-charge restrictions, and the eligibility gate only after the owner approves the policy.

**Git / safety**: no push, deploy, or production Supabase access; the classification worker had no DB/Supabase access. Working tree contains the Phase 1A test, the api-e2e fixture fix (suite 69/72, not green), the report, and these docs.

**Phase 3 — Customer repeat ordering (implemented, verified 21/21).**
Added the customer-facing repeat entry point on top of the existing `create_repeat_order` → `private.create_order_internal` path (no new order-creation system):
- `src/pages/api/orders/[id]/repeat.ts` — POST; authenticates, verifies the source order is visible to the caller, requires an idempotency key, and calls `create_repeat_order(parent, null, key)` with the user's session (normal pricing, parent lineage, independent order/status, idempotent replay). Returns 400/403/404/409/500 by RPC code.
- `src/pages/portal/orders/index.astro` — lists the signed-in customer's orders (RLS-scoped) with an "Order again" action that submits the repeat and shows the new order id/status.
- `tests/repeat-order-e2e.test.mjs` (script `npm run test:e2e:repeat`) — 21 assertions, 0 failures: valid repeat (new id, parent_order_id, origin 'repeat', normal total), item quantity/price reuse, idempotency (same key → single order, idempotent), cross-customer rejection, invalid parent 404, missing key 400, original order unmodified, and the quote-first setup unchanged.

Known limitation recorded (not hidden): the repeat order's `order_items.quote_version_item_id` is null — order-level parent lineage and item quantities/prices are correct, but the new item rows do not carry the original quote-version item reference. This needs an owner decision/fix (whether item-level quote-version lineage is required) before it is claimed as complete.

Not started: Replacement Ordering (separate checkpoint), grandfathering (inactive), and a fresh-database 0090–0097 migration rehearsal.

**Repeat Ordering verification checkpoint (verification/fix commit; a448ede preserved).**
- Item-level lineage investigation: `order_items.quote_version_item_id` is intentionally nullable for Direct/Repeat lines (0090/0091 drop NOT NULL) and a CHECK pairs `quote_version_item_id IS NULL` with `pricing_basis_id IS NOT NULL` (the customer price arrangement). So the repeat order's null value is the intended design for price-arranged repeat lines; it is NOT a defect to auto-fill. Recommendation: keep it null; use `orders.parent_order_id` for order-level lineage; if item-to-item traceability becomes a requirement, add a dedicated `source_order_item_id` rather than overloading the quote reference. No schema change made.
- 0096 acceptance atomicity/duplicates: added to the repeat E2E — one `quote.accepted` event after the first accept; repeated accept is idempotent and adds no duplicate event; a failed acceptance (unsent quote) returns 409 and leaves no order and no `quote.accepted` event.
- 0097 notification isolation: covered by api-e2e (a customer sees only their own notifications; 72/72); the composite index (0097) is in place.
- Portal build fix: the repeat page's optional-chaining assignment (`result?.textContent = …`) was invalid JS and broke the production build; replaced with guarded assignments. The page now builds.
- Regression: repeat E2E 28/28, api-e2e 72/72, production journey 120/120, signup endpoint 3/3.
- Not done in this checkpoint: fresh-DB rehearsal of migrations 0090–0097 (blocked: no docker/local Supabase and no second disposable project; production must not be used — reported as an environmental blocker, not claimed verified); portal browser verification (needs a seeded server/session browser run, not attempted here); Replacement Ordering and grandfathering remain untouched.

**Repeat Ordering browser/migration verification status (round continuation; no code changes).**
- Portal browser verification: attempted with a seeded customer (account + verified + price arrangement + direct order OR-0872) and the real Astro server, but not completed. Blockers encountered: the standalone server needed the test Supabase env loaded (a manual start without it returned 500 "project's URL and Key are required"); after fixing that, the anonymous /portal/orders request returned 500 instead of a login redirect, and the browser automation hit connectivity/ref instability. The logged-in flow itself is covered by the API/E2E (28/28), but the UI-level browser checks (desktop/mobile, double-click, retry with the same idempotency key, unauthorized access, missing-pricing feedback) remain NOT verified. Do not claim browser verification.
- Fresh migration rehearsal 0090–0097: still blocked. No Docker/local Supabase (`supabase status` empty, docker absent); a dedicated disposable non-production Supabase project would require authorization and is not created. Not claimed.
- Regressions re-run this round: repeat E2E 28/28, api-e2e 72/72, production journey 120/120, signup endpoint 3/3.
- Temp browser seed/server scripts removed; no repo code changes this round.

## Round 74 — Customer-facing replacement ordering (implemented; no push/deploy/production)

Repeat Ordering was closed in this round at 30/30 E2E, with the idempotency-vs-intentional-new-repeat distinction fixed.

- Inspected the existing `create_replacement_order(original_order_id, reason, actor)` RPC (0030/0031/0033): SECURITY DEFINER, zero-charge, copies the quote version, writes `order_relationships` (full_replacement + reason + authorized_by) and `order.replacement_created` audit. No replacement-request/approval layer existed, so one was added rather than a parallel creation system.
- `0100_replacement_requests.sql`: `replacement_requests` (reason ≥ 5 chars; status pending/approved/rejected/cancelled; one pending per account+parent; idempotent per requester), RLS (customer own accounts; staff Admin/active-manager assigned), `request_replacement` (customer-only via `auth.uid()`; validates parent ownership, items, reason, duplicate pending, idempotency; creates PENDING only, no order), `decide_replacement_request` (staff-only via admin or active-manager assignment; approve calls the existing `create_replacement_order` for the zero-charge order + lineage + audit; reject sets rejected; idempotent re-approve; no customer self-approval).
- `0101_fix_replacement_decide_actor.sql`: `decide_replacement_request` derives the actor from `auth.uid()` (not a caller-supplied actor) and drops the 3-arg version, so a customer cannot approve their own request or spoof a staff actor.
- Interfaces: customer `/portal/replacements` (order + reason form → `/api/replacements/request`) and `/api/replacements/request`; manager `/manager/replacements` + `/api/manager/replacements` (list pending, approve/reject → decide RPC). Customer cannot approve; staff scope is enforced by RLS + the RPC.
- E2E: `tests/replacement-order-e2e.test.mjs` 19/19 (RPC-level: valid pending/no order, missing reason, invalid parent, cross-customer, request idempotency, duplicate pending, customer self-approve denied, unauthorized staff denied, manager reject/no order, approve → exactly one zero-charge replacement with parent lineage/reason/authorizer + audit, re-approve idempotent, request idempotency after decision) and `tests/replacement-api-e2e.test.mjs` 13/13 (HTTP: anon 401, request 201/400/404, customer decide 403, manager list/approve, zero-charge, lineage, re-approve idempotent, both pages 200).
- Regressions: repeat 30/30, api-e2e 72/72, production-journey 120/120, signup DI 3/3, portal-auth 9/9; `npm run check` 0 errors/0 warnings; test build Complete. Temp `.tmp-apply.mjs` cleaned.
- Blockers unchanged, not claimed: fresh 0090–0097 rehearsal (no Docker/disposable DB) and the new 0100–0101 chain through a genuinely fresh isolated database. No push/deploy/production access.

## Round 75 — Test-fixture closure + workflow-event restore (implemented; verified; no commit/push/deploy)

Closed the outstanding G0.1 matrix failures in the Ubuntu worktree (branch ubuntu-round74, HEAD 26188b1) by fixing fixtures/test-DB state, not the authorization gate.

- `test:rls` — fixture `quote_request_interactions` inserts were missing the required `account_id` (and `chain()` did not return the account id), causing a null-result TypeError. Fixture restored (`account_id: B.acc`, `acc: accountId`); suite 32/0.
- `test:workflow` — two causes: (a) the fixture accepted a quote on a 'pending' account, blocked by the 0084 business-verification gate; fixed by establishing a verified customer through the existing `admin_set_business_verification` admin RPC before acceptance (gate intact, no bypass). (b) forward-only `0102_restore_quote_converted_workflow_event.sql` restores the `quote.converted_to_order` workflow_event that the 0091/0095/0096 refactor had dropped (0039 logged it; 0096 restored only the `quote.accepted` activity_event). Applied 0102 to the test DB (committed in HEAD 5223915 but not previously applied). Suite 37/0.
- `test:auth:audit` and `test:quote:immutability` — same unverified-account fixture gap; added admin verification to their fixtures. 21/0 and 24/0.
- Installed the missing `pg` node_modules in the Ubuntu worktree (already a package.json dependency).
- Full matrix (run standalone; chained E2E runs pollute the shared test DB): rls 32/0, workflow 37/0, quote:accept 41/0, production:journey 120/0, e2e:api 72/0 (standalone), e2e:repeat 30/0, direct-repeat 14/0, phase21:verification 20/0, auth:audit 21/0, quote:immutability 24/0, security:no-rls-tables 28/0, security:identity-group-members 15/0, manager 14/0+22/0, phase1:integrity82 11/11, phase1:authz 28/28, signup:hold 27/0, e2e:signup 51/0, order-replacement 12/12, replacement-api-e2e 13/0, replacement-order-e2e 19/0. `npm run check` 0 errors/0 warnings (83 hints); test build Complete.
- `test:ledger` has no script in this tree (a Windows/G0.3 addition); not a failure.
- Uncommitted working changes: the two fixture-verification edits (rpc-auth-audit.test.mjs, quote-immutability.test.mjs). 0102 is already in HEAD (5223915). Zone.Identifier entries are Windows metadata artifacts (not committed).

Blockers unchanged, not claimed: fresh 0090–0101 migration rehearsal (no Docker/disposable DB); production drift 0065–0101 not applied; Railway deploy gated on migration reconciliation + a verified backup/PITR (neither done). No commit/push/deploy/production access pending owner review.

## Next

1. Owner review of the Round 75 fixture closures; apply 0102 through the normal chain on any fresh DB.
2. Arrange the isolated-DB migration rehearsal for 0090–0101 when infrastructure or authorization is available.
3. Owner decision on legacy grandfathering, then wire `can_create_order` into `accept_quote`/direct/repeat creation with the replacement exception (still not implemented for legacy records).
4. Wire the customer-facing Direct order entry point (or document quote-first as the only path); rerun `signup-e2e` only after the mail rate-limit window clears or via a controlled test-project email-capture setup.
5. Build with `npm run build:test`; never deploy a test build. Production builds require `ALLOW_PRODUCTION_BUILD=1 npm run build:production` and separate deployment authorization. Railway deploy only after migration reconciliation + a verified backup/PITR.

## G0.3 — Migration ledger guard and hardening (integrated; test/dev only)

- Added scripts/ledger-check.mjs with fail-closed init, dry-run and record operations. It rejects duplicate versions, missing ledger files, filename/checksum drift and ledger read failures. It does not infer historical applied state or backfill the ledger.
- Added tests/ledger-guard.test.mjs and the test:ledger package script. The test is designed to restore the ledger to its original rows.
- Added 0103_secure_migrations_ledger.sql to enable RLS and revoke client-role access to the control table. It is numbered 0103 because Ubuntu already owns 0102_restore_quote_converted_workflow_event.sql. The Windows 0102 filename must not be restored or duplicated.
- Read-only verification of the isolated test project found the ledger table present with RLS enabled, client SELECT/INSERT denied, and zero ledger rows. Supabase schema_migrations has no 0102/0103 record. Windows-side notes say the security SQL was applied under its former 0102 filename; no SQL was rerun during convergence. The canonical 0103 file is for fresh environments after history reconciliation.
- The custom ledger remains intentionally empty until per-version migration history is verified. Production migration history and production access remain out of scope.

## Where things live

- This file: current local snapshot.
- `docs/activity-log.md`: dated rounds and detailed history.
- `docs/build-environments.md`: build commands, production guard, hook rules, untracked-file decisions.
- `docs/proof-sample-flow-scope.md`: proof/sample implementation scope.
- Cognee `meridian_stitchworks`: 2026-12-28 project-state entry and memory operating routine (recall index).
- Git: commits/pushes are the user's; the agent leaves changes uncommitted unless explicitly authorized.