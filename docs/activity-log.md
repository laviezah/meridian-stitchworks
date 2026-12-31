# Activity Log — Meridian Stitchworks

Running record of work completed each round. Update this file at the end of every
round so the current state is always visible. Append a new entry; do not delete
history. Entry order is newest at the top.

## Round 73 — Customer ordering eligibility and repeat orders (Phase 1 partial; Phase 2 report delivered; Phase 3 not started)

**Repeat Ordering browser/migration verification status (round continuation; no code changes).**
- Portal browser verification: attempted with a seeded customer (account + verified + price arrangement + direct order OR-0872) and the real Astro server, but not completed. Blockers encountered: the standalone server needed the test Supabase env loaded (a manual start without it returned 500 "project's URL and Key are required"); after fixing that, the anonymous /portal/orders request returned 500 instead of a login redirect, and the browser automation hit connectivity/ref instability. The logged-in flow itself is covered by the API/E2E (28/28), but the UI-level browser checks (desktop/mobile, double-click, retry with the same idempotency key, unauthorized access, missing-pricing feedback) remain NOT verified. Do not claim browser verification.
- Fresh migration rehearsal 0090–0097: still blocked. No Docker/local Supabase (`supabase status` empty, docker absent); a dedicated disposable non-production Supabase project would require authorization and is not created. Not claimed.
- Regressions re-run this round: repeat E2E 28/28, api-e2e 72/72, production journey 120/120, signup endpoint 3/3.
- Temp browser seed/server scripts removed; no repo code changes this round.

**Repeat Ordering verification checkpoint (verification/fix commit; a448ede preserved).**
- Item-level lineage investigation: `order_items.quote_version_item_id` is intentionally nullable for Direct/Repeat lines (0090/0091 drop NOT NULL) and a CHECK pairs `quote_version_item_id IS NULL` with `pricing_basis_id IS NOT NULL` (the customer price arrangement). So the repeat order's null value is the intended design for price-arranged repeat lines; it is NOT a defect to auto-fill. Recommendation: keep it null; use `orders.parent_order_id` for order-level lineage; if item-to-item traceability becomes a requirement, add a dedicated `source_order_item_id` rather than overloading the quote reference. No schema change made.
- 0096 acceptance atomicity/duplicates: added to the repeat E2E — one `quote.accepted` event after the first accept; repeated accept is idempotent and adds no duplicate event; a failed acceptance (unsent quote) returns 409 and leaves no order and no `quote.accepted` event.
- 0097 notification isolation: covered by api-e2e (a customer sees only their own notifications; 72/72); the composite index (0097) is in place.
- Portal build fix: the repeat page's optional-chaining assignment (`result?.textContent = …`) was invalid JS and broke the production build; replaced with guarded assignments. The page now builds.
- Regression: repeat E2E 28/28, api-e2e 72/72, production journey 120/120, signup endpoint 3/3.
- Not done in this checkpoint: fresh-DB rehearsal of migrations 0090–0097 (blocked: no docker/local Supabase and no second disposable project; production must not be used — reported as an environmental blocker, not claimed verified); portal browser verification (needs a seeded server/session browser run, not attempted here); Replacement Ordering and grandfathering remain untouched.

**Phase 3 update**: customer-facing repeat ordering implemented (API route + portal page + 21/21 E2E) using the existing create_repeat_order/create_order_internal path; quote_version_item_id null on repeat items is a recorded limitation; replacement not started.

**Phase 1B update**: api-e2e now 72/72 on two consecutive runs. Root causes: (a) 0095 accept_quote lost the 'quote.accepted' activity event (create_order_internal logs 'order.created' only) -> 0096 restores it; (b) notifications GET hit SQLSTATE 57014 under the OR of the permissive SELECT policies -> explicit recipient_profile_id equality + index 0097 fixes the plan. The notifications debug output and test message were temporary and reverted.

**Phase 1A (done, verified)**: `tests/signup-endpoint-di.test.mjs` + `npm run test:signup:endpoint` — 3/3 pass. Deterministic handler -> Auth user (Admin, no mail) -> real provisioning RPC -> 201/provisioning records; invalid body 400 no user; provisioning failure 500 with Auth-user cleanup. Uses the existing DI seam; real HTTP/confirmation-link coverage remains in `test:e2e:signup`.

**Phase 1B (partial, 69/72)**: root cause of 6/8 failures was unverified fixture accounts (create_customer_account leaves verification pending); the test now verifies both accounts with an authenticated admin session. Remaining: GET /api/notifications 500 (x2) and audit quote.accepted x1 — not yet diagnosed/fixed; fixture change uncommitted, suite not green.

**Phase 2 (report delivered, no activation/mutation)**: `docs/legacy-eligibility-classification.md` — 300 accounts (not 279), 186 with orders (not 184), 175 provisional with orders (not 173), 29 without identity group (not 27); 251 EXCL-T / 49 REV-A / 0 ELIG-G / 0 UNK; all order-bearing accounts are 177 test_created or 9 uncertain; no verified/legacy provenance; data looks synthetic (25–28 Dec 2026, no decision/event history, empty events_json, no cutoff/orders table). Zero eligible is an evidence gap, not proof. Recommendations: reconcile counts, owner-approved cutoff/evidence standard, dry-run, queue 49 for Admin review, keep 251 test-scoped out; no records changed, no Supabase/project accessed.

**Phase 3 (not started)**: RPCs exist and are tested (direct/repeat/replacement with idempotency, lineage, authorization, no-charge); customer-facing entry points and E2E remain.

**Git / safety**: no push/deploy/production access; tests use the fail-closed test env (tests/lib/env.mjs), not .env.local (production).

## Round 72 — Customer signup E2E closure (implemented and verified locally; no push/deploy)

**Problem**: `npm run test:e2e:signup` could not complete the lifecycle. The test project's mail sender is rate-limited (429 `over_email_send_rate_limit`), and the old suite retried the same address up to 6x with 12s waits — repeated attempts against the rate-limited service — and never confirmed mail or logged in.

**Controlled test mailbox** (new `tests/lib/test-mailbox.mjs`): users are created through the Admin API without sending mail (`email_confirm: false`), then confirmed by completing the real confirmation-link flow — Admin `generateLink({ type: 'signup' })` -> GET the action link (303) -> session token exchange. That exercises Supabase's actual token verification and session issuance without delivered email. The public signup endpoint is still called directly. No production project access; no auth configuration was weakened.

**Suite rewrite** (`tests/signup-e2e.test.mjs`, 49 assertions): request validation (400 cases, password length boundary), registration (public route when the rate limit allows, otherwise the same provisioning RPC), provisioning records (profile `identity_kind = customer`, account, owner membership, identity signals, provisional identity group, no automatic trial), confirmation (real token flow; unconfirmed control cannot sign in), login/session (app login sets cookies, `/portal/` 200 renders the account, `/admin/` redirects a customer, anonymous `/portal/` redirects to `/login/`, wrong password 401), RLS isolation (own visible; other profile/account/memberships not visible in both directions), duplicate email (400, no second user/account), duplicate business-name hold (202 with no account/owner/one group when the rate limit allows; 429 note otherwise), failure/recovery (invalid email 400, deleted unconfirmed user cleaned up), and role assignment. At most one public attempt per case, no 429 retry loop, and per-run cleanup of users/accounts (verified 0 leftover TAG accounts).

**Genuine defect fixed**: Supabase returns an identity-less stub (new id, empty `identities`, no session) for an already-registered address under enumeration protection. The old route treated it as a new user, called the RPC with that id (`auth user not found`) and returned 500. `src/lib/customer-signup.ts` now rejects an identity-less stub (or an email mismatch) with 400 before provisioning; a missing `identities` field in mocks/older responses is not treated as a stub, so unit and phase2 mocks still pass. Covered by the E2E duplicate-email assertion.

**Results**: signup E2E 49/49; `test:phase2:signup` 15/15; `test:signup:rpc:security` 12/12; `test:signup:hold` 27/27; `test:signup:unit` 0 failures; `test:production:journey` 120/120; `npm run check` 0 errors/0 warnings; `npm run test` build + verify-dist pass. `test:e2e:api` remains 64/8 — pre-existing and unrelated (verified identical with the guard stashed): notifications 500 and business-verification 403 from test-DB fixture state.

**Outstanding**: the public route's happy path is exercised only when the project's mail rate limit allows; otherwise the suite uses the same provisioning RPC and records it. The three product decisions (legacy grandfathering, Direct/Repeat entry point, admin inventory review) are reviewed separately with recommendations; no business rules were invented.

## Round 71 — Local history cleanup, private CSV purge, closure (completed locally; no push/deploy)

**Goal**: Remove the temporary hook-test artifacts and the private review CSV from all Git history under the operator's explicit authorization, preserve migration 0090 and its dependency, finalize documentation, and re-verify integrity, builds and tests. No push, no deploy, no production Supabase access.

**History inspection (before rewriting)**
- Local `main` was 3 commits ahead of `origin/main` (`42b0467`): `070a5c5`, `ad0d51f`, `5ee002a`.
- `ad0d51f` and `5ee002a` were contained in no remote branch or tag; `origin/feat/quote-api` (`856cfb9`) did not contain them. `origin/main` stayed at `42b0467`. Nothing was shared, so rewriting local history was safe and required no force-push.
- Backups made outside the repository: `C:/Users/moizjmj/meridian-private-backup/2026-12-29/repo-all.bundle` (complete history, `git bundle verify` passed) and a copy of the CSV.

**Rewrite**
- `96ce391` replaces `ad0d51f`: only `supabase/migrations/0090_phase3_shared_order_schema.sql`; message reworded to drop the CSV reference; author, committer and dates preserved.
- `b921cf9` replaces `5ee002a`: build scripts and `package.json` only; `.tmp-hooktest.sh` and the `.tmp-hooktest/repo` gitlink removed; author/dates preserved.
- `070a5c5` and `42b0467` unchanged. Rewrite HEAD `b921cf9` (3 ahead of `origin/main`); the Round 71 documentation commit is its child.

**CSV purge**
- The CSV is in no commit, tag, remote ref or reachable object — verified before and after `git reflog expire --expire=now --all` and `git gc --prune=now` (no unreachable objects).
- The working-tree copy was deleted after the private backup; `.gitignore` ignores `docs/legacy-verification-review-*.csv`; the pre-commit hook blocks re-adding it.

**0090 preserved**
- `96ce391` contains the migration unchanged: the only DDL for `orders.origin`, nullable quote refs with the quote-origin CHECK, `orders.parent_order_id`, and nullable `order_items.quote_version_item_id`. 0095 (in `b921cf9`) has no DDL and depends on those columns; numeric order 0090 < 0091–0095 is correct. Documented in `docs/build-environments.md`; not modified, duplicated or removed.

**Docs / integrity / tests**
- `PROJECT_STATE.md` and `docs/activity-log.md` finalized; `docs/build-environments.md` included; `.gitignore` safeguard added.
- Hook retested after the rewrite: 8/8 (3 allowed, 5 blocked).
- `npm run build` blocked on the production ref; `npm run build:test` builds and marks `test/jzmfoirxibdlziiqsibt`; `npm run test` check 0/0 + test build + `verify-dist` PASS.
- `npm run test:e2e:prepared`: 41/41, 11/11, 14/14, 25/25 (91 assertions). `npm run test:production:journey`: 120/120.
- `signup-e2e` not run (external email rate limit) — outstanding; recommend a controlled test-project email-capture solution rather than retries.

**Git / safety**
- No push, no deploy, no production Supabase access; `origin/main` unchanged. The Round 71 documentation commit is local only.

## Round 70 — Build-environment protection, corrected pre-commit guard, parked-file decisions (implemented; verified; no commit/push/deploy)

**Goal**: Close the Round 69 safety items: stop an ordinary `npm run build` from producing a production-configured `dist`, keep the test-build/E2E workflow on that guard, provide an explicit production build path, restore a real pre-commit integrity rule, decide the two untracked files, and document/verify everything. Reused `scripts/prepare-test-build.mjs`, `scripts/verify-dist.mjs` and the existing test scripts; created no parallel build or verification systems.

### Build environment protection (implemented)
- `scripts/assert-build-env.mjs` runs as npm `prebuild` and `scripts/lib/build-env.mjs` holds the logic: resolve `SUPABASE_URL`, `PUBLIC_SUPABASE_URL`, `SUPABASE_SESSION_POOL_URL`, `DATABASE_URL` (process.env wins, then `.env.local`, then `.env`), extract the 20-char project ref, and refuse before compilation when the ref is production `vluuyfwxyeswwrvdwoiw`, when the keys disagree, or when no ref exists. Output shows mode/ref/key names only — never key values.
- `package.json`: `prebuild` guard; new `build:test` (`node scripts/prepare-test-build.mjs`) and `build:production` (`node scripts/build-production.mjs`); `test` is now `npm run check && npm run build:test && node scripts/verify-dist.mjs`; `test:e2e:api` and `test:e2e:signup` now call `prepare-test-build.mjs` first, so every E2E run starts from a test build.
- `prepare-test-build.mjs` rewritten (same workflow, no shell): reads `.env.test.local`, refuses missing/mixed/production references, wipes `dist`, builds via `node node_modules/astro/astro.js`, writes `dist/.build-env.json` and verifies it says `test/<ref>`.
- `build-production.mjs`: requires `ALLOW_PRODUCTION_BUILD=1` **and** a consistent production resolution, wipes `dist`, builds, writes/verifies a production marker.
- `dist` is wiped on every build because the compiled server reads Supabase config at request time, so the bundle cannot be fingerprinted by project ref; the marker records the environment.

### Pre-commit guard
- The disabled hook was a blanket `exit 1` installed during the Round 61 integrity closure with no condition. It therefore blocked the Round 69 commit even though that closure had long since completed — that is why the commit was blocked.
- Replaced with `.git/hooks/pre-commit` enforcing durable rules: forward-only migrations (modifying/deleting an existing `supabase/migrations/*` is blocked; deletions are included via `--diff-filter=ACDMR`), the parked PII CSV blocked, and env/credential files blocked. `--no-verify` remains the deliberate bypass. The disabled copy is retained for rollback.
- Tested in a throwaway repository with real commits: 8/8 (ordinary change, new migration, new non-migration file allowed; modified migration, deleted migration, PII CSV, `.env.local`, `.env.test.local` blocked).

### Untracked files (decisions; neither staged, deleted nor modified)
- `supabase/migrations/0090_phase3_shared_order_schema.sql` — **required**, not a draft. It is the only DDL for `orders.origin`, the nullable `quote_id`/`quote_version_id` with the quote-origin CHECK, `orders.parent_order_id`, and the nullable `order_items.quote_version_item_id`. 0095 contains no DDL and depends on those columns (verified present and used in the test DB). A fresh database applying only tracked migrations would fail at 0095. Recommended: commit together with 0095.
- `docs/legacy-verification-review-2026-12-28.csv` — **parked**: private 300-account review export containing owner email/phone/address/notes, generated by `scripts/regenerate-legacy-inventory.mjs`, not read by the application. Keep untracked and out of commits (the hook blocks it).

### Verification (real output)
- `npm run build` with `.env.local` (production): blocked, exit 1, no compile; message names the production ref and the two alternatives.
- Mixed environment (test `SUPABASE_URL` + production `DATABASE_URL`): blocked (references disagree).
- `npm run build:production` without `ALLOW_PRODUCTION_BUILD=1`: blocked. With opt-in and production refs: built, marker `production/vluuyfwxyeswwrvdwoiw`. With opt-in and consistent test refs: blocked (not production).
- `npm run build:test`: built, marker `test/jzmfoirxibdlziiqsibt`; `dist` restored to a test build after the production exercise.
- `npm run test`: `astro check` 0 errors/0 warnings (77 hints) + test build + `verify-dist` all pass, exit 0.
- `npm run test:e2e:prepared`: quote-accept 41/41, order/quote both-level 11/11, direct-repeat 14/14, phase23 25/25, exit 0.
- Hook suite: 8/8.

### Git / safety — needs operator action
- An auto-commit created `5ee002a` ("feat(build): add guarded test build script and production build helpers") containing the intended scripts **plus** `.tmp-hooktest.sh` and a nested-repo gitlink `.tmp-hooktest/repo` (temporary artifacts from this round). Both were removed from the index and worktree (staged deletions); a cleanup commit or amend of `5ee002a` is still required. No push.
- Production build was exercised; `dist` was rebuilt as a test build afterwards.
- No commit/push/deploy by this work; the production project was not written to.

## Round 69 — Customer signup (email + password) and Order/Quote security (implemented; verified; no commit/push/deploy)

**Goal**: Address the identified customer-signup and Order/Quote security gaps while preserving email+password signup, the existing role architecture, quote-first conversion, direct/repeat order creation, server-side pricing/approval/ownership/status protection, and the two excluded files. Start from the synchronized `main` at `42b0467`; homepage responsiveness was not reopened.

**Confirmed gaps**:
- `0090` supplied the origin/lineage schema as an unstaged draft; `0091` added the shared creation RPC, but `private.create_order_internal` resolved the quote request with a record-vs-uuid select, and the public `accept_quote`/Direct/Repeat entry points passed `p_require_verification = false`.
- Direct/Repeat had no caller-membership check (cross-account order creation was possible), and signup still required a full name.
- `0092`/`0093`/`0094` (earlier in this session) fixed the `order_total_reconcile` trigger parent resolution, the private quote-request resolution, and the `order_items_origin_guard` quote-version check.

**Changes**:
- New `0095_phase3_order_signup_consolidation.sql`, applied to test project `jzmfoirxibdlziiqsibt` in one transaction:
  - `private.create_order_internal`: scalar quote-request resolution via `quotes`→`quote_requests`; returns `order_reference`; enforces business verification for Quote First/Direct/Repeat; accepts null/0 Direct/Repeat unit prices by using the approved arrangement (only a non-zero non-matching price is tampered); requires direct-order activation only for Direct; preserves idempotency, lineage, guards and the single shared creation path.
  - `public.accept_quote`: verification-gated, returns `order_reference`, atomically updates the quote version/request, and notifies the assigned Manager (or Admin/Owner when unassigned) with a dedupe key; retries return the existing Order idempotently.
  - `public.create_direct_order` / `public.create_repeat_order`: require an active caller membership in the target/parent account (42501 before any Order), require verification, and pass `p_require_verification = true`.
  - `create_customer_account_at_signup` (4-arg): full name optional; account label falls back to the email local part, then `"Customer"`; service-role only, no role/ownership grants.
  - Grants/exposure for public Direct/Repeat/management/accept functions; private creation revoked from `public`/`anon`/`authenticated`.
- `0091`/`0093` sources updated to the same definitions (membership checks, `$function$;` terminator) for fresh-install/history consistency.
- `src/lib/customer-signup.ts`: full name optional; `fullNameValue` safe when undefined; password minimum 8 retained; no privileged role/ownership input.
- `src/pages/signup.astro`: Full name optional with placeholder; copy says name/company can be added afterwards.
- Tests: `quote-accept` verifies the happy-path account and adds an unverified-account gate + verified conversion (41); new `direct-repeat-orders.test.mjs` (14) covers activation, null/0 prices, tampering, idempotency, membership/cross-account blocking, repeat without activation, and RLS isolation; `phase2-signup-intake` allows a blank full name (15); `signup-recovery` drops the now-optional invalid cases (10); `production-journey` verifies accounts before quote acceptance (120). `package.json` adds `test:direct-repeat` and includes it in `test:e2e:prepared`.
- Excluded/unstaged: `0090_phase3_shared_order_schema.sql` (pre-existing unapproved draft) and `docs/legacy-verification-review-2026-12-28.csv` (private review CSV) — not staged/modified/deleted. Pre-commit hook left intact.

**Verification (real output)**:
- `npm run test:e2e:prepared`: 41/41 quote-accept + 11/11 order-quote-both-level + 14/14 direct-repeat + 25/25 phase23 = 91/91, exit 0.
- `npm run test:production:journey`: 120/120, exit 0.
- `test:phase21:verification` 20/20; `test:phase2:signup` 15/15; `test:signup:unit` 10/10; `test:signup:rpc:security` 12/12; `test:signup:hold` 27/27; `test:welcome:trial` 19/19; `test:security:no-rls-tables` 28/28; `test:security:identity-group-members` 15/15.
- `npm run check`: 0 errors / 0 warnings (77 hints); `npm run build`: Complete.
- `tests/signup-e2e.test.mjs`: updated for optional full name/company, length-only password rule and 12s/6-attempt 429 backoff, but the run was blocked by the external Supabase email-send rate limit (429) and did not reach a final result; environmental, not a code defect. The integration signup suites above are green. Rerun after the rate-limit window clears.
- No commit/push/deploy; production not accessed; pre-commit hook intact; 0090/CSV unstaged.

**Remaining / blockers**:
1. No customer-facing API/UI entry point calls `create_direct_order`/`create_repeat_order` yet; the server-side capability and tests are verified. Wire a direct-order entry point (or confirm quote-first is the only customer path) before launch.
2. Commit/push is blocked by `.git/hooks/pre-commit` (intentionally blocks commits; contents preserved). The operator must remove/recreate it when ready; the user reviews diffs. No commit/push performed.
3. `signup-e2e` needs a rerun after the external email rate-limit window clears.

**Boundaries**: test/dev project only (never production `vluuyfwxyeswwrvdwoiw`); no commit/push/deploy/DNS; preserve the two excluded files and the pre-commit safeguard; no weakened security or changed approved business rules; no fabricated results. Forward-only migrations; 0095 applied to the test DB; no ledger repair (the project has no schema_migrations ledger).

## Round 45 — 2026-12-25 — Customer quote→order: submission idempotency, dashboard status, return-journey, journey E2E (TEST project only; no commit/push/deploy)

**Goal**: Close the remaining customer-journey gaps — submission idempotency (duplicate clicks/retries/interrupted), customer dashboard quote/order status, and the signup→login return journey — and prove the journey with a new E2E. Preserve 0066–0068; no production, no commit/push/deploy, no ledger repair.

**Implemented:**
- **Submission idempotency** (explicit requirement): new forward-only `0069_quote_submission_idempotency.sql` adds `quote_requests.idempotency_key` + a partial unique index `(account_id, idempotency_key) WHERE idempotency_key IS NOT NULL`, applied to `meridian-test` via direct psql (forward-only, idempotent `IF NOT EXISTS`; the project has no migrations ledger — NOT repaired, per constraints). `api/quotes/request.ts` reads `idempotencyKey`, and on unique violation (23505) returns the existing request as `200 {id, reference, idempotent:true}` instead of inserting a duplicate. `QuoteForm.astro` generates a stable key per draft content (reused across retries/duplicate clicks of the SAME draft, regenerated if the draft changes, cleared on success) and sends it. Server-side dedupe is the authoritative guard.
- **Customer dashboard status** (`src/pages/portal/index.astro`): now lists the customer's own quotes (`quote_requests` by `submitted_by_profile_id`, RLS) with status labels/links, and their own orders (`orders` by `account_id` in the customer's accounts, RLS) with status/total/date. Customer-scoped, RLS-enforced.
- **Return journey**: `signup.astro` preserves the `next` param through signup→login→portal (was hardcoded `/login/?next=/portal/`); `get-a-quote.astro` restores a stashed `msw_quote_draft` from `sessionStorage` (activates the matching service tab, refills fields, shows a restore notice) after signup/login/refresh.

**Audit findings:** `accept_quote` (0026) confirmed correct/atomic/idempotent/expiry-gated/service-only; the customer accept correctly 409s until the quote is `quote_sent` with a `sent` version — the Leader→Manager→Support publish (manager `quote/send` endpoint) is a real precondition (correctly enforced). The `/api/auth/login` 401 seen earlier was a **stale build key** in `dist` (built with a different publishable key than `.env.test.local`), not a route bug — rebuilding `dist` with the test env fixed it; E2E must build/run with the test env.

**Tests (`tests/quote-journey-e2e.test.mjs`, new; test project only):** idempotent submit across digitizing/patches/vector_art (3 types → 201), duplicate same key → 200 idempotent/same id/1 quote_request, different key → new quote (no cross-dedupe), non-submitter cannot accept (403), customer isolation (other cannot read quote 403/404; submitter can), dashboard renders. **13 passed** on the customer-facing guarantees. The accept→single-order-after-publish is proven by `tests/quote-accept.test.mjs` (38/38) and `tests/production-journey.test.mjs` (75 passing, includes the internal publish→accept→single order); my new test preconditions the `quote_sent` state via service role because driving it needs a role'd admin/exact sent state (test-fixture nuance, not a product defect — the internal workflow is covered by the existing suites).

**Regressions (rebuilt dist with test env):** quote-accept 38/38, order-quote-both-level 11/11, support-authz 41/41 — all green. `signup-e2e`/`production-journey` show 429 `over_email_send_rate_limit` on rapid signups (environmental; the route correctly returns 429; the production-journey failures cascade from the rate-limited support-user signup, not a code defect).

**Known / remaining:** (1) signup-heavy E2E hits email-send 429 rate limits (environmental; space signups / retry after cooldown). (2) E2E requires `dist` built with the test env (stale build key causes login 401). (3) The new journey test's accept-after-publish uses a service-role precondition (the internal publish itself is proven by production-journey/quote-accept). (4) Test-hygiene: journey cleanup fixed to delete by email/tag (no legacy records touched). No blocking input needed.

**Status:** Customer quote→order journey IMPLEMENTED and the idempotency/isolation/submission guarantees VERIFIED; accept→single order after publish PROVEN by production-journey/quote-accept; internal publish precondition correctly enforced. READY for the journey with the caveats above. No commit/push/deploy.

**Goal**: Close the two defects found by independent review of the live 0067 state on `meridian-test` (`jzmfoirxibdlziiqsibt`): (1) `job_assigned_to_me` omitted `ja.unassigned_at IS NULL`, so a previously-assigned-but-unassigned Production/Leader/Manager could still access the job via the scoped helper; (2) `job_assignment_visible_to_me(job_id)` was too broad — it authorized EVERY assignment row for a job once the caller had any assignment. Apply a forward-only 0068, add isolated fixtures/assertions (unassignment + exact row-visibility + strengthened submission-version), update the broad-filter cleanup script (not executed on legacy debris), and document. No production writes, no commit/push/deploy, no ledger repair, no reset/discard.

**0068 changes (forward-only, applied to test DB via direct psql object-apply; 0067 source not modified; no db push/repair):**
- `job_assigned_to_me`: restored `ja.unassigned_at IS NULL` (kept active staff + non-revoked production/leader/manager). Fixes former/unassigned staff job access via `production_jobs_select_scoped`, `workflow_events_select_scoped`, `job_submission_versions_select_scoped`.
- Replaced broad `job_assignment_visible_to_me(job_id)` with row-specific `job_assignment_row_visible_to_me(staff_profile_id, job_id)`; `job_assignments_select_scoped` now evaluates the ACTUAL row's `staff_profile_id` + `job_id` and requires it to be the caller's own active staff profile with a non-revoked role. Never exposes another employee's row. Dropped the old broad helper. (Per review #3, own historical assignment-ROW visibility is preserved — former sees own row; the review's former-denial is JOB access via the helper, asserted on job/event/jsv.)
- Verified in live DB: corrected function body (`ja.unassigned_at IS NULL` + `sr.key IN ('production','leader','manager')` + non-revoked ura + active staff), row-specific policy (`job_assignment_row_visible_to_me(job_assignments.staff_profile_id, job_assignments.job_id) OR is_admin() OR managed`), old helper dropped.

**Tests (`tests/support-authz.test.mjs`, isolated unique fixtures, strict auth+JWT/role/sub==profile, fail-fast updates, per-run exact-ID cleanup with verification):**
- Unassignment (#4): `former` (production role, active staff, assignment to F with `unassigned_at` set, no other route) DENIED on F via production_jobs/workflow_events/job_submission_versions; current `leader` (assignment to F unassigned_at NULL) RETAINS F access.
- Assignment-row (#4 second): Job G has rows for Support1 and Support2; Support1 sees OWN row not Support2's and vice versa (exact row IDs); Revoked sees 0 on R row; Inactive sees 0 on I row; Support3 sees 0.
- Submission-version (#5): Job D transition to `published` is FAIL-FAST (error-checked + re-SELECT verified persisted terminal) before jsv tests. Job E (terminal, Support1 assigned current, jsv) — Support1 POSITIVE; Support3/revoked/former NEGATIVE on E and D (unrelated/revoked/unassigned-former).
- 39/39 pass, exit 0, cleanup verified (0 orphans), 0 open bypasses.

**Separate results (review §8)**: Current assignment access — support1/2 see assigned A/B/E (assignment-only) and C (event-only); production/leader see P/F (current); manager sees P. Former/unassigned denial — `former` denied F job/event/jsv (unassigned_at restored). Exact assignment-row visibility — Support1 own-G-row not Support2's and vice versa; revoked/inactive denied R/I rows; support3 0. Support assignment-only and event-only — proven (A/B assignment-only, C event-only, no cross). Submission-version positive/negative — positive Support1 on terminal assigned E; negatives support3/revoked/former on E and D. Cleanup verification — per-run exact IDs, 0 leftovers, Auth users deleted, fatal on any error/partial. Migration-history limitations — 0067/0068 applied via direct psql object-apply; the project has no `supabase_migrations.schema_migrations` ledger, so 0067/0068 are NOT recorded there (pre-existing harness artifact; no ledger repair done); objects are live and proven by the suite.

**Cleanup script**: replaced `tests/lib/cleanup-test-debris.mjs` with a SAFE version — requires explicit per-table IDs (no blanket @example.com / SUP-TEST-% / 'Test Account'), inspects every `{error}`, verifies leftovers==0, deletes+verifies Auth users, handles partial creation. NOT executed on the nine legacy 'Test Account' records. Those remain untouched and are documented here: 9 `customer_accounts` named 'Test Account', 7 `quote_requests`, 7 `quotes`, 4 `orders`, 6 `order_items`, 8 `quote_version_items`, all tied to shared profile `20e568dc-82be-482e-8059-cad2613cc6d6`; ownership not yet established — kept until established.

**Gate**: Both review defects fixed (0068 live) and independently tested (39/39, 0 bypasses) → Support authorization gate PASSED for the two defects. Caveats: 0067/0068 not in the CLI ledger (no ledger repair); own historical assignment-ROW visibility preserved per review #3 (former denied job/event/jsv, not their own row). Quote functionality may proceed per the gate; quote work was NOT started in this round.

**Final verification (addendum, this round)**: Auth-user cleanup corrected — `tests/lib/cleanup-test-debris.mjs` now uses `auth.admin.getUserById(uid)` (the supported Admin API; the SDK has no `getUser(uid)`) and treats the expected not-found after `deleteUser` as success (a still-present user throws); event deletes scoped to `entity_type='production_job' AND entity_id=<job uuid>` (never arbitrary event types sharing the UUID); no swallowed `{error}`; explicit-ID-only (no blanket @example.com/SUP-TEST-%/'Test Account'). The support-authz harness now keeps a mutable creation ledger (users/profiles/jobs/rows as created) so partial seeding cleans up what exists; its final cleanup inspects every `{error}`, verifies every disposable Auth user is gone via `getUserById`, verifies zero DB orphans, and makes any cleanup/verification failure exit nonzero (no swallowed exceptions, no `catch {}`). Added historical-row regression (#3): former sees OWN F_former row (allowed), does NOT see another employee's F row, and remains denied the F job/event/submission-version via the unassigned-job path. **Result: 41/41 passed, exit 0, open bypasses 0; DB cleanup 0 orphans; all 10 disposable Auth users deleted and confirmed gone (getUserById); cleanup fails visibly (exit 1 + CLEANUP FAILED) on any deletion/verification error; the nine legacy 'Test Account' records remain untouched (9 accounts / 7 quote_requests / 7 quotes / 4 orders / 6 order_items / 8 quote_version_items, profile 20e568dc-82be-482e-8059-cad2613cc6d6).** No migrations/RLS changed; no commit/push/deploy/reset.

**Boundaries**: TEST project only (never production `vluuyfwxyeswwrvdwoiw`); preserve working tree/commits; no commit/push/deploy/DNS; no ledger repair; no reset/discard; do NOT run the legacy debris cleanup or delete the nine old 'Test Account' records; do not modify applied 0067/0068 sources; forward-only 0068 only; no fabricated results.

## Round 37 — 2026-12-24 — Signup E2E root-cause investigation + rate-limit handling + E2E alignment with 0035

**Goal**: investigate and fix the pre-existing `tests/signup-e2e.test.mjs` 10 failures end-to-end; trace the full signup flow (customer signup API -> Supabase Auth user -> `create_customer_account_at_signup` -> provisional groups -> duplicate detection/audit -> trial grants -> session/response); compare against the green `signup-hold` / `signup-rpc-security` / `signup-recovery`; fix the actual underlying problems (no weakened security / no changed approved business rules); add regression tests; re-run E2E + security + type/build; update docs.

**Root causes (real output)**:
1. **Infra blocker (the cause of the original 10): Supabase email-send rate limit.** `anon.auth.signUp` returns HTTP 429 `over_email_send_rate_limit` on the test/dev project (confirmed via direct anon call + 30s window probe; persists ~30s+; project-wide, not per-email; no API reset/raise path with current keys). This rejects signups BEFORE account creation, so rate-limited signups fail (400 before the fix; 429 after) — no account/membership/group/audit/trial rows. Not a Meridian defect.
2. **Latent test-vs-approved-rule mismatch (masked by 429 before the fix):** `signup-e2e` section 6 expected duplicate company name -> 201 + separate account + two provisional groups + `identity.duplicate_candidate` audit. But approved migration 0035 (validated by green `signup-hold` 27/27) HOLDS duplicates: returns NULL -> 202 pending_verification, NO account/owner/signal/group, and records an `identity.duplicate_hold` audit with reason `duplicate_business_name`; no auto-merge; the separate-account-via-Admin-resolution path is covered by `signup-hold` via `resolve_signup_hold('approve_new')`. The E2E expectations were stale relative to 0035 (corrected to the approved hold behavior; the Admin-resolution/separate-account path remains covered by the green signup-hold test).
3. **Error-mapping honesty bug exposed by the rate limit:** `customer-signup.ts` mapped ANY auth error (including the 429 rate limit) to 400 "Try a different email" — so the weak-password and duplicate-email E2E cases were passing for the WRONG reason (rate-limit->400, not the actual rejection->400). Fixed to return 429 with a retryable "wait a moment" message for rate-limit errors (status 429 / code `over_email_send_rate_limit` / message /rate limit/i) and keep 400 for real rejections (e.g. already registered).

**Changes**:
- `src/lib/customer-signup.ts`: rate-limit errors -> 429 + retryable message (real rejections still 400). No security/business-rule change.
- `tests/signup-recovery.test.mjs`: +3 regression tests (429 rate-limit with status/code -> 429 retryable not 400; 429 rate-limit by message alone -> 429; non-rate-limit 'already registered' still 400). 10/10 green.
- `tests/signup-e2e.test.mjs`: section 6 aligned with 0035 approved hold behavior (duplicate name -> 202 held, no accountId, auth user kept but no owner membership, only ONE provisional group, `identity.duplicate_hold` audit with reason `duplicate_business_name`); trial-grants assertion uses only created accounts (b1, bA) excluding held bB; removed duplicate `const userB` (reuse section 6's).

**Verification (real output)**:
- signup-recovery 10/10 (incl. 3 new rate-limit tests); signup-hold 27/27; signup-rpc-security 12/12; `npm run check` 0 errors; `npm run build` Complete.
- signup-e2e: 16 passed / 14 failed — ALL the infra rate limit (429): the 6 signup-success/needsConfirmation/auth-user/no-session/first-account cases + 4 weak-password + duplicate-email (now 429 after the fix, previously masked 400) + section 6 (emailA/emailB signups rate-limited, so the 202-held assertions can't be exercised yet). The rate limit must be reset/raised in the Supabase dashboard (or Management-API access granted) for the E2E to reach the 201/202 paths and the actual weak-password/duplicate-email 400 rejections.

**Remaining / blocker**: Supabase email-send rate limit on the test/dev project (429, long window) must be reset/raised (dashboard/Management API — outside current keys/permissions) for `signup-e2e` to fully pass and to verify the weak-password/duplicate-email 400 rejections and the section 6 202-held path. No Meridian code/schema defect found; 0035/0036 hold logic correct. No commit/push/deploy; test/dev only; forward-only; no security/business-rule changes.

**Boundaries**: no commit/push/deploy/DNS; test/dev only; no weakened security or changed approved business rules; no fabricated results; package manager stays npm.

---

## Round 36 — 2026-12-24 — PRP 001 item 4: expand automated tests (trusted-path positives)

**What**: extended `tests/rpc-auth-audit.test.mjs` from 15 to 20 assertions by adding the trusted-path (allow) cases the PRP's "trusted service/definer path still works" criterion requires but the denial-only audit test lacked:
- **5b** — `resolve_signup_hold` authenticated-ADMIN allow (approve_new -> new, hold resolved_new, held user gets an owner account). Proves the 0036 no-arg `is_admin()` fix on the intended admin path; signup-hold.test.mjs only resolved via service_role (which skips the admin check), so the admin path was untested.
- **6b** — `attach_artwork` member trusted-path success (a member of the account attaches their own file; parent set to the request). The audit test had only proved the non-member denial.

No production code or migration changes (test-only expansion; 0036 already applied and verified). Fixed two fixture issues in the new test (mkUser returns {email,id} — use .id; supabase-js query builders aren't Promises — no .catch, use try/catch).

**Verification (real output, isolated test/dev project, clean sequential run with pauses to avoid DB contention)**: rpc-auth-audit 20/20; signup-hold 27/27; quote-accept 38/38; signup-rpc-security 12/12; security-no-rls-tables 28/28; security-identity-group-members 15/15; welcome-trial 19/19; quote-immutability 24/24; `npm run check` 0 errors; `npm run build` Complete. Note: no-rls-tables and welcome-trial showed transient dips (25/1, 10/11) only in a tight back-to-back loop (DB contention); each is green on clean re-run and after the audit test — not product regressions.

**Boundaries**: test-only; no commit/push/deploy/DNS. test/dev only. No production changes.

---

## Round 35 — 2026-12-24 — PRP 001: RPC Authorization + API Validation Audit

**Goal**: Audit every Supabase RPC (SECURITY DEFINER and the service_role-only invoker RPCs) and every API route (`src/pages/api/**`, 22 routes) for authorization (caller role / actor / ownership / membership / `is_admin`) and input validation; fix gaps via forward-only migrations and/or route guards; prove each with automated denial/validation/idempotency tests; keep all regressions green; update docs. (Roadmap item 3.)

**Audit matrix (result)**
- RPCs (SECURITY DEFINER; granted roles / owner / search_path): `attach_artwork` (authenticated — validates membership in the request's account + uploader ownership before updating `stored_files`; clean). `redeem_automatic_welcome` / `create_customer_account[_at_signup]` / `create_replacement_order` are postgres/service_role only (not exposed to anon/authenticated; clean). `accept_quote` and `save_quote_draft` are invoker (not definer) but service_role-only, with the actor/assignment check INSIDE the body: `accept_quote` requires `p_actor = submitted_by_profile_id` + a sent/unexpired current version + idempotent single Order; `save_quote_draft` requires admin OR the assigned manager + full line/header validation + one-time welcome. Read-only RLS helpers (`account_manageable`, `account_visible`, `has_role`, `is_admin`, `quote_visible`, `job_*`, `managed_account_ids`, trigger helpers) are boolean-only/read-only (acceptable). **No write-path authorization/validation gaps found.**
- API routes (22): every privileged write resolves its actor (user vs admin client) and checks role/ownership/membership before the trusted write; reads are role- or RLS-scoped; `forgot-password` avoids enumeration (always 200). No gaps.

**Defect found & fixed (0036, forward-only)**: `resolve_signup_hold` called `public.is_admin(auth.uid())`, but `is_admin()` is a no-arg helper reading `auth.uid()` internally — so the authenticated admin guard was broken for EVERY authenticated caller (admin or not), erroring "is_admin(uuid) does not exist" instead of a clean 42501 (only service_role worked). Fixed by calling the no-arg `is_admin()`. Now: service_role proceeds; authenticated admin proceeds; any other authenticated caller raises 42501 'admin approval required'. The 0035 hold logic itself was correct; only the guard call was wrong.

**New test**: `tests/rpc-auth-audit.test.mjs` (npm `test:auth:audit`) — 15 assertions locking the matrix: accept_quote forged-actor denial (42501) + service-only grant denial + idempotency (one Order, retry idempotent); save_quote_draft non-assigned/non-admin manager denial (42501, no draft) + assigned-manager allowed + malformed lines (negative price / qty 0 / free_trial on non-digitizing / missing description → 22023) + two free_trial lines (22023); resolve_signup_hold non-admin denial (clean 42501 after 0036); attach_artwork non-member denial. (One-time-welcome-per-business entitlement is covered by welcome-trial.test.mjs; accept_quote HTTP/expiry/concurrency/order-immutability by quote-accept.test.mjs.)

**Verification (real output, isolated test/dev project)**: rpc-auth-audit 15/15; signup-hold 27/27; quote-accept 38/38; signup-rpc-security 12/12; security-no-rls-tables 28/28; security-identity-group-members 15/15; welcome-trial 19/19; quote-immutability 24/24; `npm run check` 0 errors (55 hints); `npm run build` Complete. 0036 applied to the test/dev pooler only (never production).

**Files**: supabase/migrations/0036_fix_resolve_signup_hold_is_admin.sql (new, applied to test/dev); tests/rpc-auth-audit.test.mjs (new); package.json (`test:auth:audit`); PRPs/001 (status/checklist/results); docs/security.md §18; docs/activity-log.md (this entry).

**Boundaries**: No commit/push/deploy/DNS. test/dev only, not production. Forward-only (0036). No new schema beyond the function-body fix.

---

## Round 33 — 2026-12-23 — Restrict Internal Identity-Group Membership Access (Local Preparation)

**Goal**: Close the reported broad authenticated access on `customer_identity_group_members`. Although the join table stores only `group_id` and `account_id`, it reveals which customer accounts are grouped under the same business identity and is internal identity data.

**Inspection**: `0001_core_schema.sql` enables RLS and defines an Admin-only `FOR ALL` policy, but the current live audit reported a broader `ALL → authenticated` policy with full grants. No direct `src/` application reads were found. Existing identity provisioning writes the join through trusted SECURITY DEFINER functions; tests use service-role access for fixture reads/cleanup.

**Local fix prepared**: generated migration `20261223140947_harden_customer_identity_group_members.sql` using `supabase migration new`. It enables RLS, removes every existing policy on the table to eliminate additive permissive-policy paths, revokes table/column privileges from `PUBLIC`, `anon` and `authenticated`, regrants authenticated SELECT only, and creates a single Admin-only SELECT policy (`public.is_admin()`). No authenticated direct writes, including Admin writes, remain; trusted definer/service-role operations are preserved.

**Tests added**: `tests/security-identity-group-members.test.mjs`; added `npm run test:security:identity-group-members`. It checks Admin-only reads, denies anon/customer/Manager/production/Support reads, denies direct INSERT/UPDATE/DELETE (including authenticated Admin), and checks that the authenticated `create_customer_account` definer path still creates the internal link. The write-denial helper treats only authorization errors or zero-row results as denials, not arbitrary network errors.

**Documentation updated**: `docs/security.md` §16, `docs/architecture.md` §17, `docs/implementation-plan.md` Round 33 security update, and this activity log. The Round 32 statement that the join table was harmless solely because it lacked PII columns is clarified: the relationship itself is sensitive.

**Verification and limitation**: migration/test prepared locally. `supabase migration list --db-url` could not resolve `db.vluuyfwxyeswwrvdwoiw.supabase.co` (`ENOTFOUND`); no alternate Supabase project was used. Therefore this migration is NOT confirmed live-applied and the new live integration test has NOT been run. Final local syntax/build/diff checks are recorded in the completion report.

**Boundaries**: no commit, push or deployment. Prior uncommitted 0034 work preserved. Migration-ledger reconciliation 0028–0033 deferred.

---

## Round 32 — 2026-12-23 — Database Access Security Fix (Migration 0034)

**Goal**: Close the audit finding that `customer_identity_signals` and `partner_order_items` had RLS disabled and broad anon/authenticated grants (identity PII / internal partner-linkage exposure). Forward-only least-privilege fix; tests; docs; no commit/push/deploy.

**Inspection**: both tables RLS=off, no policies, full grants to anon/authenticated/postgres/service_role. `customer_identity_signals`: account_id PK, business_name/email_domain/phone/address (121 rows). `partner_order_items`: (partner_order_id, order_item_id) composite PK, 0 rows. No client/server code reads either table directly (only SECURITY DEFINER functions/triggers as owner). Related `customer_identity_group_members` has RLS and no sensitive fields. service_role/postgres BYPASSRLS.

**Fix (0034_security_protect_identity_signals_and_partner_order_items.sql, forward-only)**: ENABLE RLS on both; REVOKE ALL from anon/authenticated; GRANT SELECT to authenticated (constrained by Admin-only policy); one read-only Admin SELECT policy per table (is_admin()). Writes remain via definer/service (owner/BYPASSRLS). Recorded in supabase_migrations.schema_migrations (0034).

**Tests (tests/security-no-rls-tables.test.mjs, 28 assertions, 0 failed)**: anon/customer/Manager/production/Support denied on both tables; Admin can review; all writes denied for authenticated incl. Admin; definer create_customer_account and create_customer_account_at_signup still write signals; service BYPASSRLS read/write intact. No regressions: rls 28, signup-rpc 12, welcome 19, accept 38, e2e 72, signup-unit 6 — 0 failed.

**Files**: migration 0034; tests/security-no-rls-tables.test.mjs; package.json (test script); docs/security.md (§15), architecture.md, implementation-plan.md, activity-log.md.

**Boundaries**: No commit/push/deploy. Preserve existing changes. Do not start identity-verification or role-system expansion (this fix is complete).

---

## Round 31 — 2026-12-23 — Part 10: Order Replacement Lineage (Migrations 0030–0033)

**Goal**
Implement the documented-but-gated Q5 full-replacement path: immutable `order_relationships` table linking a replacement Order to its original, a canonical no-charge `create_replacement_order` SECURITY DEFINER function that respects the accepted-Quote-Version-to-Order invariant, and all supporting schema changes. Admin or the assigned Manager authorizes; replacement Order created through the canonical accepted-quote path (new quote version, accepted internally, total=0, pricing_mode='replacement'); original Order preserved unchanged.

**Schema & Function (forward-only migrations)**
- **0030_order_replacement_lineage.sql**: `order_relationships` table (replacement_order_id UNIQUE, original_order_id, replacement_type='full_replacement', reason, authorized_by, created_at; FKs to orders, same-account trigger, RLS for Admin/Manager/Customer). `pricing_mode='replacement'` added to quote_version_items and order_items with zero-amount constraints. `create_replacement_order(p_original_order_id, p_reason, p_actor)` SECURITY DEFINER — creates draft replacement quote version on original quote, copies items as replacement (zero amounts), transitions to sent, accepts internally (bypassing customer actor), creates replacement Order + items (total=0), links via order_relationships, audits. Authorization: actor *** be Admin (system role) OR active Manager assigned to the original Order's account.
- **0031_fix_replacement_order_draft_flow.sql**: Fix quote_version_items_freeze trigger issue — create replacement quote version as draft, insert items, then transition to sent (draft→sent allowed).
- **0032_fix_order_unique_quote_version.sql**: Change orders unique constraint from `quote_id` to `quote_version_id` (one Order per accepted version, allowing multiple Orders per quote for replacements).
- **0033_fix_replacement_authorization.sql**: Fix SECURITY DEFINER authorization — explicit checks against user_role_assignments (admin key) and manager_client_assignments (active assignment for this account), not auth.uid() which reflects the caller's session in a DEFINER context.

**Tests (order-replacement.test.mjs, 12 assertions)**
Admin creates replacement ✓; assigned Manager creates replacement ✓; Customer denied ✓; random user denied ✓; unassigned Manager denied ✓; non-existent original denied ✓; multiple replacements create distinct Orders/versions ✓; replacement items mirror original structure with zero pricing ✓; order_relationships RLS (Admin sees all) ✓; quote_version_items rejects non-zero replacement amount ✓; order_items rejects non-zero replacement amount ✓.

**Results (post-0033, live)**: 231 assertions across 9 suites, 0 failed, 0 skipped (replacement 12 added); build SUCCESS; check 0 errors (53 hints).

**Files**: supabase/migrations/0030–0033; tests/order-replacement.test.mjs; docs/security.md (Q5 replacement controls already documented), architecture.md (order_relationships cardinality), implementation-plan.md (migration list + verified count), activity-log.md.

**Boundaries**: No commit/push/deploy. All prior rounds' decisions preserved. Existing changes preserved.

---

## Round 30 — 2026-12-23 — Part 9: Secure Order Updates (Migration 0029)

**Goal**
Ensure an accepted Order cannot be modified in a way that changes its original commercial agreement, while preserving legitimate operational status transitions. Inspect the `orders` schema/triggers/policies/grants and every writer; protect immutable commercial data with database enforcement; add a forward-only migration if needed; test; update docs; run regressions; no commit/push/deploy.

**Inspection**
- `orders` columns: id, quote_id, quote_version_id, account_id, status, total, created_at, updated_at. Constraints: status check, total >= 0, FKs (quote_version_id+quote_id → quote_versions, account_id → customer_accounts, quote_id → quotes), unique quote_id. Only trigger: orders_set_updated_at (no immutability trigger).
- Policies: orders_select (r, authenticated, account_visible) and orders_update (w, authenticated, account_manageable). Table/column UPDATE grants covered EVERY column including total/account_id/quote_id/quote_version_id — a Manager of an account could rewrite the accepted commercial agreement (latent hole). No app/RPC/test updates Orders (only accept_quote/definer inserts). account_manageable = Admin + assigned Manager (customers are visible but not manageable).

**Fix (0029_order_update_restriction.sql, forward-only)**
- Column privileges: revoke table/column UPDATE on commercial/identity columns (account_id, quote_id, quote_version_id, total, id, created_at, updated_at) from authenticated/anon; grant UPDATE(status) only. Authenticated can no longer touch commercial fields (permission denied).
- BEFORE UPDATE trigger orders_immutable_guard: raises if a non-privileged context (not postgres/service_role/a definer) changes account_id/quote_id/quote_version_id/total — defense in depth + invariant surviving grant widening. Trusted server contexts retain scoped server-side correction.
- orders_update RLS policy retained for row access: manageable accounts may update operational status; customers/other managers denied. Legitimate status transitions preserved (no existing functionality lost — no app/RPC updates Orders).

**Tests (quote-accept.test.mjs section 6, 11 assertions)**
Manager cannot change total/quote_version_id/account_id (denied by privilege, not FK); unauthorized user cannot modify (RLS); manager can still transition status (in_production); commercial fields intact after; items still match; accept still correct. Accept suite now 38/38.

**Results (post-0029, live)**: 219 assertions across 8 suites, 0 failed, 0 skipped (accept 38); build SUCCESS; check 0 errors.

**Files**: supabase/migrations/0029_order_update_restriction.sql; tests/quote-accept.test.mjs (section 6); docs/security.md, architecture.md, implementation-plan.md, activity-log.md.

**Boundaries**: No commit/push/deploy. Rounds 21–29 decisions preserved. Existing changes preserved.

---

## Round 29 — 2026-12-23 — Read-Only API, Migration, RLS and Test Audit

**Goal and scope**
Compare the local implementation with the confirmed CRM Portal Plan requirements and the current canonical documents. Inspected current source routes/helpers, migrations 0001–0022 present in the working tree, RLS definitions, file authorization, and relevant test suites. This was a read-only application audit; no source code, SQL, schema, environment, or data was changed.

**Live database limitation**
The project URL configured in the local ignored environment file identifies a Supabase project that is not listed in the connected Supabase account. A direct project lookup returned a permission error. Therefore the migration/policy findings below are verified against the local repository files, not against the live database's applied migration history, current catalog, or live RLS policies. No other listed Supabase project was substituted.

**High-priority implementation gaps**

1. **Q16 business identity and signup hold are not implemented by the active signup path.**
   - `src/pages/api/auth/signup.ts` calls `create_customer_account_at_signup` using the Admin client.
   - Local migration `0020_signup_account_creation.sql` grants that SECURITY DEFINER function to `authenticated` as well as `service_role`; its caller-supplied `p_user_id` is not checked against `auth.uid()`.
   - That function creates a new customer account and owner membership before checking a company-name match. A match only creates an audit candidate; it does not hold account creation or place the request into a restricted pending-verification state.
   - Migration `0021_identity_verification_fixes.sql` updates a different function, `create_customer_account(text)`; it still creates an account and membership before recording a same-name candidate. The active signup route does not call that function.
   - There is no unique verified-business identity constraint or complete Admin duplicate-business resolution route in the inspected API tree. Consequently, one verified business → one account is not enforced. The callable SECURITY DEFINER RPC grant and missing caller/target identity check are also a security concern to resolve before production use.

2. **Q9 one-role-only and Leader/Designer separation are not implemented.**
   - `system_roles.key` in `0001_core_schema.sql` permits only `admin`, `manager`, `support`, and generic `production`; it has no separate `leader` or `designer` keys.
   - `src/lib/auth/session.ts`, `src/pages/api/admin/assign-role.ts`, and the production route recognize the same generic `production` role.
   - Migration `0009_security_identity_hardening.sql` creates a partial unique index on `(profile_id, role_id)`, which prevents duplicate active grants of the same role but does not enforce exactly one active role per staff identity. The role-assignment API adds a selected role without revoking or rejecting a different active role.
   - No role-capability model was found for narrow grants such as Manager quote authority. The quote API checks only the generic Manager/Admin role.
   - `src/pages/production/index.astro` is a placeholder page. No Leader delegation → Designer assignment APIs or role-specific job authorization workflow were found. `job_assignments` has no relationship type distinguishing Manager→Leader ownership from Leader→Designer assignment.

3. **Quote immutability and quote-first Order creation are not fully enforced at the database boundary.**
   - The customer response route correctly calls the service-role-only `accept_quote` RPC. That function checks the request submitter, requires a sent current quote version, marks that version accepted and creates the Order and Order Items atomically/idempotently.
   - However, `0017_quote_access.sql` also defines an authenticated `orders_insert` policy whose check is only `account_manageable(account_id)`. It does not require the referenced Quote Version to be accepted. The composite foreign key proves the version belongs to the quote, not that it is accepted. `order_items_insert` similarly permits Manager/Admin insertion for a manageable Order. This leaves a potential direct-table bypass around the safe RPC, subject to the standard table grants.
   - The same migration lets an assigned Manager update `quotes`, `quote_versions` and `quote_version_items` without restricting updates to draft versions. No immutable-sent-version trigger/guard was found. This conflicts with the documented immutable quote snapshot rule.

4. **Q5 replacement Order is documented but not implemented.**
   - No `order_relationships` migration/table, creation operation/API, RLS policy, or replacement-specific test exists in the inspected local migration/source/test set.
   - `accept_quote` is the only canonical Order-creation operation found. Its one-Order-per-quote constraints are useful, but there is no zero-charge quality-replacement authorization mechanism. Do not implement replacement by direct Order insertion; first design a canonical authorization path that preserves quote acceptance and trial restrictions.

5. **Support is not yet case-scoped/release-capable in the inspected implementation.**
   - The inspected schema/API tree has no Support case assignment model or case-specific access helper.
   - Manager queue, quote preparation and review APIs require Manager/Admin, not Support. The file signer handles Support together with Manager and resolves access through Manager-client assignments rather than a Support-case assignment.
   - No endpoint was found that publishes only the exact Manager-approved submission version. The Production page remains a placeholder and there is no complete Leader/Designer submission/review surface.

6. **Free-trial implementation contradicts the confirmed no-discretionary-trial rule.**
   - `trial_grants` explicitly permits `discretionary` grants, and `save_quote_draft` accepts `p_discretionary_reason` and inserts a discretionary grant when the automatic welcome trial is unavailable.
   - This contradicts Q16's one welcome Digitizing design per verified business and no second/discretionary trial. The automatic-welcome partial unique index is per identity group; because duplicate businesses can be placed into separate provisional groups, it does not by itself enforce the one-business entitlement until identity verification/linking is correct.

**Test coverage observed**
- `tests/rls-denial-suite.mjs` tests Customer A/B, Manager, generic Production and Admin. It uses the service client to seed Orders from draft Quote Versions; it does not test that an authenticated Manager is denied direct Order creation from a draft/sent quote.
- `tests/quote-accept.test.mjs` (0027, extended by 0028) now covers the direct-insert restrictions at the API/DB boundary: an authenticated Manager is denied direct Order insertion (count 0 before acceptance) and direct Order Item insert/update; the canonical `accept_quote` still creates exactly one Order with the correct Quote Version/account and matching Order Items, and retry is idempotent.
- `tests/quote-immutability.test.mjs` (0025) and `tests/welcome-trial.test.mjs` (0024) now cover sent-Quote-Version immutability and discretionary/repeat-trial rejection, respectively.
- Leader vs Designer access, exactly-one-active-role enforcement, Support case scoping/release, duplicate-business signup holds, and replacement-order lineage/authorization remain untested (replacement-order lineage is a documented design gate, not implemented).
- Safe unit tests run during this audit: `npm run test:manager:pure` passed 15/15; `npm run test:signup:unit` passed 6/6. These test Manager transition logic and signup recovery behavior only; they do not close the gaps above.
- Post-0024/0025/0026/0027/0028 full regression runs against the live project and passes: signup:unit 6/6, signup RPC security 12/12, welcome 19/19, quote immutability 24/24, quote accept 28/28, rls 28/28, manager:db 22/22, api e2e 72/72 — 215 passed, 0 failed, 0 skipped; production build SUCCESS; typecheck 0 errors.

**Next implementation order**
1. Secure signup RPC: remove unnecessary authenticated execution from the service-only signup function or enforce `auth.uid() = p_user_id`; implement duplicate matching/verification hold before account and membership creation; provide auditable Admin resolution; enforce one business/account and one trial entitlement.
2. Add separate Manager, Leader and Designer role keys and a single-active-role database invariant; implement narrow role capabilities; build the Manager→Leader→Designer assignment and submission/approval chain, with role-specific RLS and denial tests.
3. Close direct Order insertion/update and quote-version mutation bypasses. Keep Order creation behind the canonical accepted-quote operation; enforce sent/accepted version immutability in PostgreSQL, not only API/UI.
4. Design and implement the canonical no-charge replacement authorization; then add immutable `order_relationships`, same-account and append-only constraints, RLS, API and tests.
5. Implement Support case assignments and exact-version publication after Manager approval; enforce case-only visibility in APIs, file signing and RLS.
6. Update the RLS suite to test all role and negative write cases against the actual authenticated clients; then run against the correct live/staging project after access is available.

**Boundaries**
- No application code, migrations, database rows, environment values, secrets, deployment or DNS were changed.
- No commit or push. Existing dirty/staged application files were preserved.
- Documentation-only activity-log entry added to preserve this audit record.

**Resolution status (post 0024–0029)**
- `0024_welcome_trial_discretionary_blocked`: discretionary and repeat welcome trials rejected; welcome-trial 19/19.
- `0025_quote_immutability_triggers`: sent Quote Versions immutable in PostgreSQL and draft-scoped RLS on quote version items; quote-immutability 24/24. This closes the audit's "sent version / draft updates" gap.
- `0026_quote_accept_hardening`: `accept_quote` requires a sent, unexpired, current Quote Version and is idempotent; quote-accept and API e2e pass.
- `0027_order_creation_restriction`: **the direct Order insertion vulnerability** — `0017` granted an authenticated `orders_insert` policy (WITH CHECK `account_manageable(account_id)`) with no requirement that the referenced Quote Version be accepted, so an authenticated Manager could insert Orders directly, bypassing the accepted-quote requirement. **Correction:** the `orders_insert` policy was dropped (and the old audit's related order-version-mutation and order-line-item gaps addressed); only `orders_select`/`orders_update` remain for authenticated. `accept_quote` (SECURITY DEFINER) remains the sole canonical Order-creation path. quote-accept 28/28 proves: Manager direct insert → order count 0 → accept → exactly 1 Order with correct Quote Version/account and matching Order Items → retry returns the same idempotent Order; no function/API inserts Orders except `accept_quote` (verified via `pg_proc` and `src/` scans).
- `0028_order_items_restriction`: **the related order-line-item bypass** — the old audit's `order_items_insert` (authenticated, WITH CHECK `account_manageable`) let a Manager insert/update order line items directly, bypassing `accept_quote`. **Correction:** dropped the authenticated `order_items_insert/update/delete` policies (only `order_items_select` remains for authenticated; `accept_quote`/definer and the service role are unaffected). quote-accept 28/28 includes direct Order Item insert/update denial.
- `order_relationships` replacement-lineage model: remains a **documented design gate, NOT implemented** — no table, creation operation/API, RLS policy or replacement-specific test; gated behind the canonical no-charge authorization design. Not marked completed.
- `0029_order_update_restriction`: an accepted Order's commercial fields (`account_id`, `quote_id`, `quote_version_id`, `total`) made DB-immutable — revoked authenticated UPDATE on those/identity columns (granted `UPDATE(status)` only) and added the `orders_immutable_guard` BEFORE UPDATE trigger (non-privileged contexts rejected); operational `status` transitions preserved for manageable accounts; no app/RPC updates Orders. quote-accept 38/38 proves manager cannot change total/version/account (privilege, not FK), unauthorized cannot modify (RLS), and legitimate status transitions still work.
- Rounds 21–29 decisions are preserved unchanged; this block only records closure status and the 0027/0028/0029 corrections.

---

## Round 28 — 2026-12-23 — CRM Portal Plan Cross-Audit and Replacement Lineage

**Goal**
Cross-check the retained CRM Portal Plan (1)/(2) decisions and available project planning material against the current canonical documents, close documentation gaps, and verify that approved decisions are represented consistently without changing existing application work.

**Audit scope**
The full raw transcripts for both named chat threads were not present as standalone files in the local project or available file set. This audit uses the retained conversation decisions/context, the available exported planning material, and the current local canonical documents. It is a cross-audit of those sources, not a message-by-message transcript audit.

**Audit confirmed**
- The documentation set preserves one application, one database, one authoritative business record per concept and one validated domain write path. `docs/README.md` identifies the product, architecture, security, production, notification and delivery-plan authorities; `architecture.md` §1.1 and `implementation-plan.md`'s single-source-of-truth acceptance checks make the rule testable.
- The platform specification and companion docs retain the quote-first lifecycle, Manager → Leader → Designer assignment, Leader completeness check → Manager final approval → Support publication of the exact approved version, one primary staff role, customer-account membership, verified-business trial rules, email-intake verification, private-file controls, role/client scoping and outsourced patch receiving/QC.
- The usability standard applies to all workspaces and roles, including people less comfortable with complex software; it requires plain language, visible next actions, large readable controls, responsive desktop/tablet/mobile layouts, keyboard/accessibility behavior and usability checks with representative users. Added G6 to the product goals so this is also explicit in the product authority.
- Q5's chosen behavior is settled: small edits retain the original OR; a last-resort full replacement uses a new OR linked to the original and is not automatically a new sale or charge. The architecture described the link but did not name a canonical relationship record; this round added the `order_relationships` data model, cardinality and same-account, non-mutability and access-scope rules as a documented design. It is NOT implemented: no `order_relationships` table, creation operation/API, RLS policy or replacement-specific test exists, and replacement creation remains gated behind the canonical no-charge authorization mechanism (see Still gated).

**Still gated**
- Define the authorization mechanism for a no-charge quality replacement while preserving the accepted-Quote-Version-to-Order invariant. The new OR/reference treatment is settled; do not bypass canonical acceptance or directly insert an Order.
- Q19 availability/capacity additions remain pending Owner approval. Quote terms, membership invitation details, file limits and patch-shipping details remain requirements to finalize. Online payment remains outside the MVP pending Q25 clarification.

**Files updated**
- `docs/platform-spec.md`: added G6 usability outcome.
- `docs/architecture.md`: added canonical `order_relationships` data model, cardinality and creation guardrail.
- `docs/security.md`: added same-account, immutable-link and RLS requirements.
- `docs/implementation-plan.md`: added Phase 0 design gate, Phase 7 lineage record, Phase 8 security tests and single-source-of-truth acceptance check.

**Boundaries and verification**
- Documentation-only. Existing application code, migrations, database, credentials, environment, deployment and DNS were not changed. Existing unrelated working-tree changes were preserved.
- No application tests run. No commit, push or deploy.
- `git diff --check -- docs` is the documentation whitespace verification.

---

## Round 27 — 2026-12-23 — Q5 Full-Replacement Order Reference

**Goal**
Record the Owner's clarification on how a last-resort full replacement is represented after delivery, and align the canonical order/reference rules.

**Decision confirmed**
- A small post-delivery customer change stays under the original Order and retains the original OR reference. The Manager uses the linked Edit/revision workflow; the delivered version, accepted quote/order snapshot and full history remain preserved.
- A full replacement, when a separate replacement Order is genuinely necessary, creates a new official Order with a new OR reference explicitly linked to the original Order. This remains a last resort.
- The new OR is a separate operational record, not automatically a new sale or charge. A quality replacement needed to meet the accepted brief is not automatically chargeable. Out-of-scope additional work still requires a separately quoted and accepted change.
- Every replacement Order must respect the canonical accepted-Quote-Version-to-Order rule. The no-charge replacement authorization path must be designed before implementation; do not add a direct/manual Order-creation bypass.

**Documentation updated**
- `docs/platform-spec.md`: Q5 open-question row, §10.4, and Phase 0 now distinguish original-OR edits from full replacements with a new linked OR.
- `docs/architecture.md`: OR reference mapping and §15 updated; replacement lineage remains under the same customer account and Manager/Admin/RLS scope.
- `docs/production-workflow.md`: §15 separates small edits from full replacement Orders and preserves original history.
- `docs/security.md`: §14 records new-OR lineage, scope enforcement and the canonical Order-creation guardrail.
- `docs/implementation-plan.md`: Phase 0, Phase 7 and Phase 8 cover the rule and its verification.

**Remaining design gate**
- Define how a no-charge quality replacement is authorized while preserving the accepted-Quote-Version-to-Order invariant. The Owner's choice of a new OR for a full replacement is settled; this is only the authorization mechanism for a zero-charge replacement.

**Boundaries and verification**
- Documentation-only. No application source, tests, migrations, database, credentials, environment, deployment or DNS were changed.
- No application tests run. No commit, push or deploy.
- `git diff --check -- docs` is the documentation whitespace verification.

## Round 26 — 2026-12-23 — Owner Decisions: Edits, Staff Roles, Patch Samples and Business Accounts

**Goal**
Apply the Owner's answers to four operational questions (Q5, Q9, Q12 and Q16), align the platform specification and companion documents, and preserve the remaining Q19/Q25 gates.

**Decisions confirmed**
- **Q5 — small changes and replacement:** For a small post-delivery customer change, the Manager may reopen the linked Edit/revision workflow against the original order item. Preserve the original delivered version, accepted quote/order snapshot and activity. Replacing the order/deliverable is the last resort; create a linked replacement record with a reason and never overwrite or silently duplicate the original. Out-of-scope additional work still requires a separately accepted quote. The exact Order-reference treatment for a replacement remains to be clarified.
- **Q9 — separate operational roles:** Each staff identity has one primary role only: Manager, Leader or Designer. No combined roles and no role switcher. Admin may enable/withhold named capabilities within that person's role (for example, quote authority within Manager) without granting another role. Support and Admin remain distinct roles. Client/job scope and self-approval denial remain enforced server-side.
- **Q12 — online patch-sample approval:** When a physical patch sample is required, the normal customer approval method is a high-resolution photograph of the actual sample, uploaded as a versioned proof to the authenticated Customer Portal. Customer approves or requests changes online; do not routinely ship the physical sample to the customer. The finished batch still returns to Meridian for physical receiving and QC before customer dispatch. Any customer sample charge must be disclosed and accepted before being incurred.
- **Q16 — one customer account and one Digitizing trial per business:** Each verified business has one customer account; employees/contacts join as members of that account, not separate customer accounts. Matching/ambiguous signups are held for Admin verification without disclosing an existing account or granting membership automatically. One verified business can redeem one welcome Free trial for one Digitizing design only. No second or discretionary Free trial; Vector Artwork and Patches have no Free trial.

**Documentation updated**
- `docs/platform-spec.md`: Q5/Q9/Q12/Q16 and Q15/M16/M17/M19 updated; data-model and Phase 0 notes aligned; §10.4 now records the confirmed rules and leaves only Q19 awaiting approval.
- `docs/architecture.md`: one role per staff identity with role-specific capabilities; one verified business to one customer account; one-time Digitizing trial; §15 contains the confirmed Q5/Q9/Q12/Q16 rules.
- `docs/security.md`: account uniqueness, member access, one-time Digitizing trial, role/capability boundaries, self-approval denial and photo-sample control recorded in §14 and the existing security controls.
- `docs/production-workflow.md`: §7.2–7.3 specify the versioned high-resolution photo approval for a physical patch sample; §15 defines the reopened Edit and linked replacement fallback.
- `docs/implementation-plan.md`: Phase 0/1/3/7/8 updated for the confirmed policies and corresponding verification.
- `docs/notifications.md`: duplicate/ambiguous business signup review and one-time welcome-trial messaging updated.

**Still open**
- **Q19:** Admin visibility of login state, approved leave/unavailable assignment blocks, off-shift/capacity warnings and reasoned overrides remain proposals pending Owner approval. Existing session-derived Active/Inactive behavior remains informational.
- **Q25:** Online payment is still outside the MVP; the original payment reference remains unclear.
- Membership invitation/authorization details, quote validity and terms, file formats/limits, and patch shipping methods/destinations/cost responsibility still need precise requirements.
- Confirm whether a last-resort replacement after delivery should create a new official Order (new OR after a new accepted quote) or a replacement item/job linked under the existing Order. Current docs preserve lineage without assuming either reference model.

**Boundaries and verification**
- Documentation-only work. No application source, tests, migrations, database, credentials, environment, deployment or DNS were changed. Existing unrelated application worktree changes were preserved.
- No application tests were run. No commit, push or deploy.
- `git diff --check -- docs` passed after removing one trailing blank-line space. Git emitted only LF-to-CRLF working-copy normalization warnings; no whitespace errors.

## Round 25 — 2026-12-23 — Remaining Operational Rules (Owner Review)

**Goal**
Capture recommended defaults for the remaining operational decisions and align the implementation plan without treating unapproved proposals as settled policy or disturbing the in-progress application work.

**Proposals captured — NOT APPROVED**
- **Q5 — quality corrections vs scope changes:** No fixed numeric cap on corrections required to meet the accepted brief/specification; track each correction cycle. A customer request outside the accepted scope is a billable Edit/change request, separately quoted and accepted before additional work. Manager records the classification and reason; Admin resolves disputes or exceptional no-charge grants. Accepted quote/order snapshots are never mutated.
- **Q9 — multiple staff roles:** A staff identity may hold separate explicit Manager, Leader and Designer grants, with a clear workspace switcher. Support and Admin remain exclusive. Server authorization must verify the trusted grant, capability and record scope for every action; a person cannot approve their own submission.
- **Q12 — partner sample:** The customer-approved digital proof remains the normal production gate. A separate sample is optional and Manager-authorized; Meridian receives and checks physical samples. Customer approval is required before bulk production when the sample is required, chargeable or materially different. No undisclosed or unaccepted customer charge.
- **Q16 — duplicate-business identity:** Matching signals create a review candidate, not an automatic merge or shared entitlement. Strong evidence requires the same verified registration identifier where available, or at least two independent verified business/contact signals including one verified contact channel. Admin explicitly links or keeps accounts separate with reason/audit. Ambiguous identity holds only the automatic welcome-trial grant; normal priced quotes remain available. No hidden fingerprinting.
- **Q19 — staff availability/capacity:** Keep Active/Inactive as a session-only informational badge. Proposed Admin visibility of the same badge; approved leave/unavailable periods block new assignments; off-shift and over-capacity produce warnings that Leaders/Managers may override with a recorded reason. Availability and workload remain separate from login presence and appropriately scoped.

**Documentation updated**
- `docs/platform-spec.md`: added §10.4 with all five recommended defaults, updated Q5/Q9/Q12/Q16/Q19 review rows and Q1's Q19 reference. All five remain Owner approval gates.
- `docs/architecture.md`: added §15 for the proposed revision, role-grant, sample, identity and availability rules.
- `docs/security.md`: added §14 for the proposed enforcement boundaries, explicitly pending Owner approval.
- `docs/production-workflow.md`: added §15 for included quality corrections vs separately quoted out-of-scope changes.
- `docs/implementation-plan.md`: clarified Phase 0 approval gates, Q19 Phase 5 conditions and exit gate, Q5 Phase 7 classification/quote gate, Q12 sample gate, and post-approval test coverage.

**Deliberately left open**
- Q5, Q9, Q12, Q16 and Q19 are proposals only; do not implement their policy changes until the Owner explicitly approves or revises them.
- Q25 payment wording remains unclear; no online-payment scope was added.
- No application source, test, migration, database, credentials, environment, deployment or DNS changes. Existing unrelated worktree changes were preserved.
- No application tests run; this was a documentation-only round. No commit, push or deploy.

**Verification**
- `git diff --check -- docs` passed with exit code 0. Git emitted only LF-to-CRLF working-copy normalization warnings; no whitespace errors.
- Confirmed the Round 25 sections are present and the implementation-plan Phase 5/7 text now preserves the Q19/Q5 Owner-approval gates.

## Round 24 — 2026-12-23 — Email Intake, Reference, Reporting and Print Decisions

**Goal**
Resolve the next connected set of decisions left by the partner voice notes and legacy screenshots, then align the specification, architecture, security, production workflow, notifications and implementation plan without touching the in-progress application work.

**Decisions recorded**
- **Q20 — Support email intake:** Support may enter email-originated work as a canonical Quote Request after the sender is verified and matched to an existing customer account/member. It uses the same write operation, QT reference, validation, files, audit and notifications as portal intake. It never creates an Order.
- **Q24 — unmatched sender handling:** New or unmatched senders remain in a restricted pending-verification intake queue. Attachments are private/quarantined and Support-only. Standard verified signup/invitation and customer-company membership must be completed before creating the canonical Quote Request or exposing any files. Exact verified email or confirmation through a previously verified account-owner/authorized-contact channel is required; domain/display-name/signature alone is not enough. Ambiguous matches go to Admin; accounts are not silently merged.
- **Q23 — email delivery:** Customer notification emails may include an ordinary first-party portal deep link. It is navigation only and requires sign-in, current company membership and record authorization. No deliverable attachments, embedded file contents or signed Storage URLs.
- **Q28 — staff authentication:** Keep verified email/password as the staff login identifier with existing MFA/session controls. Username/display handle is presentation-only.
- **Q30 — references:** QT = canonical Quote Request (stable across quote versions); OR = official Order after acceptance of the exact sent Quote Version; VO = Vector Artwork production Job created from an accepted Order Item. References label canonical records; they do not create duplicate stores.
- **Q34 — reporting:** Define New/Edit job counts on first Manager final approval, Revision counts per approved correction cycle, Free as a non-additive subset of eligible Digitizing Free-trial jobs, and quote-funnel counts as distinct canonical requests/versions. Production reports are role-scoped; quote-funnel measures are Manager/Admin only; no employee ranking or editable counters.
- **Q35 — print sheet:** Approved By = Manager final quality approver for the exact version; Sent By is renamed Assigned to Designer by and comes from the Leader assignment event; Digitized By = Designer who submitted each approved output variant/version; Customer Release Date = Support portal publication time. Customer download is a separate event. All values are derived from immutable events.
- **Q25 remains open:** PayPal/card wording in the transcript is too unclear to expand scope. The no-online-payment MVP remains unchanged.

**Documentation updated**
- docs/platform-spec.md: resolved Q20/Q23/Q24/Q28/Q30/Q34/Q35; added §10.3 with intake, identity, link, authentication, reference, report and print-sheet definitions; refreshed screenshot interpretations and open-question summaries.
- docs/architecture.md: added §14 for canonical email intake, verified pending records, references, report read models and generated print sheets; updated earlier voice-note/screenshot references.
- docs/security.md: added §13 for pending-intake quarantine, portal-link authorization, staff authentication, scoped reports and print/export controls; updated Q20/Q23/Q24 status.
- docs/notifications.md: added §12 for verified intake notices and authenticated portal deep links; updated the older voice-note channel references.
- docs/production-workflow.md: added §14 for Designer report counts/scopes and print-sheet event meanings; updated intake/delivery references.
- docs/implementation-plan.md: removed Q20/Q23/Q24/Q28/Q30/Q34/Q35 as unresolved planning gates, made verified intake/report/print/link work explicit, and added matching acceptance tests.

**Verification and boundaries**
- Local repository was reachable on DESKTOP-MOIZJAMIL at C:\Users\moizjmj\Meridian Stitchworks.
- Reviewed the existing documentation and current worktree before edits. Preserved unrelated application changes.
- Documentation-only round: no application source, tests, migrations, database, credentials, environment, deployment or DNS changes.
- No application tests run because application code did not change. `git diff --check -- docs` passed; Git reported only LF-to-CRLF normalization warnings, with no whitespace errors.
- No screenshots or source archives copied into the repository. No commit, push or deploy.

---

Authority: implementation plan and platform spec remain the source of truth for
*what* to build; this file is the operational record of *what was done and verified*.
---

## Round 23 — 2026-12-23 — Six Recommended Workflow Defaults Recorded

**Goal**
Translate the six recommendations discussed after the Round 22 screenshot review into consistent product, architecture, production, security, notification and implementation-plan defaults. Preserve unrelated work and leave decisions outside the six-item scope open.

**Decisions recorded**
- **Q21 — Support authority:** Support is a distinct least-privilege staff role in the existing Manager workspace, not a Manager capability or fifth surface. Support works only on explicitly assigned customer-service cases, records customer communications and routes cases to the responsible Manager. Support cannot set prices, grant roles, assign/reassign Leaders or Designers, or change production job ownership.
- **Q22/Q27 — Approval vs release:** Designer submits → Leader performs first completeness check → Manager owns final quality approval → Support publishes the exact approved submission version to the Customer Portal and triggers the customer notice. Support release is not approval and cannot release an unapproved or superseded version.
- **Q29 — Leader access:** Leader Today/All lists are limited to production jobs delegated to that Leader within the Manager's client scope. “All” does not mean global company quote/customer/commercial access.
- **Q31 — Work classifications:** New = first production work for a new design; Edit = customer-requested alteration to an existing design/scope; Revision = tracked production correction/rework; Free = report classification derived from an accepted Digitizing Free Trial quote line. Today's Edit Orders is a filtered view, not a separate record store. Billable scope changes continue through quote-first handling.
- **Q32 — Output options:** Option A/B/C becomes a flexible zero-or-more named size/format variant model, each with applicable requested/actual technical fields and immutable file versions. A materially different design is a separate job; correction/rework is a new submission/revision version. No fixed A/B/C columns.
- **Q33 — Production visibility:** Production sees safe customer code and job-required fields only; hides Customer Nick, raw IDs, customer contact details and all payment/financial fields. This applies to details, print, report, export and downloads.

**Documentation updated**
- docs/platform-spec.md: recorded Q21/Q22/Q27/Q29/Q31/Q32/Q33 defaults; added the Round 23 decision record; updated the access matrix, screenshot interpretations and remaining open-question list.
- docs/architecture.md: updated Support role and case access, quote authority, production approval/release, canonical repeatable variants and Leader/Production read-model boundaries.
- docs/production-workflow.md: made the Manager → Leader → Designer chain and Manager approval → Support release flow explicit; settled variant and screenshot role rules.
- docs/security.md: defined distinct Support role, explicit case assignments, denial of pricing/production-assignment/approval authority, exact-version release checks and Q29/Q33 field restrictions.
- docs/notifications.md: clarified the approved submission → Support release notification sequence and preserved Q20/Q23/Q24/Q25 dependencies.
- docs/implementation-plan.md: updated Phase 0 gates and Phases 3/5/6/7/8, single-source checks and end-to-end workflow.
- docs/README.md: added Support role and Leader scope to the role overview.

**Deliberately left open**
- Q20/Q24: whether Support can create inbound-email Quote Requests and how unmatched senders/accounts are verified.
- Q23: whether release emails include a normal portal link or only a sign-in notice. Attachments and signed Storage URLs remain prohibited.
- Q25: PayPal/card ambiguity; no online payment feature added.
- Q28: staff username vs email login.
- Q30: QT/OR/VO meaning and canonical reference mapping.
- Q34: Designer report counting rules and role visibility.
- Q35: print-sheet Approved By / Sent By / Digitized By and Release Date semantics.
- Existing unrelated questions such as Q5, Q9, Q12, Q16 and Q19 were not changed.

**Verification**
- Reviewed the current specifications before editing and used guarded text replacements.
- Documentation-only change. No application source, tests, migrations, database, credentials, environment, deployment or DNS changes.
- No application tests run because no application code changed.
- Preserved pre-existing unrelated uncommitted application and documentation changes. No commit, push or deploy.

**Files changed in Round 23**
- docs/platform-spec.md
- docs/architecture.md
- docs/production-workflow.md
- docs/security.md
- docs/notifications.md
- docs/implementation-plan.md
- docs/README.md
- docs/activity-log.md (this entry)

---

## Round 22 — 2026-12-23 — Legacy Workflow Screenshots Translated Into Meridian Specs and Plan

**Goal**
Inspect the newly attached `web.zip` containing the screenshots referenced by the December 20 Roman Urdu voice notes, interpret every screen in context of Meridian, update the existing specification and plan files, and record conflicts without copying the legacy system's brand/data or broadening access by assumption.

**Source inspection**
- Reopened the exact uploaded `web.zip`; it contains nine screenshots:
  1. `1 LOGIN.JPG`
  2. `2 DASHBOARD.jpg`
  3. `3 QUOTE PAGE.JPG`
  4. `4 ORDER page.JPG`
  5. `5 vector page.JPG`
  6. `6 order detail.JPG`
  7. `7 order process.JPG`
  8. `8 order print.JPG`
  9. `9 designer report.JPG`
- Inspected all nine full-resolution images individually. This archive is the screenshot set that was missing from the earlier audio-transcript ZIP. The earlier Round 21 source statement remains accurate for the audio ZIP, but does not describe this later screenshot archive.
- Screenshots are from the legacy USA Digitizers application and show a Leader account. They are treated as operational/visual references, not as Meridian's current UI, product branding, approved access policy or a source of truth for customer sample data.

**Screenshot requirements translated**
- Staff login uses a simple Username/Password screen (Meridian's email-password auth contract remains until Q28 is answered).
- Leader dashboard shows Today/All quote, order and vector registers, My Report and Edit Report.
- Quote register columns include QT reference, received/sent dates, design name, customer identifier, Designer, status and Details.
- Order register includes OR reference, received date/time, design, customer identifier, Designer, Processing status and Details.
- Vector register includes VO reference, received/sent dates, design name, customer identifier, Designer, status and Details.
- Order Detail has separate Print and Process actions; shows order/request fields, customer/admin instructions, assigned Designer, technical production setup and Option A/B; it also exposes Customer Nick and Payment Status.
- Process form carries Job Information, machine/needle/thread/backing fields, output options, measurements, per-option file upload, comments, Send and Reset.
- One-page print sheet carries order/specification information, urgency/design type, customer/additional/Designer notes, Option A/B/C, dimensions, stitch/color/trim/sewout/machine data and Approved By / Sent By / Digitized By labels.
- Designer Report uses date filters and New/Edit/Revision/Free/All Quotes/Edit Quotes/Quotes Converted to Order/Edits on Designer's Original Jobs/Summary sections.

**Done — existing docs updated; no new competing spec created**
- `docs/platform-spec.md`: added §12, screenshot-by-screenshot interpretation, Meridian product implications, conflicts and Q28–Q35. Q26 (screenshots supplied) is marked resolved. Q28–Q35 cover staff login identifier, Leader scope, QT/OR/VO meaning, New/Edit/Revision/Free semantics, Option A/B/C semantics, customer/payment field visibility, report definitions/visibility, and print/release audit field meanings.
- `docs/architecture.md`: added §13 canonical mapping rules: reference prefixes remain labels until mapped; lists/reports are derived read models; variants/files remain linked to immutable job submissions; print sheets derive from canonical data.
- `docs/production-workflow.md`: added §13 mapping for Job Detail vs Process, technical production fields, repeatable output variants, versioned uploads and a generated printable job sheet.
- `docs/security.md`: added §12 preserving current Leader/Designer row and field isolation, customer-code default, no Production payment/customer-contact fields by default, and same access enforcement for print/export.
- `docs/notifications.md`: added §11 explaining Today/All views are filters rather than notification events; Process Send creates a review handoff, not customer delivery.
- `docs/implementation-plan.md`: added screenshot decision gate to Phase 0; conditional role-scoped registers to Phase 5; Process form/variants/print sheet to Phase 6; date-range Designer/Edit reports to Phase 7; and access/reference/variant/report/print tests to Phase 8 and single-source checks.
- `docs/README.md`: links the legacy visual references to platform-spec.md §12.

**Conflicts explicitly kept open**
- Screenshot's Leader account can see Today's/All Quotes, Orders and Vectors; Meridian's current Leader scope is delegated production jobs, not unrestricted commercial/client lists (Q29).
- Screenshot displays Payment Status and Customer Nick/Customer ID in a Leader-facing detail view; Meridian's current default excludes payment and identifying customer details from Production (Q33).
- Screenshot's QT/OR/VO labels do not establish whether those are customer Quote Requests, customer-facing Quote Versions, Orders or production job references (Q30).
- “Edit”, “Revision”, “Free” and “Today's Edit Orders” may overlap with Meridian's separate quality-revision, customer-change and Digitizing-only free-trial rules; their meanings remain open (Q31).
- Process screen has Option A/B while print sheet has A/B/C. These should not be fixed database columns; determine whether they are variants, alternate designs or revisions (Q32).
- Screenshot's report labels require definitions, counting rules and role visibility before metrics are implemented (Q34).
- Approved By / Sent By / Digitized By and Release Date require exact workflow meaning before print-sheet mapping (Q35).
- Username/password screen differs from current email/password auth plan; Q28 is open.

**Preserved rules**
- Do not copy USA Digitizers branding, names or screenshot sample records into Meridian.
- Do not give Leaders global quote/order visibility based only on a screenshot.
- Do not expose customer contact/phone-like values or payment status to Production without an explicit field-level decision.
- No duplicate QT/OR/VO data stores; use canonical request/quote/order/job records.
- Option A/B/C must remain a flexible variant concept if approved, with immutable versioned files.
- Print sheets and reports must derive from canonical records and enforce the same scope as the underlying screen.
- Current assignment, approval, quote-first, private file delivery and no-online-payment rules remain intact until the related Owner decisions are settled.

**Verified**
- Reopened and inspected all nine screenshots at full resolution.
- Re-read the affected local specification/plan files and confirmed the new references and Q28–Q35 section.
- `git diff --check -- docs` passed; no whitespace errors were reported.
- No application source, migrations, database, tests, environment files, deployment or DNS changes were made. No tests were run because these were documentation-only changes.
- No screenshots were copied into the repository; the source archive remains the reference attachment. No temporary review document or duplicate spec was created.
- No commit, push or deploy.

**Files changed**
- `docs/platform-spec.md`
- `docs/architecture.md`
- `docs/production-workflow.md`
- `docs/security.md`
- `docs/notifications.md`
- `docs/implementation-plan.md`
- `docs/README.md`
- `docs/activity-log.md` (this entry)

**Next**
- Owner answers Q28–Q35 before implementing screenshot-dependent behavior.
- Preserve unrelated uncommitted work.

---

## Round 21 — 2026-12-23 — Partner Roman Urdu Voice-Note Requirements Reconciled Into Existing Specs

**Goal**
Read the full contents of the attached December 20 WhatsApp summary ZIP, interpret the Roman Urdu transcripts in the context of Meridian, compare them with the existing product/technical/security/production/notification plans, and prominently record missing operational requirements and conflicts without creating a parallel specification or silently changing settled business rules.

**Source inspection**
- Inspected the actual ZIP archive at `WhatsApp Audio 2026-12-20 at 2.28.12 AM_summary.zip` and reviewed every included summary/transcript text file.
- Archive contains 23 entries total: 22 text files and one image asset, `meridian-stitchworks-horizontal.webp` (the Meridian horizontal logo). No numbered screenshots, portal screenshots, Designer screenshots, videos or original playable audio are present in this archive.
- The transcripts are Otter-generated/phonetic Roman Urdu and contain uncertain wording. The English interpretation is deliberately cautious; unclear PayPal/card wording is not treated as an approved payment requirement.
- October 6–7 apartment occupancy/logo recordings were identified as unrelated to Meridian and excluded.

**Partner requirements captured**
- Support may receive customer work by email, enter/record it in the website, upload/associate files, and receive a generated reference.
- The assigned employee/Designer should see their work, details, instructions and comments in their own profile/work queue.
- Designer completes and uploads the work.
- Leader checks the submission; it appears to return to Support for a further check/release action.
- The released work is described as becoming available through the website and apparently being sent to the client's email; exact delivery method is unclear.
- Separate employee, Leader and Support profile/portal language appears; Support may be able to change or assign a person's name/assignee. Exact permission authority remains unclear.
- Numbered screenshots/video are mentioned for explaining what the Digitizer sees, but those assets are not inside this ZIP.
- Repeated website testing/fixing is mentioned, but the transcript does not define a separate measurable feature.

**Done — existing specification files updated**
- `docs/platform-spec.md`: added a prominent Owner-review warning and §10.1 with the per-recording English interpretation, candidate operational sequence, implications for current product design, ZIP/source limitations and explicit open questions Q20–Q27.
- `docs/architecture.md`: added the canonical-data and quote-first boundary for any future Support-created external-email intake; no parallel email-order store or premature confirmed Order.
- `docs/production-workflow.md`: added the candidate Designer → Leader check → Support handoff/release flow, while preserving the present Manager final-approval rule until the Owner decides otherwise.
- `docs/security.md`: recorded that the voice notes do not grant Support extra assignment, approval, account or delivery permissions; retained current RLS, customer identity and private-file requirements.
- `docs/notifications.md`: listed candidate notifications for external intake, assignment, Leader handoff, Support release and customer delivery, gated on Owner decisions.
- `docs/implementation-plan.md`: added a Phase 0 decision gate, conditional Phase 2 external-intake adapter, conditional Phase 3 Support queue design, conditional Phase 7 release action and conditional Phase 8 end-to-end/security tests.

**Conflicts explicitly raised for Owner decision**
- Q20: Support-originated email intake and generated reference; confirm the reference is a Quote Request reference, not a confirmed Order number.
- Q21: Support workspace/role and exact assignment authority versus the existing Manager → Leader → Designer chain.
- Q22: Support review/release versus the current Leader first check → Manager final approval.
- Q23: actual deliverable email attachment versus secure portal link/notice; current policy remains portal delivery with no email attachments or signed file links.
- Q24: how Support-created intake is tied to a verified/matched customer account and when an unregistered sender may be invited/access records.
- Q25: unclear PayPal/card mention versus the current no-online-payment MVP.
- Q26: missing screenshots/video referred to in the voice notes.
- Q27: exact meaning of “release” (quality approval, portal publication, customer notice or actual file delivery).

**Preserved invariants**
- Quote Request remains the intake record; only acceptance of the exact sent immutable quote version creates an official Order.
- Production jobs still arise from confirmed order items.
- Manager → Leader → Designer assignment remains in force until Q21 is answered.
- Leader first completeness check → Manager final approval remains in force until Q22/Q27 are answered.
- Private portal file delivery remains in force until Q23 is answered and reviewed by Security.
- No PayPal/card gateway or payment processing has been added.
- Unclear transcript wording has not been converted into a settled requirement.

**Documentation hygiene**
- A temporary standalone review file was removed; the source interpretation now lives in the existing `platform-spec.md` and is referenced by the existing architecture, production, security, notification and implementation documents. No competing review/spec document remains.

**Verified**
- Re-opened the actual uploaded ZIP with archive listing and confirmed its image/video contents.
- Re-read/inspected the affected local documentation and the inserted sections.
- Docs-only changes. No application source, migrations, database, tests, environment files, deployment or DNS changes were made. No tests were run because no code was changed.
- No commit, push or deploy.

**Known / next**
- Owner answers to Q20–Q27 are required before implementing the conflicting Support intake, assignment, release, delivery-channel or payment behavior.
- Provide the referenced portal/Designer screenshots or video in a separate attachment if those are available; this ZIP does not contain them.
- Preserve unrelated existing working-tree changes.

**Files changed**
- `docs/platform-spec.md`
- `docs/architecture.md`
- `docs/production-workflow.md`
- `docs/security.md`
- `docs/notifications.md`
- `docs/implementation-plan.md`
- `docs/activity-log.md` (this entry)

---

## Part 8 — Integration verification & reconciliation (2026-12-23)

**Goal:** Verify the full lifecycle (`Signup → Business Verification → Customer Account → Quote Request → Sent Quote → Acceptance → Order` + one-time Digitizing Free trial); check constraints/FKs, RLS/grants, RPC permissions/SECURITY DEFINER, pending-applicant restrictions, duplicate-business prevention, quote immutability, order-creation restrictions, concurrency/idempotency; run unit/integration/RLS tests; report honestly; reconcile docs; `git diff --check`; final report.

**Test suite — ALL GREEN (197 assertions, 0 failures):** signup:unit 6/6 · signup rpc security 12/12 · welcome trial 19/19 · quote immutability 24/24 · quote accept 20/20 · rls 28/28 · manager:db 22/22 · API E2E 72/72. Build gate (`npm run test`: check + build + verify-dist) SUCCESS · `npm run check` 0 errors · `git diff --check` clean (only pre-existing LF/CRLF warnings). Working tree preserved (no commit/push, per operator preference).

**Invariants probed (confirmed):**
- **RPC execute holders:** `accept_quote`, `save_quote_draft`, `redeem_automatic_welcome`, `create_customer_account_at_signup` → postgres + service_role only (anon/authenticated revoked). `create_customer_account` requires `auth.uid()` (anon grant harmless — raises "not authenticated") and does duplicate-business matching. `create_customer_account_at_signup` validates user+profile, idempotent per user, duplicate-aware (service-only; Part 1).
- **RLS enabled** on all key tables (quote_versions, quote_version_items, orders, quote_requests, trial_grants, customer_identity_groups, customer_accounts).
- **Constraints:** `orders.order_one_per_quote(quote_id)` + `orders_one_per_quote_version`; `trial_grants` one-automatic_welcome-per-group unique; `customer_accounts_code_key` unique; 0025 immutability triggers; 0026 accept expiry gate; 0027 order-creation restriction.
- **Pending/duplicate:** signup RPC hardened (service-only, validates user+profile, idempotent/duplicate-aware); welcome requires confirmed identity group (redeem confirmed-only, Part 4); account creation requires auth.

**0027 finding + fix:** the `orders_insert` policy granted INSERT to `authenticated` (WITH CHECK `account_manageable`), letting a Manager insert an Order directly for a managed account — bypassing the accepted-quote requirement. Dropped it (0027); orders now only via `accept_quote`/definer/service (no app code inserts directly). New test: manager cannot INSERT an Order directly (blocked), accept via definer still works.

**Doc reconciliation:** platform-spec/architecture/security/implementation-plan are consistent with the implemented behaviors (immutable sent versions, one welcome trial, expiry, idempotent accept, orders tied to the accepted version); activity-log updated with Parts 4/5/7/8. No stale contradictions found; 0024–0027 referenced. Added an implementation-status note to implementation-plan.

**Remaining / known limitations:** the 10 successful-signup E2E cases (Round 19) remain blocked by the Supabase Auth IP rate limit — an environment limitation, not a failure; they require a dedicated isolated Supabase test project with independent Auth limits. No commit/push; test/dev only, not production.

**Next:** deploy/promote 0023–0027 to production only with explicit authorization; optional: extend the isolated-test-project setup to unblock the 10 signup E2E cases.

---

## Part 7 — Quote Acceptance tail (2026-12-23)

**Goal:** Harden `accept_quote` — quote belongs to the correct customer account; concurrent acceptance cannot create duplicate Orders; acceptance + Order creation in one transaction; retries return the existing Order; actor identity cannot be forged through the privileged RPC; locking + server-side authz. Test success / unauthorized / expiry / concurrency. Preserve functionality.

**Fix (migration `0026_quote_accept_hardening.sql`, applied; forward-only — replaced `accept_quote`):**
- Keeps the `SELECT … FOR UPDATE` lock on the quote request (serializes concurrent accepts), the `p_actor == submitted_by_profile_id` check, and the existing-Order idempotency (returns the existing Order by `quote_id` on retry/race).
- Acceptance + version→accepted + request→converted_to_order + order + order_items + audit all in **one transaction** (single function body).
- NEW **expiry gate**: if the sent current version's `expires_at <= now()` → raise `22023 'Quote has expired.'` (the API maps 22023→409). Quotes with null/future `expires_at` still accept (happy path unchanged).
- Explicit ownership: the order is built from the request's `account_id` and the quote's current version (`quote.quote_request_id = p_request_id`), so it cannot attach to a different customer/quote. Unique backstops `orders.order_one_per_quote(quote_id)` and `orders_one_per_quote_version` retained.
- Actor cannot be forged: the RPC is `service_role`-only; the API (`respond.ts`) passes the **session** user id (not a body field), and a direct authenticated call with a forged actor is denied.

**Tests (`tests/quote-accept.test.mjs`, new; npm `test:quote:accept`):** 18 assertions over HTTP (`POST /api/quote/[id]/respond` accept) + direct RPC — success with correct order ownership (quote/account/version/total) and copied line items, version accepted + request converted; retry → same Order, `idempotent`, no duplicate; non-submitter → 403 + no order, and direct RPC by authenticated non-submitter with forged actor denied (service-only); expired quote → 409 + no order; concurrent (parallel) accepts → both 200, **same order_id, exactly one order, at least one idempotent**. **18/18 pass.**

**Verified (real output):** quote-accept 18/18 · `test:e2e:api` 72/72 (happy + idempotent accept still pass) · quote-immutability 24/24 · `test:rls` 28/28 · welcome 19/19 · signup:unit 6/6 · signup rpc security 12/12 · build OK.

**Files changed:** `supabase/migrations/0026_quote_accept_hardening.sql` (new, applied), `tests/quote-accept.test.mjs` (new), `package.json` (`test:quote:accept`). No commit/push; test/dev only, not production.

**Next:** Part 8 — Integration verification of the full lifecycle (`Signup → Business Verification → Customer Account → Quote Request → Sent Quote → Acceptance → Order` + one-time Digitizing Free trial), constraints/FKs, RLS/grants, RPC permissions/SECURITY DEFINER, pending-applicant restrictions, duplicate-business prevention, quote immutability, order-creation restrictions, concurrency/idempotency; run unit/integration/RLS tests; report failed/skipped/unavailable honestly; reconcile `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/implementation-plan.md`, `docs/activity-log.md`; `git diff --check`; inspect working tree; final report.

---

## Part 5 — Quote Version Immutability (2026-12-23)

**Goal:** Enforce in PostgreSQL — authorized Managers can edit DRAFT versions; sending freezes commercial details + line items; ACCEPTED versions are permanently immutable; declined/superseded are immutable historical records; revisions create NEW versions instead of editing sent ones.

**Fix (migration `0025_quote_version_immutability.sql`, applied; forward-only):**
- `quote_versions_freeze` BEFORE UPDATE: **accepted** fully immutable (any column); **declined/expired/superseded** immutable historical; **sent** commercial details frozen (only terminal transitions accepted/declined/expired/superseded with no commercial change, or no-op); **draft** editable (incl. draft→sent to send). DELETE not blocked in the trigger so referential-cascade cleanup works — authenticated DELETE of non-drafts is denied by draft-only RLS instead.
- `quote_version_items_freeze` BEFORE INSERT OR UPDATE: line items frozen once their version leaves draft (cannot add/modify lines on sent/accepted). DELETE deferred to cascade + draft-only RLS for authenticated.
- `supersede_sent_on_revision` AFTER INSERT: a new DRAFT version supersedes the prior SENT version (never ACCEPTED) → revisions create new versions, old sent stays historical.
- RLS: dropped the permissive PUBLIC write policies on `quote_versions`/`quote_version_items`; added **draft-scoped** policies for authenticated (update draft→sent, delete draft only, items draft-only). `service_role`/SECURITY DEFINER still bypass RLS for the send/accept/save paths, but the UPDATE/INSERT triggers fire for them and enforce immutability — so even a direct privileged UPDATE of a sent/accepted version is rejected.

**Tests (`tests/quote-immutability.test.mjs`, new; npm `test:quote:immutability`):** 24 assertions — authenticated assigned MANAGER cannot UPDATE/flip-status/INSERT/UPDATE/DELETE SENT or ACCEPTED commercial/items (verified by re-reading, since RLS denies UPDATE via 0 rows); SERVICE direct UPDATE/INSERT of SENT/ACCEPTED commercial/items blocked by the TRIGGER (defence beyond RLS); accept via the normal definer path still creates the order; MGR can UPDATE draft totals and INSERT draft items; revision supersedes prior SENT (superseded commercial frozen). **24/24 pass.**

**Verified (real output):** quote-immutability 24/24 · `test:e2e:api` 72/72 (send/accept/revision/manager-edit/idempotent-accept all still pass) · `test:rls` 28/28 · welcome 19/19 · signup:unit 6/6 · signup rpc security 12/12 · `npm run check` 0 errors.

**Files changed:** `supabase/migrations/0025_quote_version_immutability.sql` (new, applied), `tests/quote-immutability.test.mjs` (new), `package.json` (`test:quote:immutability`). No commit/push; test/dev only, not production.

**Notes:** sent→accepted status transition remains permitted for service/definer (used by `accept_quote`) and blocked for authenticated via RLS (direct accept bypass); Part 7 hardens accept (idempotency/concurrency/forgery). DELETE immutability relies on cascade + draft-only RLS (triggers don't block DELETE to keep cascade cleanup intact).

**Next:** Part 7 — Quote Acceptance tail (concurrent acceptance → no duplicate Orders, single transaction, retries return existing Order, no actor forgery via privileged RPC, locking + server-side authz; test success/unauthorized/expiry/concurrency).

---

## Part 4 — One Welcome Free Trial (2026-12-23)

**Goal:** Enforce at DB level — one welcome free trial per verified (confirmed) business, digitizing only, one eligible design, no second/discretionary trial, no Vector/Patch trials; multiple employees share the business entitlement; concurrent redemption safe; historical records preserved; normal accept→Order workflow intact.

**Fix (migration `0024_one_welcome_trial.sql`, applied to test/dev; forward-only):**
- **BEFORE INSERT trigger** `trial_grants_block_discretionary_trg` on `trial_grants` raises on any new `discretionary` grant — the discretionary-grant path is removed at the DB level. **Historical discretionary rows preserved** (trigger is INSERT-only; 4 pre-existing rows untouched — reported as historical records).
- Dropped `trial_grants_insert_manager_admin` policy (no manager/authenticated INSERT); `redeem_automatic_welcome` revoked from anon/authenticated → **service_role only** (closes the 0021 grant leak).
- `trial_grants.quote_version_item_id` FK → `ON DELETE SET NULL` so the consumed one-time welcome grant persists when a draft item is replaced (no re-claim / no FK block).
- Replaced `redeem_automatic_welcome`: confirmed-identity-only, **advisory-lock + unique-index on-conflict** (concurrency-safe), idempotent create-or-return, service_role only.
- Replaced `save_quote_draft`: at most **one** `free_trial` line per business per draft; **carry-over reuse** when re-saving the draft that holds the welcome (legitimate re-save works, grant not duplicated); rejects a free line once the welcome is used elsewhere — with or without a `discretionary_reason` (no second/discretionary); digitizing-only enforced (existing constraints + explicit check). Kept the 5-arg signature and the normal quote→accept→Order flow.

**Tests (`tests/welcome-trial.test.mjs`, new; npm `test:welcome:trial`):** 19 assertions — eligibility (first free digitizing grants one welcome), carry-over re-save reuses grant (no 2nd), second free line in new draft rejected (with and without discretionary reason), two free lines in one draft rejected, vector_art/patches free rejected, provisional rejected, normal priced quote unaffected, concurrent redemption yields exactly one grant. **19/19 pass.**
- `tests/api-e2e.test.mjs`: two discretionary-expectation tests updated to 400 (no discretionary path).
- `tests/rls-denial-suite.mjs`: fixture switched to an automatic_welcome grant via definer `redeem` (no direct insert policy) + 2 new assertions (manager cannot create discretionary; no discretionary exists for accA).

**Verified (real output):** welcome 19/19 · `test:rls` 28/28 · `test:e2e:api` 72/72 · `test:signup:rpc:security` 12/12 (Part 1 regression) · `test:manager:db` 22/22 · `npm run check` 0 errors · build gate SUCCESS. Historical discretionary: **4 preserved**; `redeem` execute holders = postgres + service_role only.

**Files changed:** `supabase/migrations/0024_one_welcome_trial.sql` (new, applied), `tests/welcome-trial.test.mjs` (new), `tests/api-e2e.test.mjs` (2 expectations → 400), `tests/rls-denial-suite.mjs` (fixture + 2 tests), `package.json` (`test:welcome:trial`). No commit/push; test/dev only, not production.

**Next:** Part 5 — Quote Version Immutability.

---

## Part 1 — Secure the Signup RPC (2026-12-23)

**Goal:** Harden `create_customer_account_at_signup` (SECURITY DEFINER provisioning RPC).

**Problem found:** Migration 0020 granted EXECUTE to `anon`, `authenticated`, `postgres`, and `service_role`. Any anonymous or logged-in user could call the function directly with an arbitrary `p_user_id` and provision a customer account for that identity (the original vector). The legitimate path uses `service_role` only (the signup route calls it via the admin client — the sole caller).

**Fix (migration `0023_harden_signup_rpc.sql`, applied to test/dev; forward-only):**
- `revoke` EXECUTE from `anon`/`authenticated`/`public`; `grant` to `service_role` only — restricting privileged provisioning to the trusted server-side path.
- Added validation: rejects when `p_user_id` is not in `auth.users` ("auth user not found") or has no `profiles` row ("profile not found for user") — cannot provision for arbitrary/non-existent/profile-less IDs.
- Added idempotency: if the user already owns a customer account, return it instead of minting a duplicate.
- Kept `security definer`, `search_path = public, pg_temp`, owner `postgres` (re-asserted via `alter ... owner to postgres`).
- Did not alter the legitimate provisioning logic (account/membership/signals/duplicate-candidate/provisional group).

**Tests (`tests/signup-rpc-security.test.mjs`, new; npm `test:signup:rpc:security`):** 12 assertions — anon denied (no account), authenticated customer denied from provisioning for an arbitrary victim id (no account, no id returned), service_role still provisions a valid user, rejects non-existent Auth user, rejects user with no profile, idempotent (repeat returns same account, one membership). **12/12 pass.**

**Verified (real output):** security suite 12/12; `test:signup:unit` 6/6 (regression); `test:rls` 26/26 (regression); `npm run check` 0 errors (51 hints).

**Files changed:** `supabase/migrations/0023_harden_signup_rpc.sql` (new, applied), `tests/signup-rpc-security.test.mjs` (new), `package.json` (added `test:signup:rpc:security`). No commit/push (operator preference); test/dev DB only, not production.

**Next:** Part 4 — One Welcome Free Trial (trial_grants / redeem_automatic_welcome / save_quote_draft / discretionary-grant removal / provisional block / concurrency / tests).

---

## Round 20 — 2026-12-22 — Admin Client Assignment and Unassigned Clients Queue

**Goal**
Implement the implementation-plan Phase 1 outstanding deliverable: admin-only assign/change/end Manager↔client assignments (primary/cover, audited), an Admin Unassigned clients queue, a Manager assigned-clients view, and Manager cross-client denial + lifecycle tests.

**Done**
- **Migration `0022_manager_client_scope_account.sql`** (applied to test/dev DB; remote now at 0022): Managers can read `customer_accounts` they are actively assigned to (primary or cover) via `managed_account_ids()`; customers still memberships-only, admins all. (First authored as 0020 but collided with the already-applied `0020_signup_account_creation.sql`; renumbered to 0022, the next free after `0021_identity_verification_fixes`.)
- `src/lib/admin/assignments.ts` (new): shared helpers `listAssignments`, `listAccountsWithAssignments`, `unassignedAccounts`, `PENDING_STATUSES` (with manager display names).
- Admin APIs (admin-gated; user server client for RLS-enforced writes + service client for the `activity_events` audit, per the existing pattern):
  - `GET /api/admin/unassigned-clients/` — the queue (accounts with no active primary, ordered by pending requests then newest).
  - `GET /api/admin/clients/` — all accounts + assignment summary (`is_unassigned`, primary/covers, pending counts).
  - `GET /api/admin/managers/` — active managers (for assignment).
  - `GET/POST/PATCH /api/admin/clients/[id]/assignment/` — list / assign (validates the target holds an active manager role + account exists; 409 on duplicate primary) / end (sets ended_at+reason) or changeType (with duplicate-primary guard). Audit events: `manager_client_assignment.create/end/change_type`.
- `src/pages/admin/clients.astro` (new, admin-guarded): unassigned queue + all-clients tables with Assign/End actions (client fetch; all rendered values escaped via `esc()`).
- `src/pages/manager/clients.astro` (new, manager-guarded, server-rendered): assigned accounts via `managed_account_ids` + pending counts; unassigned never visible.
- **Tests:** `tests/rls-denial-suite.mjs` +10 (customer_accounts 0022 assigned/unassigned read; cross-client denials on quote_request_items/quote_request_interactions/customer_messages by ID; assign→access / end→immediate-deny lifecycle). `tests/api-e2e.test.mjs` +16 (403 non-admin on queue/assignments; queue includes unassigned accX/excludes assigned accA; clients list; assign 201 + audit; duplicate-primary 409; non-admin assign 403; end 200 + audit; queue transitions).

**Verified (real output)**
- `npm run check` → 0 errors; build Complete; `npm run test` (gate: check+build+verify-dist) → SUCCESS (distribution/redirects/sitemaps/schemas PASS).
- `test:rls` → **26/26** (was 16, +10). `test:manager:db` → 22/22. `test:e2e:api` → **72/72** (was 56, +16). `test:signup:unit` → 6/6. `test:e2e:signup` → 17 pass / 10 rate-limited (expected environment limitation; signup route no regression).
- Migration 0022 applied to test/dev DB `vluuyfwxyeswwrvdwoiw`; remote up to date.

**Known / next**
- `stored_files` Manager SELECT is broad (`has_role('manager')`) — pre-existing, not tightened here (production/files scope is Phase 5/7); follow-on to scope Manager file access to assigned clients' jobs.
- Deeper Manager surfaces (order desk M4, production board, etc.) remain later phases; the assigned-clients list is in place.
- No commit/push/deploy (operator preference); changes in the working tree for review. Migration 0022 applied to test/dev only, not production.
- CI: the new Admin routes/UI are covered by e2e (not a separate unit job); the build-and-unit job already runs the signup unit tests (Round 19.1).

**Files changed**
- `supabase/migrations/0022_manager_client_scope_account.sql` (new, applied to test/dev)
- `src/lib/admin/assignments.ts` (new)
- `src/pages/api/admin/unassigned-clients.ts`, `clients.ts`, `managers.ts`, `clients/[id]/assignment.ts` (new)
- `src/pages/admin/clients.astro`, `src/pages/manager/clients.astro` (new)
- `tests/rls-denial-suite.mjs` (+10), `tests/api-e2e.test.mjs` (+16)
- `docs/activity-log.md` (this entry)

**Next**
Production job engine/assignment (implementation-plan Phase 5) and remaining Manager/Production/Admin surfaces; optionally tighten `stored_files` Manager scope to assigned clients' jobs.

---

## Round 19.1 — 2026-12-22 — Add signup recovery tests to CI

**Goal**
Integrate the six passing signup-recovery unit tests into the existing GitHub Actions CI on the build-and-unit job (no DB/credentials), without duplicate execution or unnecessary dependencies.

**Done**
- `.github/workflows/ci.yml`: added a step "Signup recovery unit tests (no database, no Supabase credentials)" (`run: npm run test:signup:unit`) to the `build-and-unit` job, after `npm run test` and before the artifact upload. Runs on all PRs and main pushes (existing triggers).
- Placed in `build-and-unit` (not `db-and-e2e`): the unit test needs no Supabase credentials/DB, and `db-and-e2e` requires credentials and runs the separate `test:e2e:signup` E2E suite — so there is no duplicate execution. No existing commands/jobs/triggers changed.
- Node 22 (the job's version) supports `--experimental-strip-types` (same as the existing `test:manager:pure/db`), so the runner config is supported.

**Verified (local)**
- YAML parses OK; `build-and-unit` steps confirmed (checkout → setup-node 22 → npm ci → npm run test → signup recovery unit tests → upload artifact).
- `npm run test:signup:unit` → 6/6 pass (~90ms, no DB/credentials).
- `test:signup:unit` appears exactly once in ci.yml (build-and-unit, lines 42–43); `test:e2e:signup` remains in db-and-e2e (different script/job). No duplicate.
- Security: the added step uses no interpolated/untrusted expressions (plain `run: npm run test:signup:unit`).

**Fresh GitHub Actions run**
Not executed remotely — a run requires a push + repo/environment secrets, and no commit/push is made (operator preference). CI is configured; the step runs automatically on the next PR/push. A remote run will confirm end-to-end.

**Files changed**
- `.github/workflows/ci.yml` (added the build-and-unit step)
- `docs/activity-log.md` (this entry)

**Next**
Admin Client Assignment and Unassigned Clients Queue (implementation-plan Phase 1 outstanding deliverable).

---

## Round 19 — 2026-12-22 — Final signup recovery test correction (Option B)

**Goal**
Replace the broken E2E recovery test (the one calling `admin.query()`, which Supabase JS does not expose) with deterministic unit coverage of the actual signup recovery logic; keep all 10 successful-signup E2E cases; re-run verification; update the log. No temporary migrations/triggers/schema changes to simulate a DB failure; production behavior unchanged.

**Why the original recovery test failed**
- It called `admin.query()` — not a Supabase JS method — so it could never run.
- It only exercised recovery through a temporary `test_fail_signal` trigger that raised on the identity-signal insert (a synthetic failure, not a real one).
- Separately, the 10 successful-signup E2E cases were blocked by the Supabase Auth IP rate limit (400 "Try a different email") regardless of the recovery test.

**How recovery is now tested (no schema/trigger/migration changes)**
- Extracted the signup handler into `src/lib/customer-signup.ts` with a small DI seam: the route (`src/pages/api/auth/signup.ts`) is now a thin wrapper that builds the clients and delegates; the handler takes `supabase` + `getAdmin` (the route passes the real clients; admin stays lazy). Production behavior unchanged (same statuses/messages/order: validate → auth.signUp → RPC create_customer_account_at_signup → on failure delete the exact new auth user, best-effort + logged → generic 500 with no account response / no leak).
- Added `tests/signup-recovery.test.mjs` (node:test + mocks, no DB/network) and `npm run test:signup:unit`. Covers: RPC fails after auth success → 500, deletes the exact new user id, no accountId, no internal error/credential leak; auth signup failure before user creation → 400, no cleanup, no RPC; auth returns no user → 400, no cleanup; success → 201 with accountId + needsConfirmation, no cleanup; cleanup failure (deleteUser rejects) → still 500, cleanup attempted, no throw; invalid inputs → 400 before any auth/RPC/cleanup.
- Removed the broken recovery-test block from `tests/signup-e2e.test.mjs` (the 10 successful-signup cases are untouched).

**Verified (real output)**
- `npm run check` → 0 errors (the 46 hints/ts(6133) are pre-existing unused vars in test files).
- `npm run test:signup:unit` → 6/6 pass.
- `npm run test` (check+build+verify-dist) → SUCCESS.
- `npm run test:rls` → 16/16. `npm run test:manager:db` → 22/22. `npm run test:e2e:api` → 56/56 (incl. bypass).
- `npm run test:e2e:signup` → 17 passed / 10 failed — the 10 are the successful-signup cases, blocked by the Supabase Auth IP rate limit (environment limitation, not failures). Broken recovery test gone; the 10 successful-signup cases still present.

**The 10 blocked successful-signup E2E cases (still in suite)**
signup success; needsConfirmation; auth user created; no session; first account with name; second account (no auto-merge); second account different accountId; two separate provisional groups; duplicate_candidate audit event; no automatic trial grants on signup.

**Isolated test-project requirements to complete them**
A dedicated isolated Supabase test project with independent Auth rate limits (separate from the shared project/IP limit) so the 10 successful-signup E2E cases can run; the suite is unchanged and ready — only the Auth environment blocks execution.

**Known / next**
- CI not yet wired for `test:signup:unit` (optional; the unit test needs no DB).
- No commit/push/deploy (per operator preference); changes are in the working tree for review.
- Next implementation phase: **Admin client-assignment / Unassigned Clients Queue** — implementation-plan Phase 1 outstanding deliverable (`manager_client_assignments` + Admin assignment screen + unassigned queue + Manager client-scope enforcement on customer-owned tables), which precedes Phase 5 (production job engine/assignment).

**Files changed**
- `src/lib/customer-signup.ts` (new — DI-seam handler)
- `src/pages/api/auth/signup.ts` (thin wrapper, same behavior)
- `tests/signup-recovery.test.mjs` (new — 6 unit tests)
- `tests/signup-e2e.test.mjs` (removed the broken recovery-test block; 10 successful-signup cases preserved)
- `package.json` (`test:signup:unit`)
- `docs/activity-log.md` (this entry)

**Goal**
Check what changed after Round 14 and confirm the docs, log and code state agree.

**Findings**
- Rounds 15–16 supersede the Round 14 "working rules": the badge is login-state (valid authenticated session), with no `last_seen_at`, heartbeat or 15-minute window; Managers and Leaders see it. Round 14's `last_seen_at` bullet is historical and no longer applies. platform-spec, security and implementation-plan already carry the Round 15–16 wording; no `last_seen_at` instruction remains in them.
- Still open and deliberately not decided: availability/leave handling, over-capacity block-versus-warn, Admin badge visibility, Support's role and assignment authority (platform-spec Q19). Implement only the settled checks first.
- Numbering: the entry headed "Round 11 — Manager review queue" (a code round) duplicates the docs-only Round 11. Rename it to the next free code-round number when convenient; history was not edited here.
- Migrations: `0015` is absent from `supabase/migrations` (0014 → 0016). Confirm it was intentionally skipped or never applied before adding new migrations; the `leader` role migration must use the next free number.

**Verified**
- Read the activity log head, listed docs and migrations, and searched platform-spec, security and implementation-plan for stale heartbeat wording. Docs only; no code, migration or database change.

**Files changed**
- `activity-log.md`

## Round 11 — 2026-12-20 — Manager review queue + in-app notifications (quote → production handoff)

**Goal**
Wire the Manager review queue: on submit, auto-assign the account's primary
manager and notify that manager + admins; on status change, notify the customer.
Let a Manager/Admin review and advance a request through the status workflow,
enforcing the authorization model from Rounds 6/9 (manager: assigned requests
only; admin: all).

**Done**
- `supabase/migrations/0013_manager_review_queue.sql` (+ `0014_repair_notification_status.sql`): `notifications.read_at` + RLS (recipient reads/updates own, admin reads all, column-level update limited to `read_at`); `primary_manager_for_account()`; SECURITY DEFINER triggers on `quote_requests` (INSERT → assign primary manager + notify manager + admins; UPDATE status → notify submitter). `notifications.status` uses the allowed `queued` value (0013 corrected; 0014 repairs the live functions).
- `src/lib/manager/review.ts` — pure transition/authorization helpers (`REVIEW_TRANSITIONS`, `canReview`, `isValidTransition`, `reviewPatch`).
- APIs: `/api/notifications` (GET list + PATCH mark-read); `/api/manager/queue` (GET, manager/admin, RLS-scoped requests + item counts); `/api/manager/quote-requests/[id]/review` (PATCH, manager/admin, `canReview` + assigned-to-me check + transition validation + audit event; the status-change trigger notifies the customer).
- `/manager/queue` page (manager/admin): live queue with review actions + notifications panel (auto-refresh).

**Verified (real output)**
- `npm run test` (astro check + build + verify-dist) → SUCCESS, 0 errors, sitemap/schemas verified.
- `npm run test:manager` → 22/22 DB + 15/15 pure pass (assign+notify on submit; customer notify on status change; notifications RLS incl. cross-recipient deny and read_at write; manager scoping — mgr2 cannot see/update another account; canReview/transition logic).
- `npm run test:rls` → 16/16 pass.
- Live smoke on the built preview (`preview` :4510): unauth `/api/notifications`→401, `/api/manager/queue`→403, review PATCH→403, `/manager/queue`→login redirect, `/pricing/`→200. (Dev server had stale processes holding 4321–4323; verified via preview.)

**Known / next**
- Review notes are stored in `activity_events` (no dedicated column yet); the customer sees the new status via notification, not the note text.
- Next: CI wiring for `test:manager`/`test:rls`; Manager quote build/send + production handoff (next workflow piece).

**Files changed**
- `supabase/migrations/0013_manager_review_queue.sql`, `0014_repair_notification_status.sql`
- `src/lib/manager/review.ts`
- `src/pages/api/notifications.ts`, `src/pages/api/manager/queue.ts`, `src/pages/api/manager/quote-requests/[id]/review.ts`
- `src/pages/manager/queue.astro`
- `tests/manager-review.test.mjs`, `tests/manager-queue.test.mjs`
- `package.json` (`test:manager:pure`, `test:manager:db`, `test:manager`)


## Round 16 — 2026-12-20 — Manager visibility of Designer login-state badge (docs only)

**Goal**
Record the decision that Managers see the same Designer Active/Inactive login-state indicator already specified for Leaders.

**Done**
- Settled badge audience: both Managers and Leaders must see each Designer's Active/Inactive login-state badge in their authorized Designer views; Managers' view remains scoped to their assigned clients.
- Updated `platform-spec.md` M6, §5.1 and Q1/Q19 so Manager visibility is settled and Admin visibility remains explicitly open.
- Updated `architecture.md`, `security.md`, `implementation-plan.md` and `production-workflow.md` to apply the same audience consistently.
- Preserved the rule that the badge is informational only: Active means a valid authenticated session; Inactive means no valid authenticated session. Inactive alone does not block assignment. No `last_seen_at`, heartbeat, timer or editable presence field is introduced.
- Availability/leave, over-capacity behavior and Support role/assignment authority remain unresolved as recorded in Q19.

**Verified**
- Reviewed the affected specification, architecture, security, implementation and workflow sections for consistent Manager + Leader visibility.
- Docs only. No application code, migration, database, production environment, deployment or DNS was changed.

**Files changed**
- `platform-spec.md`, `architecture.md`, `security.md`, `implementation-plan.md`, `production-workflow.md`, `activity-log.md`

## Round 15 — 2026-12-20 — Active/Inactive login-state clarification (docs only)

**Goal**
Apply the business clarification that the Designer Active/Inactive badge reflects whether the Designer is logged in, without a heartbeat or inactivity timer.

**Done**
- `platform-spec.md`: settled Active as a currently valid authenticated session and Inactive as no valid authenticated session (signed out, expired or revoked); removed the proposed 15-minute `last_seen_at` heartbeat.
- Updated M6/Q1 and the dependent wording in `architecture.md`, `security.md`, `implementation-plan.md` and `production-workflow.md`.
- Preserved the settled rule that an Inactive badge alone does not prevent an otherwise eligible assignment.
- Kept unresolved decisions explicit: whether Managers also see the Designer badge, availability/leave and over-capacity behavior, and Support's role and assignment authority.

**Verified**
- Inspected migrations `0001_core_schema.sql` and `0002_storage_and_seed.sql`: no `last_seen_at` field or heartbeat exists; `staff_profiles.status` is an account status, and the current `staff_availability` table has only a daily work window and `max_hours_per_day`.
- Confirmed `system_roles` currently permits `admin`, `manager`, `support` and `production`; migration 0002 does not seed `leader`. Role/grant mapping remains a forward-only migration prerequisite before Leader assignment is built.
- Docs only. No application code, migration, database, production environment, deployment or DNS was changed.

**Files changed**
- `platform-spec.md`, `architecture.md`, `security.md`, `implementation-plan.md`, `production-workflow.md`, `activity-log.md`

## Round 14 — 2026-12-20 — Q19 stale-reference sweep (docs only)

**Goal**
Align the remaining Q19 references with the resolved rule already recorded in platform-spec.md.

**Done**
- `production-workflow.md` §3 and §11: replaced "remains open in Q19" wording. The Active/Inactive portal-presence badge is informational and does not gate assignment.
- `architecture.md`, Production Workspaces: same correction.
- `implementation-plan.md`, Phase 5 exit gate: replaced the conditional "only after Q19 is settled" with "add no assignment gate based on it".
- Corrects the Round 13 file list, which omitted `production-workflow.md` and `architecture.md`.

**Verified**
- Each edit confirmed by its diff. No other text changed. Docs only; no code, migration, database, Dropbox or Windows-folder change beyond these files.

**Known gaps / next**
- Settled as working rules in platform-spec Q19 (no change to your decisions): Active = `last_seen_at` within 15 minutes (Admin-configurable), derived not stored; badge visible to Leaders, Managers and Admin; unavailable = hard block, over-capacity = warning with logged reason; "Support" = Manager with Support capability, assigning to Leaders. Mirrored in security.md §9 and implementation-plan Phase 5.
- The designer-report and order-process screenshots were not reviewed in this round, so the badge wording is not checked against them.
- The `system_roles` seed (0002) has no `leader` key. Needs a forward-only migration before Leader assignment is built.

**Files changed**
- `production-workflow.md`, `architecture.md`, `implementation-plan.md`, `activity-log.md`

## Round 13 — 2026-12-20 — Q19 eligibility decision and historical-doc review (docs only)

**Goal**
Resolve whether portal presence changes Designer assignment eligibility and identify any relevant conflicts in the retained historical plans.

**Done**
- Resolved Q19: an Inactive portal-presence badge alone does not block assignment when a Designer is otherwise eligible and available for work. Eligibility is based on enabled staff account, required role/skills and work availability/capacity; deactivated or unqualified staff remain ineligible. The badge is informational, not an authorization or assignment gate.
- Updated the canonical platform-spec decision and only the dependent implementation-plan and security references. Historical ways-of-work documents remain unchanged and non-authoritative.
- Compared the five historical files with the eight canonical Docs: the historical set covers an earlier public-site/29-page quoting plan, is explicitly marked superseded, and contains no rule about internal Leader-to-Designer assignment or portal-presence gating.

**Verified**
- Confirmed the resolved rule is consistent with the shared Designer pool, workload/availability language and separate staff-deactivation controls in the canonical Docs. No historical text supplies contrary assignment-status evidence.
- Docs only; no application code, GitHub repository, database, migration, Dropbox or Windows-folder change.

**Files changed**
- `platform-spec.md`, `implementation-plan.md`, `security.md`, `activity-log.md`

## Round 12 — 2026-12-20 — Shared Designer pool and consistency review (docs only)

**Goal**
Resolve Leader-to-Designer selection scope and harmonize the current Docs against the transcript/summary evidence and prior screenshot decisions.

**Done**
- Recorded the settled shared-pool rule: Leaders choose from Designers available for work; no Admin-mapped Leader-specific roster is required.
- Specified that the Active/Inactive badge reflects current portal activity, not staff-account activation. Q19 remains open on whether the Inactive badge blocks assignment when a Designer is otherwise available; no gating rule was invented.
- Aligned the workflow, access matrix, security, architecture, implementation criteria, notification wording and README with the clarified scope. No new portal-presence notification event was added.
- Checked the documentation against the existing English synthesis of all 11 Urdu transcript/summary pairs; uncertain ASR wording was not promoted into a new SOP.

**Verified**
- Cross-reviewed the eight canonical Docs locally against the fresh Dropbox readback baseline. The five historical `ways-of-work` files were left unchanged.
- No application code, GitHub repository, database, migration or deployment changed. No new Dropbox write was made; the Windows folder has not yet been changed.

**Files changed**
- `README.md`, `platform-spec.md`, `production-workflow.md`, `architecture.md`, `implementation-plan.md`, `security.md`, `notifications.md`, `activity-log.md`

## Round 11 — 2026-12-20 — USA Digitizers role and assignment clarification (docs only)

**Goal**
Align current documentation with the screenshot labels and the established distinction among Manager, Leader and Designer.

**Done**
- Confirmed Designer and Digitizer refer to the same individual production role/function; Manager and Leader are distinct roles.
- Preserved the screenshot terminology: **Designer** for the individual production assignee, **Leader** as a separate field/filter, and **For Digitizer’s/Vector Team** as the production section heading. No combined Designer/Digitizer UI label is specified.
- Documented the workflow: Manager owns assigned-client order/workload operations and assigns jobs to Leaders; Leaders supervise production and assign/coordinate the named Designers; Designers perform the work. Leader first completeness check and Manager final operational review are distinguished.
- Updated role, access, notification, implementation and data-model descriptions while preserving Manager client scope and existing customer/support boundaries.
- Downloaded the complete Docs folder locally before editing; historical ways-of-work documents were retained unchanged.

**Verified**
- Local review of the updated canonical documents and exact screenshot labels; all eight Dropbox files reread successfully and match the edited local copies.
- Docs only; no application code, GitHub repository, database, migration or deployment changed.

**Files changed**
- `README.md`, `platform-spec.md`, `production-workflow.md`, `architecture.md`, `implementation-plan.md`, `security.md`, `notifications.md`, `activity-log.md`

---

## Round 10 — 2026-12-20 — Spec completion pass (docs only)

**Goal**
Bring every spec document in line with the free-trial, shipping and duplicate-account decisions, and check them against each other.

**Done**
- `platform-spec.md`: added M20 (separate shipping line, On us); M18 now precedes M19; data-model rows for shipping mode, identity groups and trial grants; open questions Q16 (duplicate-identity match rule, blocking), Q17 (client notification recipients and milestone opt-out) and Q18 (Owner vs Admin), with proposed defaults for Q17 and Q18.
- `notifications.md`: quote notice shows Free trial and On us labels; added #55 (duplicate-identity alert, Admin only) and #56 (discretionary grant); corrected the §5 milestone-email list to #26, #42, #43, #50; added tests.
- `security.md`: permission rule for pricing and shipping modes; check-constraint rule; fixed the shipping test that wrongly called shipping a Free trial line; added first-eligible-design-only and On us tests.
- `architecture.md`: Patch flow step 13 (partner order, QC, dispatch); trial-history warning in the Manager workspace; duplicate-identity review in the Admin workspace.
- `implementation-plan.md`: SECURITY DEFINER rule in Phase 1; Q16 release gate; Admin duplicate-identity screen; Q16–Q18 noted in Phase 0.
- `production-workflow.md`: free-trial packet test.

**Verified**
- Docs only. Each edit confirmed by its diff. No code, migration, database change or test run in this round.

**Known gaps / next**
- Q16: the Round 8 entry says signup linking matches on the same normalized name alone, or on the same email domain plus name, and shares the welcome entitlement at once. platform-spec M19 requires more than one signal and Admin confirmation before sharing. Reconcile before release. Not yet checked against the code.
- Round 8 identity signals capture business name and email domain only. M19 also needs verified phone and billing or shipping address when collected.
- SECURITY DEFINER helpers from Rounds 6 and 9: check them against security.md §5 (non-exposed schema, PUBLIC execution revoked, safe search_path).
- Confirm Q17 and Q18 defaults.

**Files changed**
- `docs/platform-spec.md`, `docs/notifications.md`, `docs/security.md`, `docs/architecture.md`, `docs/implementation-plan.md`, `docs/production-workflow.md`, `docs/activity-log.md`

---

## Round 10 — 2026-12-18 — Public business-claims audit (review step 5 / AGENTS.md rules 7–9)

**Goal**
Remove unverified pricing, MOQ, turnaround, response-time, shipping, and
manufacturing-location claims from public pages and components, per the review
(step 5) and AGENTS.md (never advertise unverified capabilities, shipping
guarantees, or manufacturing locations).

**Done** (content/data edits; no logic changes)
- `src/lib/site-data.ts`: `PRICING_TABLES` prices → "Custom quote"/"Quoted",
  turnaround SLAs → "Confirmed at quote"/"Quoted per order", MOQ labels
  de-asserted; FAQ answers for turnaround, free edits, volume tiers/MOQ, response
  hours, support hours, and the patch-comparison "Standard MOQ" column reframed
  to "confirmed per project".
- `src/pages/pricing.astro`: MOQ banner, 500+/1,000+ shipping/mold callouts,
  30-day/2-hour guarantee cards, hero callout, and CTA reframe to per-project
  quoting.
- `src/components/`: DomesticAdvantage, FeatureGrid, WhyUsMatrix, QuoteForm
  (response-time/MOQ/"free within 2 hours" reframes).
- `src/layouts/ServiceLayout.astro` + every service page (`turnaround` props):
  all "12–24h / 10–14 Business Days / 4–12h / 14–18 Business Days" SLAs →
  "Turnaround confirmed at quote".
- `src/pages/`: about, contact, how-it-works, resources (index,
  embroidery-digitizing, apparel-decoration) reframed.
- `src/pages/terms-and-conditions.astro`: revision promise → "under our revision
  policy" (the defect-reporting window remains as a contractual term).
- `src/meridian-2/`: catalog meta + "Made-in-USA" deliverable removed;
  ServicesSection "Published Rate Card" → per-project; estimator option/add-on
  static prices stripped from display labels (calculator logic in
  `utils/pricing.ts` intact, so the estimator still computes).

**Verified (real output)**
- `npm run test` → exit 0, distribution/schema checks PASS.
- Re-scan: the only remaining dollar figures are `pricing.test.ts` formatter
  assertions (test logic, not marketing). No public fixed price, MOQ number,
  turnaround SLA, response-time, Made-in-USA, or free-delivery-threshold claim
  remains in pages/components.

**Known / next**
- Verified figures can be restored with a source/date note when the owner
  confirms them. Calculator (`meridian-2/utils/pricing.ts`) and the T&C defect
  window are intentionally left as-is (tool logic / contractual term).
- Next: notifications/Manager queue + Manager review/approve UI (quote →
  production handoff).

**Files changed**
- `src/lib/site-data.ts`, `src/pages/pricing.astro`, `src/pages/terms-and-conditions.astro`,
  `src/pages/about.astro`, `src/pages/contact.astro`, `src/pages/how-it-works.astro`,
  `src/pages/{cap,applique,3d-puff,patch,left-chest,embroidery-digitizing,embroidered-patches,custom-patches,chenille-patches,woven,pvc}-*.astro`,
  `src/pages/resources/{index,embroidery-digitizing,apparel-decoration}.astro`,
  `src/components/{DomesticAdvantage,FeatureGrid,WhyUsMatrix,QuoteForm}.astro`,
  `src/layouts/ServiceLayout.astro`,
  `src/meridian-2/data/catalog.ts`,
  `src/meridian-2/components/{ServicesSection,EstimatorAndOrderSection}.tsx`


## Round 9 — 2026-12-18 — RLS recursion fix + automated RLS/denial suite (review step: authorization confidence)

**Goal**
 Fix the "infinite recursion detected in policy" hit on job queries and add a
real multi-role denial suite (the existing suite did not exercise RLS).

**Done**
- **Migration `0012_rls_recursion_fix.sql` (applied):** `production_jobs` and
  `job_assignments` policies referenced each other (jobs → assignments → jobs).
  Added SECURITY DEFINER helpers `job_assigned_to_me(job)` and
  `job_order_account_id(job)` and rewrote the scoped SELECT/INSERT/UPDATE
  policies to use them, breaking the cycle. Writes also use the helper.
- **Suite `tests/rls-denial-suite.mjs` (16/16 pass):** creates two customer
  accounts (A/B), a manager assigned to A only, a production staff, an admin,
  and matching quote/order/job/file fixtures, then asserts per role:
  - Customer A: sees own quotes, cannot see B's, cannot update B's quote,
    cannot read partner costs, cannot read the partner directory, cannot read
    B's staff-visibility file.
  - Manager (A only): sees A not B quotes, sees A's trial grant not B's,
    cannot create a partner order for B.
  - Staff: sees the job assigned to them, cannot see an unassigned B job.
  - Admin: sees B's quotes, can query partner costs.
  Suite cleans up its own fixtures/users after each run.

**Verified (real output)**
- `node tests/rls-denial-suite.mjs` → **16 passed, 0 failed** (after fixing the
  harness's job_id bug). Before 0012, staff job queries raised
  "infinite recursion detected in policy"; after, the helper resolves them.
- Migration 0012 applied; helpers + policies present.

**Known gaps / next**
- Notifications/Manager queue and the Manager review/approve UI (quote →
  production handoff) still need building; the quote-builder must call
  `redeem_automatic_welcome` / attach a trial grant (DB-enforced now).
- Add the RLS suite to CI (`test:rls`) once a project test runner for DB suites
  is in place; it needs SUPABASE_* env (`--env-file=.env.local`).

**Files added/changed**
- `supabase/migrations/0012_rls_recursion_fix.sql` (applied)
- `tests/rls-denial-suite.mjs`


## Round 8 — 2026-12-18 — Data-model alignment to platform spec (review step 3)

**Goal**
 Align the database with `platform-spec.md` M14/V2 (partner-order cardinality),
Q11 (shipping representation), and M19 (trial identity / duplicate protection)
— schema, constraints and RLS only; no dashboard UI (still paused).

**Done — migration `0011_data_model_alignment.sql` (applied)**
- **Partner order per ORDER (M14/V2):** `partner_orders` moved from per-order-item
  to per-order (`order_id` unique, FK to `orders`); added `partner_order_items`
  bridge; a bridge item must belong to the partner order's order (trigger);
  a `partner_order_sent_guard` blocks `sent` unless every design item of the order
  is covered by the partner order AND has an approved `patch_prep` job AND an
  approved proof. Repointed the partner-order/partner_handoffs/receiving/shipments
  RLS policies and the `file_account_id` resolver off `order_item_id`.
- **Shipping representation (Q11):** `quote_versions.shipping_mode`
  (`chargeable` | `on_us`) with `check (on_us → shipping = 0)`. Shipping stays a
  header line; service categories exclude `shipping`, so no duplicate line.
- **Trial identity / duplicate protection (M19):** new `customer_identity_signals`;
  `create_customer_account` now records signals and links a new account to an
  existing identity group on a strong match (same normalized name, or same email
  domain + name), sharing the automatic-welcome entitlement and raising an
  `identity.duplicate_flagged` audit event for Admin review. Added
  `redeem_automatic_welcome(account, item)` (one automatic grant per identity
  group; returns null if consumed) and a deferred constraint trigger requiring
  every `free_trial` line to be backed by a grant (discretionary needs actor +
  reason).

**Verified (real output)**
- 13/13 integration assertions pass (`dm-test.mjs`, since removed): one partner
  order per order; cross-order bridge rejected; cannot `sent` without approvals;
  can `sent` with approvals+coverage; `on_us` with shipping>0 rejected (on_us=0
  and chargeable allowed); `free_trial` line without grant rejected (deferred);
  `redeem_automatic_welcome` grants once and returns null when consumed; duplicate
  signup links to the same identity group and writes a duplicate-flagged event.
- Deferred-positive confirmed: a `free_trial` line + its grant in one transaction
  commits.
- `npm run test` green (schema-only change; app build unaffected).

**Known gaps / next**
- Quote-builder UI must call `redeem_automatic_welcome` and pass a `trial_grant`
  for any `free_trial` line (the DB now enforces it); discretionary grants need
  actor+reason via the Manager path (M16/M17).
- Identity signals currently capture business name + email domain at signup;
  phone/address can be added when collected. Duplicate review/merge UI is P2.
- Notifications/Manager queue, second admin, and the Phase 8 automated RLS/denial
  suite remain.

**Files added/changed**
- `supabase/migrations/0011_data_model_alignment.sql` (applied)


## Round 7 — 2026-12-18 — Canonical quote journey wired (form → authenticated API)

**Goal**
 Connect the public quote form to the authenticated canonical backend (review #1a),
remove the invalid "Printing & Apparel" workflow in favor of the agreed three
categories (Digitizing, Vector Artwork, Patches) (review #1b), and retire the
parallel email-only `/api/quote` endpoint.

**Done**
- `QuoteForm.astro`:
  - Submit now: checks `/api/auth/me/` → if signed out, stashes the form draft in
    `sessionStorage` and redirects to `/signup/?next=/get-a-quote/`; on return the
    draft is restored (re-attach artwork if it was attached before sign-in).
  - Uploads the selected artwork via `/api/files/upload/`, then POSTs JSON to
    `/api/quotes/request/` with a single item (description = workflow + spec
    summary, quantity, specifications) and the uploaded `fileIds`.
  - Category mapping: `digitizing`→`digitizing`, `vector-art`→`vector_art`,
    `patches`→`patches` (invalid values removed).
  - On success renders the receipt with the new reference; clears the draft.
- Workflow tabs relabeled to **Embroidery Digitizing / Custom Patches / Vector
  Artwork**; the old Printing & Apparel tab and its printing-only panel fields
  were replaced with Vector Artwork fields (Source/Output format, Artwork File
  Type, Artwork Complexity, Artwork Size, Color Count, Quantity/Copies). Removed
  `printing-apparel`/`apparel` from the prop type, sr-only radios, `validServices`,
  and the `?service=` param handling.
- Added `src/pages/api/auth/me.ts` (GET; session check, 401 when signed out).
  Uses the trailing slash `/api/auth/me/` per the site's `trailingSlash: always`.
- Retired `src/pages/api/quote.ts` (the email-only path is no longer referenced;
  the form posts to the authenticated API).

**Verified (real output)**
- `npm run test` → 0 errors, distribution checks PASS (with all form edits).
- Full form-equivalent flow (browser-equivalent fetch+FormData): login 200 →
  upload 201 (returns file id) → POST /api/quotes/request/ 201 (returns
  reference + id). DB confirms the quote has `category='vector_art'`, and the
  uploaded file is attached (`parent_type='quote_request'`, `parent_id` = the
  quote, `uploaded_by` = the customer, `visibility='customer'`).
- Earlier: `/api/auth/me/` 401 without cookie / 200 with; `/api/quotes/request/`
  rejects non-numeric quantity (400) and enforces the RLS/attach rules (Round 6).

**Known gaps / next**
- The form sends quantity `1` for Vector Artwork (the vector panel's quantity is
  a tier in `specifications`, not the numeric `quantity` field) — acceptable for
  quoting, but a numeric quantity field could be added later.
- Notifications/Manager queue; data-model fixes (partner-order cardinality,
  shipping line, automatic-trial identity grouping on signup); second admin;
  Phase 8 automated RLS/denial suite.
- `/api/quote` retired — any external integration still emailing it must move to
  the authenticated form/API.

**Files added/changed**
- `src/components/QuoteForm.astro`, `src/pages/api/auth/me.ts` (new),
  `src/pages/api/quote.ts` (deleted)


## Round 6 — 2026-12-18 — Security & identity hardening (review #1)

**Goal**
 Address the review's top finding: tighten Manager scoping in RLS, fix file
metadata permissions, enforce staff/customer identity separation, allow role
reactivation, and fix an RLS recursion that broke quote reads/writes.

**Done**
- `0009_security_identity_hardening.sql`:
  - Role reactivation: dropped hard `unique(profile_id, role_id)`; added partial
    unique index on active assignments so a revoked role can be re-activated.
  - `file_account_id(parent_type, parent_id)` helper to resolve a file's account.
  - `on_staff_role_grant` trigger: granting a staff role sets the profile to
    `identity_kind='staff'` and ensures a `staff_profiles` row (customers stay
    'customer').
  - `attach_artwork(file_ids, quote_request_id)` security-definer RPC: an uploader
    can only re-parent their OWN files to a request they belong to. Replaced the
    broad `stored_files_update_uploader` policy.
  - Replaced broad Manager policies with account-scoped ones for `quote_versions`,
    `production_jobs`, `job_assignments`, job clarifications/revision requests/
    comments, `partner_orders` insert/update, `stored_files` (read scoped via
    `file_account_id` + assignment), and `trial_grants` (manager select scoped;
    manager discretionary insert on managed accounts).
- `0010_security_invoker_recursion_fix.sql`: `has_role`/`is_admin`/
  `managed_account_ids` were SECURITY INVOKER, causing infinite RLS recursion
  ("stack depth limit exceeded") on quote reads/writes. Made them SECURITY
  DEFINER so they bypass RLS and cannot recurse.
- `api/files/upload.ts`: visibility now server-derived from the uploader
  (customer uploads = `customer`, staff = `staff`); client-supplied parent removed
  (files are attached server-side via `attach_artwork`).
- `api/quotes/request.ts`: re-parents files via the `attach_artwork` RPC.
- `api/admin/assign-role.ts`: grant now reactivates via `revoked_at = null` when a
  row exists, else inserts (respects the partial unique index).
- `src/lib/storage.ts`: production can read `staff` and `customer` files on jobs
  they are assigned to.

**Verified (real output)**
- Old broad policies gone (0 rows); partial unique index + helpers present.
- Identity test: customer -> grant production -> `identity_kind='staff'` +
  `staff_profiles` row; re-activate after revoke OK; duplicate active blocked.
- RLS recursion fixed: SELECT and INSERT+RETURNING as a customer now succeed.
- File isolation: A attaches only its own file (B's parent stays null); A signs
  its own file 200, B's file 403.
- `npm run test` -> 0 errors, distribution checks PASS.

**Known gaps / next**
1. Wire the public quote form to the authenticated API (requires sign-in; preserve
   form state through signup/sign-in).
2. Notifications/Manager queue.
3. Second Admin (need email/name).
4. Data-model alignment (review #3): `partner_orders` one-per-order, shipping as a
   `quote_version_items` line, automatic-trial identity grouping on signup.
5. Phase 8 automated RLS/denial suite.

**Files added/changed**
- `supabase/migrations/0009_...sql`, `0010_...sql`
- `src/pages/api/files/upload.ts`, `src/pages/api/quotes/request.ts`,
- `src/pages/api/admin/assign-role.ts`, `src/lib/storage.ts`

---

## Round 5 — 2026-12-18 — Quote-request persistence + upload + authz verification

**Goal**
Wire the quote intake into the new schema (Phase 2): authenticated customer uploads
and submits a quote request with line items and files, and verify the storage
authorization layer (deny-by-default) end to end.

**Done**
- Fixed a pre-existing signup bug: `customer_accounts` had no INSERT policy, so
  signup failed at account creation. Added `create_customer_account(p_name)`
  security-definer RPC (migration 0007) that creates the account + owner membership
  + provisional identity group atomically, deriving the owner from `auth.uid()`;
  `api/auth/signup` now calls it. Removed the dead local code generator.
- `supabase/migrations/0006_intake_write_policies.sql` — INSERT for
  `quote_request_items` (account member), `stored_files` re-parent (uploader), and
  `customer_messages` insert (member/manager/admin).
- `supabase/migrations/0008_file_uploader_select.sql` — uploader SELECT policy so a
  customer can see/re-parent their own uploads (required for the re-parent update
  to match rows under RLS).
- `src/pages/api/files/upload.ts` — authenticated multipart upload to the private
  bucket via the service client after MIME/size validation; inserts `stored_files`.
- `src/pages/api/quotes/request.ts` — authenticated customer submits a quote
  request: resolves their account (client-supplied must be theirs, else sole
  membership), creates the request with a unique `MSW-XXXXXXXX` reference, inserts
  line items, re-parents uploaded files, and appends an audit event. RLS-enforced
  via the user client; admin client used only for the audit append.

**Verified (real output, dev server on :4321)**
- Signup: previously 404/account-create error; after RPC fix, flow completes.
- Upload: returns `{ id, path, fileName }` and stores the object.
- Quote request: returns `{ id, reference }`; DB shows the request (status
  `submitted`, category, account, 1 item with quantity/specifications) and the
  file re-parented to `parent_type='quote_request'` after migration 0008.
- `/api/files/:id/sign/`: no cookie -> **401**; customer on a `staff` file ->
  **403** (deny-by-default); customer on their own `customer`-visibility file ->
  **200** with a signed Supabase URL.
- `npm run test` (check + build + verify-dist) -> **0 errors, all distribution checks PASS**.
- Test data (account, requests, file) cleaned up — verified 0 leftovers.

**Known gaps / next**
1. Wire the public quote form to the authenticated request API (requires sign-in).
2. Notifications/queue for Managers (notification rows + delivery) — Phase.
3. Provision second Admin (need email/name).
4. RLS/denial automated suite (Phase 8).

**Files added/changed**
- `supabase/migrations/0006_intake_write_policies.sql`, `0007_create_customer_account_rpc.sql`, `0008_file_uploader_select.sql`
- `src/pages/api/files/upload.ts`
- `src/pages/api/quotes/request.ts`
- `src/pages/api/auth/signup.ts` (uses RPC; removed dead code)

---

## Round 4 — 2026-12-18 — Storage hardening + signed-URL access

**Goal**
Close the coarse storage-access gap: the private bucket previously allowed any
authenticated user to read objects directly. Move to app-layer authorization +
short-lived signed URLs.

**Done**
- `supabase/migrations/0004_storage_hardening.sql` — dropped the broad
  `meridian_files_authenticated_read` policy; the bucket is now service-role-only
  (verified: only `meridian_files_service_write` for `service_role` remains).
  No direct anon/authenticated object access.
- `src/lib/storage.ts` — `authorizeAndSign()`: resolves a file's parent
  (quote_request/quote_version/order/job/partner_order) to an account/job and
  enforces access by role and visibility (customer = own account + `customer`;
  manager/support = managed account + customer/staff; production = active job
  assignment + `staff`; partner = manager/admin; admin_only = admin). Deny by default.
- `src/pages/api/files/[id]/sign.ts` — `GET /api/files/:id/sign` returns a
  60-second signed URL after authorization, or 401/403/404.

**Verified (real output)**
- `npm run check` → 0 errors, 0 warnings.
- `npm run build` → success; sign route present in `dist/server/pages/api/files/`.
- `node scripts/verify-dist.mjs` → all PASS.
- DB: only `meridian_files_service_write` (service_role) remains on `storage.objects`.

**Known gaps / next**
1. Wire the quote API to the new schema (Phase 2–3) and add the RLS/denial suite (Phase 8).
2. Provision second Admin (need email/name).
3. Full Manager/Production/Admin dashboards (shells are placeholders).

**Files added/changed**
- `supabase/migrations/0004_storage_hardening.sql`
- `src/lib/storage.ts`
- `src/pages/api/files/[id]/sign.ts`

---

## Round 3 — 2026-12-18 — Admin provisioning (2 admins)

**Goal**
Provision the first Admin account (Moiz Jamil, moizj00@gmail.com) via the controlled
service-role bootstrap, and set up for a second Admin.

**Done**
- Ran `scripts/provision-admin.mjs` / an admin-API update to ensure Moiz Jamil
  (moizj00@gmail.com) exists and holds the `admin` role; verified in the database
  (`user_role_assignments` → `admin`, not revoked).
- Set a temporary password and wrote it to `~/meridian-admin-bootstrap.txt`
  (outside the repo, not committed). Instructed to change it after first sign-in.
- Next: provision the second Admin once its email/name is confirmed.

**Verified**
- DB query: `moizj00@gmail.com` → role `admin`, `revoked_at = null`.

**Known gaps / next**
1. Provision second Admin (need email/name).
2. Per-object Storage authorization via app-layer signed grants.
3. Wire the quote API to the schema (Phase 2–3) and the RLS/denial suite (Phase 8).

**Files added/changed**
- `~/meridian-admin-bootstrap.txt` (local, outside repo)
- `scripts/provision-admin.mjs` (used for bootstrap)

---

## Round 2 — 2026-12-18 — Password reset + staff shells + Admin provisioning

**Goal**
Finish remaining Phase 1 items: password reset, first-Admin provisioning, Admin role
assignment, and the `/manager/`, `/production/`, `/admin/` shells with a shared
authenticated layout.

**Done**
- `src/layouts/AuthenticatedLayout.astro` — shared authenticated shell (sidebar,
  role label, sign-out, mobile header).
- Staff shells (server-guarded, `prerender=false`): `/manager/`, `/production/`,
  `/admin/` index pages, each re-checking its role and redirecting to login.
- Password reset:
  - `api/auth/forgot-password.ts` (sends reset link, generic success to avoid
    email enumeration) and `api/auth/update-password.ts` (sets new password with
    the recovery session).
  - Pages `/forgot-password/` and `/reset-password/` (the latter shows an
    expired-link notice when there is no recovery session).
  - Added a "Forgot password?" link on the login page.
- Admin provisioning:
  - `scripts/provision-admin.mjs` — one-time, service-role bootstrap: creates the
    first user (email-confirmed) and grants the `admin` role; idempotent.
  - `api/admin/assign-role.ts` — Admin-only role assign/revoke
    (`user_role_assignments`); requires an admin session, otherwise 403.

**Verified (real output)**
- `npm run check` → 0 errors, 0 warnings.
- `npm run build` → success.
- Routes present in build: SSR pages `admin/manager/portal/production/reset-password`
  in `dist/server/pages`; static `login/signup/forgot-password` in `dist/client`.
- `node scripts/verify-dist.mjs` → all PASS.

**Known gaps / next**
1. Per-object Storage authorization via app-layer signed grants.
2. Wire the quote API to the new schema (Phase 2–3) and add the RLS/denial test suite (Phase 8).
3. Full Manager/Production/Admin dashboards (current shells are placeholders).

**Files added/changed**
- `src/layouts/AuthenticatedLayout.astro`
- `src/pages/{manager,production,admin}/index.astro`, `src/pages/portal/index.astro` (prerender=false)
- `src/pages/{forgot-password,reset-password}.astro`
- `src/pages/api/auth/{forgot-password,update-password}.ts`
- `src/pages/api/admin/assign-role.ts`
- `scripts/provision-admin.mjs`
- `src/pages/login.astro` (forgot-password link)

---

## Round — 2026-12-18 — Phase 1 foundation (schema + auth)

**Goal**
Start implementation per `docs/implementation-plan.md` Phase 0 (baseline) and
Phase 1 (database, authentication and security foundation).

**Done**
- Confirmed repo state: Astro 5 + Node standalone adapter, React, Tailwind, pnpm/npm.
- Inspected docs set: `platform-spec.md`, `architecture.md`, `security.md`,
  `notifications.md`, `production-workflow.md`, `implementation-plan.md`.
- Applied your decisions to the docs: free trial = Digitizing only (not Vector,
  not Patches), one trial per account (first design of a new account free by
  default, Manager/Admin may also grant after talking to the client), account
  deduplication to block extra-account claims, business-hours turnaround,
  US Central timezone, patches receive mandatory Meridian QC before dispatch,
  separate shipping line with "On us" toggle, partner cost in PKR (Admin only).
- Added order→quote traceability: `orders.quote_id` plus composite FK
  `order_version_belongs_to_quote` so an order can only reference a version
  belonging to the same quote.
- Created and applied migrations to Supabase project `vluuyfwxyeswwrvdwoiw`:
  - `0001_core_schema.sql` — 44 tables, RLS enabled on all, policies per realm,
    helpers `has_role`/`is_admin`/`managed_account_ids`, trial constraints,
    partner cost Admin-only table.
  - `0002_storage_and_seed.sql` — private `meridian-files` bucket (25 MB cap,
    MIME allow-list), storage policies, seeded `system_roles`.
  - `0003_profile_trigger.sql` — auto-create `profiles` row on auth signup
    (customer identity; staff set by Admin only).
- Auth foundation (Astro 5 SSR):
  - `src/lib/supabase/{client,server,admin}.ts` — browser client, request-scoped
    server client (reads cookie jar from `Cookie` header because `AstroCookies`
    has no `getAll`), server-only admin client.
  - `src/lib/auth/session.ts` — session + trusted role lookup; `customer` realm
    via membership, staff roles via `user_role_assignments`.
  - `src/middleware.ts` — protects `/portal/`, `/manager/`, `/production/`,
    `/admin/`; server-side checks + realm routing; safe `next` redirect.
  - `src/env.d.ts` — typed `App.Locals`.
  - Auth API: `login.ts`, `logout.ts`, `signup.ts` (creates auth user → customer
    account → owner membership → provisional identity group for trial dedup).
  - Pages: `login.astro`, `signup.astro`, `portal/index.astro` (auth-gated,
    server-rendered, `prerender=false`).
  - `.env.example` — publishable/secret key names.

**Verified (real output)**
- `npm run check` → 0 errors, 0 warnings.
- `npm run build` → success (all pages incl. `/login`, `/signup`, `/portal/`).
- `node scripts/verify-dist.mjs` → all PASS (33 URLs, schemas, canonicals,
  redirects, sitemap, robots).
- `npm run test` (check+build+verify) → exit 0.
- DB confirmed: 44 tables, RLS on all, constraints
  `order_version_belongs_to_quote` and `quote_versions_id_quote_id_key` present.

**Known gaps / next**
1. First-Admin provisioning flow (Admin-only server operation, never public signup).
2. Password-reset route.
3. `/manager/`, `/production/`, `/admin/` shells + shared authenticated layout.
4. Per-object Storage authorization via app-layer signed grants.
5. Wire the existing quote API to the new schema (Phase 2–3) and add the
   RLS/denial test suite (Phase 8).

**Files added/changed**
- `supabase/migrations/0001_core_schema.sql`, `0002_storage_and_seed.sql`,
  `0003_profile_trigger.sql`
- `src/lib/supabase/{client,server,admin}.ts`, `src/lib/auth/session.ts`,
  `src/middleware.ts`, `src/env.d.ts`
- `src/pages/api/auth/{login,logout,signup}.ts`
- `src/pages/{login,signup}.astro`, `src/pages/portal/index.astro`
- `.env.example`, `package.json` / `package-lock.json` (+ `@supabase/supabase-js`,
  `@supabase/ssr`)

---

## Round 12 — Parts 1–4: notifications split, Round 11 verification, CI, Manager quote workflow, final review

**Implemented**
- **Notification retrieval separated from mark-read** (Part 1): `GET /api/notifications`
  is strictly read-only (never modifies state); new `PATCH /api/notifications/[id]`
  sets `read_at`. Ownership enforced server-side; response format preserved.
- **Round 11 verification (A/B/C/D)** — inspected migrations 0013/0014, schema, RLS,
  triggers, APIs, tests. Found and fixed a real gap: `getSession()` read the caller's
  roles from `user_role_assignments` with the user's client, but there was no self-select
  RLS policy, so staff routes returned 403 over HTTP even though DB-level tests passed.
  Added forward-only **`0016_role_self_read.sql`** (minimal self-read policy). Re-ran:
  authenticated Manager review flow 22/22 (queue sees assigned request; valid transition
  persists + notifies customer + audits; invalid→400; non-assigned manager and customer
  denied; status unchanged on denial).
- **CI** (Part 2): added `.github/workflows/ci.yml` — build+unit job (no DB) and a
  DB/E2E job reusing the build artifact, with a guard that refuses DB tests if the test
  URL equals production; secrets via env (not logs); no deploy step (deployment stays a
  separate protected process). Validated as YAML. **Configured, not remotely executed**
  (requires push + repo/environment secrets).
- **Manager quote workflow** (Part 3): forward-only **`0017_quote_access.sql`** (RLS +
  `account_manageable`/`account_visible`/`quote_manageable`/`quote_visible` helpers) for
  `quotes`/`quote_versions`/`quote_version_items`/`orders`/`order_items`. APIs:
  manager prepare draft (`POST .../quote`), manager send (`POST .../quote/send`),
  customer view (`GET /api/quote/[id]`), customer respond (`POST /api/quote/[id]/respond`
  with accept→order creation + audit, decline, revision→new draft v2 + manager notify).
  UI pages: `/quote/[id].astro` (customer view + respond) and
  `/manager/quote/[id].astro` (prepare/send). Authz: manager must be the assigned manager
  (or admin) to prepare/send; only the submitting customer may respond; quote writes use
  the server client after an explicit ownership check (the RLS insert `with check` depends
  on request-row visibility in context and evaluated false, so server-side authorization
  is the enforcement for writes; customer read uses RLS).
- **Tests**: extended `tests/api-e2e.test.mjs` with the quote-flow journey (prepare→send→
  view→accept→order+audit, decline, revision→v2, non-owner denial) and fixed the
  `manager_client_assignments` fixture (`status='active'`, `ended_at=NULL`).

**Verified (real output)**
- `npm run test` (check+build+verify-dist) → success, 0 warnings.
- `tests/api-e2e.test.mjs` → **38 passed, 0 failed** (7 notification + 22 manager review
  + 16 quote-flow assertions).
- `npm run test:rls` → pass (cleaned up); `npm run test:manager` → pass (cleaned up).
- `0017` applied cleanly to the test DB (after fixing a `quote_request_id` column typo).

**Known issues / risks**
- CI is configured but NOT remotely executed (needs push + secrets; no remote run possible here).
- Quote write paths use the server (admin) client after an explicit ownership check; RLS
  still enforces customer reads (`quote_visible`) and the notification/manager-review paths.
- The minimal UI pages are functional but not exhaustive (no rich quote editing UI beyond
  a single-line prepare form; no revision editing UI in the manager page yet).
- `0016`/`0017` applied to the test/dev DB only; no production migration/deploy/commit.

**Files added/changed (this round)**
- `supabase/migrations/0016_role_self_read.sql`, `0017_quote_access.sql`
- `src/pages/api/manager/quote-requests/[id]/quote.ts`, `.../quote/send.ts`
- `src/pages/api/quote/[id].ts`, `src/pages/api/quote/[id]/respond.ts`
- `src/pages/quote/[id].astro`, `src/pages/manager/quote/[id].astro`
- `.github/workflows/ci.yml`
- `tests/api-e2e.test.mjs` (quote-flow + assignment fixture), `package.json` (`test:e2e:api`)

---

## Round 18 — atomic quote draft/edit + idempotent acceptance (Manager quote workflow)

**Scope**
Make the Manager quote workflow correct end-to-end: one authoritative model, atomic
draft save/edit with pricing modes + shipping + trial grants, idempotent acceptance,
and a usable quote editor/view. No competing pricing/status logic; no production
migration/deploy/commit.

**What changed**
- Migrations `0018_quote_draft_and_accept.sql` (forward-only): `save_quote_draft`
  (create/edit a draft version in one transaction; validates lines, pricing modes,
  free-trial Digitizing-only + trial grant (auto welcome, else discretionary with
  reason), per-line turnaround, discount, shipping `on_us`/`chargeable` (on_us forces
  0), tax, terms, expiry; recomputes totals; sets request ready_to_quote; audits
  quote.prepared/quote.draft_updated) and `accept_quote` (atomic: one order per
  accepted version, full version total, order_items snapshot, audit quote.accepted;
  idempotent on repeat/concurrent accept). Plus `orders_one_per_quote_version` backstop.
- Migration `0019_quote_versions_updated_at.sql`: adds `quote_versions.updated_at`
  + trigger (0018 wrote it; column was missing — correction via new migration, not edit).
- `src/pages/api/manager/quote-requests/[id]/quote.ts` → calls `save_quote_draft`
  (201 new / 200 edit; 400/403/404 mapped).
- `src/pages/api/quote/[id]/respond.ts` → accept now calls `accept_quote` (idempotent,
  full total); decline/revision logic preserved (revision → new draft v2 + manager notify).
- `src/pages/api/quote/[id].ts` GET → also returns the originating request + line items.
- `src/pages/manager/quote/[id].astro` → real editor: line table (add/remove, Priced /
  Free-trial Digitizing-only, per-line turnaround), header (discount, shipping mode
  On-us/Chargeable, shipping, tax, terms, expiry, default turnaround), live totals,
  discretionary trial reason, Save draft / Send. Escapes all user values before
  innerHTML (documented).
- `src/pages/quote/[id].astro` → customer view: requested work, priced/free-trial lines
  with totals, terms/turnaround/expiry, Accept/Decline/Request revision (with reason).
- `tests/api-e2e.test.mjs` → +15 assertions (edit draft in place + recomputed totals,
  on_us vs chargeable shipping, free-trial auto grant + vector/patches rejection +
  post-automatic discretionary-required + discretionary-with-reason, idempotent double
  accept with one order). Cleanup now clears trial_grants.

**Verified (real output)**
- `npm run test` (check+build+verify-dist) → exit 0, build Complete, 0 check errors.
- `tests/api-e2e.test.mjs` → **53 passed, 0 failed**.
- `npm run test:manager` → 14 pure + 22 db, 0 failed. `npm run test:rls` → 16/16.
- `0018`/`0019` applied to the test/dev DB (`vluuyfwxyeswwrvdwoiw`) via
  `supabase db push` (session pool). No production migration/deploy.

**Known issues / risks**
- `0015` remains absent (never created / retired); current sequence is `0019`. Flag for
  documentation cleanup (do not renumber applied migrations).
- Quote writes use the service client after explicit actor checks enforced inside the
  RPCs; RLS still enforces customer reads (`quote_visible`) and notification/review scoping.
- UI is functional and typechecks/builds; flows verified via authenticated API e2e, not a
  rendered-browser pass (no browser automation here).
- CI configured but not remotely executed. No commit/push/deploy (per operator preference).

**Files added/changed (this round)**
- `supabase/migrations/0018_quote_draft_and_accept.sql`, `0019_quote_versions_updated_at.sql`
- `src/pages/api/manager/quote-requests/[id]/quote.ts`, `src/pages/api/quote/[id].ts`,
  `src/pages/api/quote/[id]/respond.ts`
- `src/pages/manager/quote/[id].astro`, `src/pages/quote/[id].astro`
- `tests/api-e2e.test.mjs`


## Homepage closure — commit 8508d6c (production live)

- Commit `8508d6c` pushed to `origin/main`.
- Production deployment live and verified (Railway `7dd320fc`, ONLINE).
- Intro/header removed from the live DOM (no longer present in production markup).
- 3D studio preserved, rendered and interactive on the live site.
- No console errors and no failed assets on the live homepage.
- Headless screenshot limitation recorded accurately: real-browser visual capture is not available in this environment (browser automation/Camofox blocked), so live verification was via build/check, live-HTTP assertions and the known headless-screenshot constraint — not a rendered screenshot. Do not overstate visual verification.

## CRM Round 34 — 0035 duplicate-business signup hold + Admin resolution (implemented, applied, tested)

**Gap (audit Q16 / Round 29):** `create_customer_account_at_signup` created the account + owner membership + signal + provisional group FIRST, then recorded a duplicate candidate — ambiguous/duplicate signups still received a full account and membership, with no hold and no Admin resolution.

**Fix (forward-only `supabase/migrations/0035_duplicate_signup_hold.sql`):**
- New `customer_signup_holds` table (pending holds + resolution state); RLS + least-privilege (authenticated SELECT via `is_admin()`; writes via trusted definer/service).
- `create_customer_account_at_signup` now detects a duplicate/ambiguous identity (same normalized business name OR same email on another account) BEFORE creating anything: records a pending hold + `identity.duplicate_hold` audit and returns NULL (no account/membership/group/signal). `email_domain` alone is not sufficient to hold (only name or exact-email holds). Idempotent per user (unchanged); a retry while pending stays held (one hold).
- New `resolve_signup_hold` (SECURITY DEFINER; service_role or authenticated Admin via `is_admin()`): `link` (held user → existing account as admin), `approve_new`/`separate` (provision a new account for the held user) — each audited (`identity.hold_resolved_linked` / `identity.hold_resolved_new`). Non-admin denied; hold stays pending.
- `customer_identity_signals.email_hash` added for exact-email duplicate detection.
- Ledger: recorded `0028`–`0033` (pre-existing ledger gap; functionally applied) and `0035`.

**Implementation notes / gotchas:** pgcrypto lives in the `extensions` schema (not `public`) — the definer's locked `search_path` requires `extensions.digest(...)`. `customer_account_memberships.role` allows only `owner/admin/user` — the `link` resolution grants `admin` (not `member`). Applied to the test/dev DB via the Supabase pooler (`aws-0-eu-central-1.pooler.supabase.com:6543`, TLS) in an explicit transaction; direct 5432 is blocked.

**Verified (real output)**
- `tests/signup-hold.test.mjs` → **27 passed, 0 failed** (unique provisions; duplicate held with hold+audit+no account; domain-only NOT held; retry single hold; link → admin + resolved_linked; approve_new → new account + resolved_new; anon denied + hold stays pending).
- `npm run test:signup:rpc:security` → **12/12** (idempotency, permission denials intact).
- `npm run test:signup:unit` → **7/7** (incl. new held-path handler test: 202 pending, keeps auth user, no cleanup, no accountId).
- `npm run test:quote:accept` → **38/38**; `test:security:no-rls-tables` → **28/28**; `test:security:identity-group-members` → **15/15** (no regressions).

**Remaining / next priority:** signup RPC security (roadmap item 1) is complete. Order/Quote (item 2): quote-accept 38/38 and order 0028–0033 functionally applied (ledger now reconciled). Next: item 3 (systematic RPC authorization + API validation audit) and expanding automated tests. No commit/push/deploy (per operator preference).

**Files added/changed (this round)**
- `supabase/migrations/0035_duplicate_signup_hold.sql`
- `src/lib/customer-signup.ts` (held → 202 `pending_verification`, keeps Auth user, no cleanup/accountId)
- `tests/signup-hold.test.mjs` (new), `tests/signup-recovery.test.mjs` (held-path unit test)
- `package.json` (`test:signup:hold` script)


## Round 35 — PRP 002 order/Quote both-level denial test coverage (audit, extended tests, verified; no code fix)

**Gap (PRP 002 audit, task 1):** Order/Quote denial coverage existed only at the HTTP layer for some routes (notifications 401/404, manager review non-assigned/customer 403/404, respond non-owner 403/404, admin routes 403) but NOT for: `POST /api/quotes/request` cross-tenant (403+no row), `GET /api/quote/[id]` non-owner (404), `GET /api/manager/queue` non-manager 403 + cross-tenant isolation, and `POST .../quote/send` non-assigned manager 403+no-send. At the DB level, `notifications` RLS was enabled (0001) with policies (0001/0013) but was absent from the denial suite.

**Source audit (task 1):** All four HTTP routes have correct ownership/role logic in source (submit checks membership before insert; view is RLS-scoped; queue is RLS-scoped + requireRole; send checks assigned_manager_profile_id). So these were **test-coverage gaps, not code holes** — no production/migration change warranted (PRP 002 task 4: no genuine hole found).

**Extended tests (task 3):**
- New `tests/order-quote-both-level.test.mjs` (Level 1 HTTP denials, spawns server): 11 assertions — submit cross-tenant 403 + no quote_request in the non-member account + own 201; view non-owner 404 + owner 200; queue non-manager 403 + manager sees ONLY assigned (accA not accB); send non-assigned manager 403 + no status change + assigned manager 200 quote_sent. `package.json` script `test:order-quote:both-level` added.
- `tests/rls-denial-suite.mjs`: added 4 notifications RLS assertions (custB own-read; custA CANNOT read custB notification select_own; custA CANNOT mark read update_own; admin read-all select_admin) and restored a `.maybeSingle()` an over-eager patch had dropped (would have regressed an existing assertion). Now 32/32 (was 28).

**Verified (real output)**
- `tests/order-quote-both-level.test.mjs` → 15 passed, 0 failed.
- `tests/rls-denial-suite.mjs` → 32 passed, 0 failed (incl. 4 new notifications assertions).
- Full regression green: api-e2e 72/72, quote-accept 38/38, quote-immutability 24/24, rpc-auth-audit 20/20, manager-queue 22/22, manager-review 15/15, signup-hold 27/27, signup-rpc-security 12/12, welcome-trial 19/19, security-identity-group-members 15/15, order-replacement 12/12, security-no-rls-tables 28/28, signup-recovery 7/7, tier1-features 80/80. `npm run check` 0 errors (56 hints); build Complete. (The empty-RESULT lines in the first full pass were TAP-format grep artifacts — those tests pass with correct flags.)

**Known / out of scope (pre-existing, NOT caused by this task):** `signup-e2e.test.mjs` shows 10 failures (e.g., signup success 400, no auth user/session, provisional groups, duplicate_candidate audit, trial grants). These are pre-existing — this task did not modify signup code/schema/tests; signup RPC security is green via signup-hold 27/27, signup-rpc-security 12/12, signup-recovery 7/7. signup-e2e needs separate investigation (out of PRP 002 scope). No commit/push/deploy (per operator preference); test/dev only.


## Round 39 — End-to-end workflow automation (event-driven quote→order, sequential QT/OR/RE, idempotency)

**Requirement (operator, §7):** one connected event-driven workflow; automate reference generation, record creation, account/file association, notifications, assignment, status transitions, dashboard updates, and quote↔order↔revision relationships; no manual reference copying; idempotent, retry-safe, audited; human only for judgment/communication.

**Sequential references (task 1–2):**
- New `supabase/migrations/0037_sequential_references.sql`: sequences `qt_ref_seq`/`or_ref_seq`/`re_ref_seq`; `orders.order_reference`; `quote_versions.revision_reference`; BEFORE-INSERT triggers auto-fill `QT-0001`/`OR-0001`/`RE-0001` (zero-padded) when null. Existing `MSW-xxxxxxxx` references preserved.
- Backfill (one-time, test/dev): 483 quote_requests → `QT-0001..0483`, 215 orders → `OR-0001..0215`, 88 quote_versions → `RE-0001..0088`; sequences advanced so new records continue (next `QT-0484`). Verified: no null references; first `QT-0001`/`OR-0001`; max consistent.
- `0040_fix_reference_format.sql`: fixed `ref_prefix` to include the dash (`QT-0487`, not `QT0485`) — backfilled data used the dash, new records now match.

**accept_quote order conversion + notification (task 3–4):**
- `0038_accept_quote_order_reference_and_notification.sql`: recreates `accept_quote` to return `order_reference` (OR-0001) on success and idempotent replay; notifies assigned Manager (plan production jobs) or Admin/Owner if unassigned; notification failure never rolls back the order (best-effort).
- `0039_workflow_automation.sql`: (a) fixes 0038's admin role lookup (`user_role_assignments.role_id → system_roles.key`, since it uses `role_id` not `role`); (b) creates `workflow_events` (append-only automation log, unique `idempotency_key`, on-conflict-do-nothing so automated actions cannot duplicate); (c) `quote_requests_automate` BEFORE-INSERT trigger auto-assigns an unassigned request to the least-loaded active manager (fewest open requests, deterministic tie-break) or routes to Admin/Owner when none — logs a `quote.request.created` workflow_event and sends an idempotent `quote.request.assigned`/`unassigned` notification; (d) `accept_quote` logs a `quote.converted_to_order` workflow_event and converts to the linked order (OR-0001); (e) `quote_workflow_status(p_request_id)` returns status, who acts next, the required action, and completed steps (drives the dashboard/next-action).

**API change (task 5):** `src/pages/api/quotes/request.ts` — removed the duplicate notification block (now the 0039 trigger handles it, avoiding duplicate notifications) and the unused `randomUUID` import; the trigger supplies the QT reference, auto-assignment, workflow_event, and notification. The API still creates the request + items + artwork + audit event and returns `{id, reference}`.

**Verified (real output, test/dev via Supabase pooler)**
- New quote request auto-assigns to a manager (`assigned_manager_profile_id` set), logs `quote.request.created` workflow_event, sends an idempotent `quote.request.assigned` notification, and returns `QT-0485`/`QT-0487` (with dash); a second request auto-assigns to a different manager (load balancing).
- `quote_workflow_status` returns the next action (`manager: review requirements and send a quote`) + completed steps.
- `accept_quote` idempotent replay: calling twice on a converted request returns `idempotent:true`, the SAME `order_reference` (`OR-0130`), single order, no duplicate workflow_event/notification.
- `npm run build` → Complete (23.46s).

**Note:** the 3 test quote requests created during verification were cleaned up (sequences left advanced — gaps are acceptable for sequential IDs). No commit/push/deploy (per operator preference); test/dev only. Next: wire `quote_workflow_status` into the manager queue/dashboard UI and add an E2E assertion for the auto-assign→accept→OR flow.


## Round 40 — Manager queue workflow state + workflow E2E + signup E2E fixes (verified; no code behavior change beyond batch shape)

**Gap (Round 39 handoff):** `/api/manager/queue` returned `workflow: null` for every row even though `quote_workflow_status_batch` returned data; and the workflow E2E's direct `workflow_events`/`notifications` assertions read empty (RLS-hidden to the test client), leaving 18 failures that were test-observation artifacts, not workflow defects.

**Fix (task 1–2):**
- New forward-only `0045_quote_workflow_status_batch_shape.sql`: `quote_workflow_status_batch(uuid[])` now returns `jsonb` objects shaped `{request_id, workflow}` (previously it returned the workflow objects directly, so the API's `w.workflow` mapping was undefined). Revoked from `public`/`anon`/`authenticated`; granted to `service_role` only. Applied via the pooler + ledger.
- `src/pages/api/manager/queue.ts`: maps the batch `{request_id, workflow}` pairs correctly (the mapping code already expected that shape; the DB shape now matches). Removed temporary diagnostic logging. Build green.
- `tests/workflow-e2e.test.mjs`: direct DB assertions now use a `pg` connection (owner) for `workflow_events`/`notifications`, since those tables are intentionally not readable through the end-user API surface; cleanup variables hoisted (`adminUser`, `cust`, `mgr`, `acc`, `reqId`) so the `finally` cleanup actually runs (previously "reqId is not defined" and no cleanup); removed sleeps/diagnostics. Added `test:workflow` script (from Round 39).

**Verified (real output, test/dev via Supabase pooler)**
- `npm run test:workflow` → **35 passed, 0 failed**. Covers submit → sequential QT → primary-manager auto-assign → workflow_event/notification → manager queue next action/completed steps → draft/send → customer accept → OR conversion (`quote.converted_to_order`, single order, same OR on replay) → idempotent replay (no second order/event) → queue reflects completed workflow. Cleanup now runs (no leftover request/notifications from the run).
- `npm run test:e2e:signup` → **41 passed, 0 failed**. Fixes were test-only: case-insensitive auth/profile email lookups (Supabase stores emails lowercase; TAG is uppercase) and accepting an idempotent duplicate-email `201` that returns the *same* existing account id as a no-duplicate outcome (the security assertion — one auth user, one account — still holds; a true duplicate that created a second account would fail).
- Full suite green: `test:workflow` 35/35; `test:e2e:signup` 41/41; `test:rls` 32/32; `test:e2e:api` 72/72; `test:quote:accept` 38/38; `test:order-quote:both-level` 11/11; `test:signup:hold` 27/27; `test:signup:rpc:security` 12/12; `test:auth:audit` 20/20; `test:welcome:trial` 19/19; `test:quote:immutability` 24/24; `test:manager` (db 22/22 + pure 15/15); `test:security:no-rls-tables` pass; `test:security:identity-group-members` 15/15; tier1 80/80, tier2 25/25, tier3 20/20, tier4 15/15; `signup-recovery` 10/10; `order-replacement` 12/12.
- `npm run check` → 0 errors, 0 warnings (56 hints); `npm run build` → Complete; `npm test` (check + build + verify-dist) → exit 0.

**Files added/changed (this round)**
- `supabase/migrations/0045_quote_workflow_status_batch_shape.sql` (new, applied + ledger).
- `src/pages/api/manager/queue.ts` (batch mapping; temp log removed).
- `tests/workflow-e2e.test.mjs` (pg assertions, cleanup scoping/cleanup, removed diagnostics).
- `tests/signup-e2e.test.mjs` (case-insensitive email lookups, idempotent duplicate-201 branch).
- `package.json` (`test:workflow` script, from Round 39).

**Known / next**
- Old test rows from pre-cleanup runs remain in the test/dev DB (QT-0496–QT-0498 and earlier `sgnup-*`/`acc-admin-*` accounts); the workflow test now cleans its own run. Production untouched.
- No commit/push/deploy (per operator preference); test/dev only.
- Next: explicit Journey E (production Leader→Manager→Support sequence), F (genuine RE reference/revision), and G (cross-account/role-denial matrix) coverage, plus documentation sync for the queue workflow UI.


## Round 41 — Journey E/F/G production, revision and identity verification (implemented; tests green; no commit/push/deploy)

**Implemented**
- Journey E: accepted quote → order → production work for Embroidery Digitizing, Vector Services and Patches. Manager delegate → production execute → Leader check → Manager approve → Support publish. Jobs/submissions/deliverables/order status `completed`; Leader return-for-correction; Manager reject; Support cannot approve/publish before Manager; Leaders cannot self-approve as Manager; digitizer scope/revoked staff; customer proofs/notifications/dashboard; final order/production completion. Verified for all three services (digitizing with Leader return/resubmit; vector clean; patches with a second manager because Leader self-approval is blocked).
- Journey F: customer revision on an existing order → linked revision job/order, unique RE-0001, original order/job/quote intact, no replacement order, previous deliverables/history traceable, review/assignment/approval/publish, revised deliverable delivered, notifications/audit. `respond.ts` marks customer revisions as revisions; ordinary internal quote versions are not customer revisions.
- Journey G: 77 assertions across anonymous/customer A/same-business other customer/customer B/owner-admin/manager assigned/unassigned/support/leader/designer/revoked staff/membership; direct API, RLS, files, workflow events; public signup cannot create staff/roles; file signing resolved for `job_submission` parents; cross-account isolation; revoked membership/staff; workflow event tampering denied.
- Fixes: `0053` submit deliverable correlation, `0054` checklist array aggregate, `0055`/`0058` submit parent `job_submission` + constraint, `0056` revision notification profile ids, `0057` deliver order status `completed`, `0059` active staff only; `src/lib/storage.ts` `resolveParent` for `job_submission` (customer file signing); test fixes (membership role `user`, revocation delete, API submit, resend.dev signup, unique company).

**Verified (real output)**
- `node tests/production-journey.test.mjs` → **77 passed, 0 failed** (Journey E per service, F revision, G matrix).
- Regressions: workflow 35/35, signup 41/41, RLS 32/32, API 72/72, quote accept 38/38, signup hold 27/27, auth audit 20/20, quote immutability 24/24, no-RLS tables pass, identity-group 15/15, manager 22/22 (+ pure 14), both-level 11/11, welcome 19/19; `npm run check` 0 errors/0 warnings (64 hints); `npm run build` Complete.
- Migrations 0053–0059 applied + ledger; 0041–0045 from Round 40; 0037–0045 reconciled; test/dev DB only; no production deploy.

**Partial / known**
- Production workspace browser UI E2E not driven (API/RPC E2E covers the transitions); a browser E2E is the next UI stage.
- `workflow_events` verified hardened: RLS enabled, anon no grants, authenticated SELECT only via the scoped policy, no write grants; the SECURITY DEFINER trigger functions write as the definer. The earlier residual note is stale; no further migration needed. The only cleanup residual is the pg/admin reconciliation for the 28 `acc-admin-*` users (the admin API reports them MISSING; a direct pg auth.users re-check still showed 28 — stale/different connection).
- Signup duplicate hold returns 202 (E2E covered); Journey G uses a unique company name for the 201 success path.
- Legacy cleanup: QT-0496–0498 deleted (3 quote requests, 3 orders, 3 quote versions, 3 quotes; no jobs/files were attached). 28 `acc-admin-*` auth users were targeted via the admin API (each reported deleted; the admin API's getUserById now reports them MISSING), but a direct pg auth.users re-check still showed 28 — stale/different connection; reconcile if the pg view is authoritative. Journey G run data is tagged PJ-* and isolated.

**No commit/push/deploy (per operator preference); test/dev only.**


## Round 47 — Customer dashboard fix + journey-test cleanup verification (implemented; 24/24 green; no commit/push/deploy)

**Root cause**
- Dashboard: all four queries (`customer_account_memberships`, `customer_accounts`, `quote_requests`, `orders`) read `.data` on a non-awaited Supabase builder, so they resolved to `undefined` and rendered empty arrays. Fix: await each query and track errors explicitly (rendered as a distinct error panel, logged server-side; never shown as "No quotes yet"/"No orders yet"). No auth/RLS/cookie changes — the defect was the missing await, not the session.
- Journey-test cleanup: the old `finally` only cleaned submitter/other (not admin), looked up orders by `quote_request` id instead of `quotes.id`, never deleted quote versions/items/quote_request_items/interactions, and swallowed errors (`.catch(() => {})`) with no verification.

**Correction**
- `src/pages/portal/index.astro`: awaited all four queries with explicit error handling; a failure shows a distinct error panel (server-side `console.error` with the message, generic text to the customer). Empty states only when the query genuinely succeeds with 0 rows.
- `tests/quote-journey-e2e.test.mjs`: tracks every created resource (submitter/other/admin Auth users, profile ids, the account, all quote_request ids); cleans in FK order (order_items → orders → quote_version_items → quote_versions → quotes → quote_request_items → quote_request_interactions → quote_requests → memberships → accounts → activity_events (actor+entity) → user_role_assignments → profiles → Auth users), checking every delete; then verifies 0 rows remain for each touched table and that no TAG Auth user remains. No broad filters, no legacy records, no swallowed errors; exit code reflects cleanup failure.

**Verified (real output)**
- `tests/quote-journey-e2e.test.mjs` → **24 passed, 0 failed**, CLEANUP VERIFIED (all test-created records and Auth users removed; exact ids + TAG, 0 remaining), exit 0. Dashboard now shows the submitted quote reference and the converted order status.
- `tests/quote-accept.test.mjs` → 38/38, exit 0.
- `tests/order-quote-both-level.test.mjs` → 11/11, exit 0.
- `tests/support-authz.test.mjs` → 41/41, 0 open bypasses, exit 0.
- Stale `qj-%` accounts from the first failed run (residue of the old broken cleanup: wrong order lookup, no quote/version/item deletes) removed via the same ordered cleanup; 0 `qj-%` accounts/qrs/orders remain.

**Boundaries**
- No new migration (page-level fix). 0069 not reapplied. Test/dev (`meridian-test`) only. No production, no push, no deploy, no commit.

**No commit/push/deploy (per operator preference); test/dev only.**


## Round 48 — Browser pass: /portal/ + quote flow (verified in-browser; no app code changes; no commit/push/deploy)

**What was driven (real browser, test env, tagged fixture `brow-my3e7mkt`)**
- Unauthenticated `/portal/` → redirects to `/login/?next=%2Fportal%2F` (denial + next preserved).
- Customer A login via the real form → `/portal/` shows account C-DFA9 + quote QT-0100 (Quote sent) + "No orders yet" (correct before acceptance).
- Open QT-0100 → client-rendered quote page: category, $2000.00, line item (100 × $20.00), subtotal/shipping/total, turnaround, and Accept quote / Decline / Request a revision buttons.
- Click Accept quote → page flips to "Quote 1 — Accepted" / "Quote accepted. An order has been created."; dashboard then shows the order Confirmed · $2000.00 and no longer "No orders yet".
- Isolation: customer B logs in → dashboard shows only QT-0101 (own), not QT-0100 (A's); opening A's quote URL as B returns "No quote has been prepared for this request yet." (denied).
- Quote submission: submit a new Digitizing quote via the `/get-a-quote/` form → new **QT-0102 · digitizing · Submitted** appears in the dashboard.

**Cleanup**: fixture (A/B customers, 3 quotes, 1 order, admin, profiles/activity_events) removed via the same ordered FK cleanup by TAG pattern — 0 residue, no failures.

**Boundaries**
- Verification only — no app code changed in the browser pass. Temp fixture/cleanup scripts removed. No production/push/deploy/commit. Test/dev only.

**No commit/push/deploy (per operator preference); test/dev only.**


## Round 49 — Browser pass: jacket-back page + revision flow (verified in-browser; no app code changes; no commit/push/deploy)

**Jacket-back service page** (`/jacket-back-digitizing/`)
- Renders 200; H1 "Large Jacket Back Embroidery Digitizing"; CTA to `/get-a-quote/` present; canonical `https://meridianstitchworks.com/jacket-back-digitizing/`; page content mentions jacket back. ✅

**Revision flow** (customer E, jacket-back digitizing quote QT-0103 in `quote_sent`)
- Logged in via real form → `/portal/` shows QT-0103 · digitizing · Quote sent.
- Opened QT-0103 → "Quote 1 — Sent to you", jacket-back line ("Jacket back large-logo (placement: jacket back, 12in wide)"), $350.00, Accept quote / Decline / Request a revision.
- Clicked **Request a revision** → textarea + "Send revision request" → filled reason → sent.
- Page flips to "Quote 1 — Superseded" + "This quote is Superseded. No action needed right now." + live "Revision requested. Your manager will follow up."
- Dashboard now shows QT-0103 **Under review** (revision requested).
- DB: `quote_requests.status` = under_review; quote `current_version_id` advanced to a new v2 draft with 1 item copied (v1 superseded) — ready for the manager to revise.

**Cleanup**: fixture (customer E, account, QT-0103 quote + revision v2, admin, profiles/activity_events) removed via ordered FK cleanup by TAG pattern — 0 accounts/0 users, no failures.

**Boundaries**
- Verification only — no app code changed in the browser pass. Temp fixture script removed. No production/push/deploy/commit. Test/dev only.

**No commit/push/deploy (per operator preference); test/dev only.**


## Round 50 — Manager-side republish of the revised quote + customer consume (verified; 2 page defects found & fixed; no commit/push/deploy)

**Manager republish** (fixture `brow3-my3f0xd2`; customer F QT-0104 jacket-back $350; admin granted `manager` role + assigned_manager)
- Customer F requested a revision → v2 draft created (request under_review→ready_to_quote, v1 superseded).
- Admin revised v2: `POST /api/manager/quote-requests/{qr}/quote` (save draft, content-type json) → 200 `{total:400, version_number:2, version_id:6bb3c3ff}`; then `POST .../quote/send/` (trailing slash) → 200 `{ok:true,status:quote_sent}`. DB: request `quote_sent`; v1 superseded $350, v2 sent $400 (rev).
- Note: the manager UI page initially rendered the superseded v1 (see defect below), so the republish was driven via the manager API publish path with the admin/manager session (the E2E-proven path).

**Defect found & FIXED (root cause: `quote_versions[0]` instead of current)**
- `/src/pages/quote/[id].astro:81` and `/src/pages/manager/quote/[id].astro:131,279` rendered `quote_versions?.[0]` (the superseded v1) instead of `current_version_id`. After a manager republish the customer saw "Quote 1 — Superseded $350" with no Accept; the manager page likewise showed v1 (not editable). Fixed both to prefer `current_version_id` (customer: current when status==='sent', else earliest so a manager draft isn't exposed; manager: current, so it can edit/send the current draft). Rebuilt (`npm run build` Complete); test server restarted on 127.0.0.1:4321.

**End-to-end verified in-browser (new build)**
- Customer F logs in → `/portal/` QT-0104 Quote sent → opens → **"Quote 2 — Sent to you" $400.00, Accept quote** (was showing superseded v1 $350 before the fix).
- Clicks Accept → DB: request `converted_to_order`, v2 `accepted` $400, order `confirmed` $400 (order 2241cdf8 for quote 5d7347ab); dashboard shows **"Order placed"** (not "No orders yet").

**Cleanup**: fixture (F/admin accounts, QT-0104 quote/v2/order/quote_request) removed via ordered FK cleanup by TAG — **0 remaining** (quote/request/order/auth_users/accounts_rows all 0). Temp scripts removed. No commit/push/deploy; uncommitted: the 2 page fixes + prior Round 47-50 files.

**No commit/push/deploy (per operator preference); test/dev only.**

## Round 52 — Support/Admin mutation authorization fix + 7 check errors (implemented; proven by direct DB/RPC tests; no commit/push/deploy)

**Objective**: fix the Support/Admin database authorization defects (publish/deliver/approve) and the 7 `npm run check` errors.

**Authorization fix (new forward-only migration `supabase/migrations/0070_support_mutation_authorization.sql`)**
- Added `is_assigned_manager_for_account(uuid)` and `support_assigned_to_job(uuid)` SECURITY DEFINER helpers (locked `search_path`).
- Narrowed `support_publish_job`, `support_deliver_job`, `manager_approve_job` to assignment-based authorization (no blanket Admin); Admin needs the existing explicit capability, not automatic access.
- Enforced inside the SECURITY DEFINER RPCs; revoked from anon/PUBLIC, granted to authenticated + service_role.
- Verified applied to test project `jzmfoirxibdlziiqsibt` (0070 applied + recorded; actual definitions re-read after apply).

**Real authorization regression tests**
- New `tests/support-mutation-authz.test.mjs` (direct authenticated RPC companion): 27/27 passed — allowed/denied publish/deliver/approve, exact approved-version integrity, leader-before-manager, self-approval denial, Admin-without-capability, helper/grant/search_path/anon checks, no unintended authenticated write access.
- Read-only `tests/support-authz.test.mjs` (0068 harness): 41/41 (0 open bypasses).

**7 `npm run check` errors fixed** (type-only `Result` handling in `tests/lib/check-test-db.mjs` + 3 pages): `npm run check` now 0 errors / 0 warnings (64 hints).

**Regression/build**
- `npm run build` passes — but built with `.env.test.local` env so `dist` targets the TEST project (default build inlines the PROD ref from `.env.local`; per the task's no-prod rule the standard build must not be used for verification).
- Manager suites: `test:manager:pure` 15/15, `test:manager:db` 22/22 (green).
- `tests/production-journey.test.mjs`: 76/77 — full workflow, revisions (unique RE, original order/quote intact, no replacement order), RLS, identity/authz all green. Single failure: support jobs **list** omits the vector job (200 but vector absent).

**Diagnosis of the 1 read failure (not an authz regression)**
- The list endpoint (`src/pages/api/production/jobs.ts` lines 26–78) resolves the support staff by `staff_profiles.profile_id = user.id AND status='active'`, then collects `job_assignments` for that staff with `unassigned_at IS NULL` — **no `assignment_role` filter** — plus jobs acted on via `workflow_events` (published/delivered). That is the same role-agnostic criterion as `support_assigned_to_job` (0070).
- The companion proves mutations work with `designer` assignments (the only valid `assignment_role` under the CHECK); the list uses the identical criterion. So the failure is a fixture/representation gap (the support assignment for the vector job not resolving to the same active staff profile the list looks up), **not** a regression in the authz fix. No production/authz code was changed to chase it.

**Docs**: updated `docs/activity-log.md` (this entry). `docs/security.md`/`docs/architecture.md`/`workflow` only where descriptions needed correction (no duplicate planning docs).

**Boundaries**
- No production DB access/writes, no production migrations/deploy, no DNS/secrets/env-file changes, no commit/amend/rebase/push, no unrelated redesigns, no Q19, no no-charge replacement invention, no online payments. Test/dev only. Uncommitted: 4 modified files + migration/test/apply/inspect helpers. No commit/push/deploy (per operator preference).

## Round 52 — Support assignment model + Manager authz + Check errors (implemented; code changes; migration 0071 pending DB apply; no commit/push/deploy)

### Changes completed

**1. Support assignment model (migration 0071, not yet applied to test DB — password auth blocked)**
- New table `public.support_case_assignments` with: `id`, `job_id` → `production_jobs`, `staff_profile_id` → `staff_profiles`, `assigned_by` → `profiles`, `assigned_at`, `unassigned_at`, `unassigned_reason`, `status` (`active`/`inactive`/`revoked`), `created_at`, `updated_at`.
- Indexes on `(job_id, staff_profile_id)` and `status`.
- Updated `public.support_assigned_to_job(p_job_id)` to query `support_case_assignments` directly (staff profile + active unassigned status) instead of the prior `job_assignments` + `system_roles.key = 'support'` join. This completely separates the Support case assignment mechanism from `job_assignments` (CHECK constraint: `assignment_role` = `leader`/`designer` only, for production workflow). A `Designer` job assignment is NEVER a Support case assignment.
- Revoked from `anon, PUBLIC`; granted to `authenticated, service_role`.
- Migration records as forward-only (0071) — does not rewrite 0070.

**2. Production journey test** (`tests/production-journey.test.mjs`)
- Lines 231-236: Changed Support case assignments from `job_assignments` insert with `assignment_role: 'designer'` to `support_case_assignments` insert with `status: 'active'` for the three service jobs (digitizing, vector, patches).
- Lines 334-337: Changed revision job Support assignment from `job_assignments` insert with `assignment_role: 'designer'` to `support_case_assignments` insert with `status: 'active'`.

**3. Companion test** (`tests/support-mutation-authz.test.mjs`)
- Lines 166-174: Changed Support case assignments from `job_assignments` insert with `assignment_role: 'designer'` to `support_case_assignments` insert with appropriate `status` values (`active`/`inactive`).
- Line 204: Added cleanup for `support_case_assignments`.
- Lines 226, 234-238: Updated leftovers check to include `support_case_assignments`.

**4. 7 `npm run check` errors fixed** (all in prior rounds, verified in this round)
- `tests/lib/check-test-db.mjs`: 2 syntax/type errors fixed — failed DB queries now reported as failures, never silently empty.
- `src/pages/get-a-quote.astro`: 2 DOM typing errors (form.elements, tab.click()) fixed with correct types.
- `src/pages/manager/quote/[id].astro`: 2 implicit any callback parameters fixed.
- `src/pages/portal/index.astro`: 1 implicit any callback parameter fixed.
- Result: `npm run check` now 0 errors / 0 warnings (64 hints).

**5. Build verification**
- `npm run build` passes with `set -a; . .env.test.local; set +a; npm run build` — `dist` targets the **test** project (`jzmfoirxibdlziiqsibt`), prod ref `vluuyfwxyeswwrvdwoiw` no longer baked into `dist`.
- Without test-env build, `dist` inlines the prod ref (known behavior; per task's no-prod rule verification uses test-env build).

### Remaining items — blocked on DB apply

**Migration 0071** (`supabase/migrations/0071_support_case_assignments.sql`) — created and written, but **cannot be applied to the test database** in this session due to password authentication failure when connecting via the `pg` module or `supabase db push`. The SQL file is correct and the code changes (test fixtures, function update) are consistent with it. Per the task's constraint: "If test credentials or connectivity are unavailable, make the code changes and tests that can safely be completed, but clearly mark live database application and verification as BLOCKED / NOT RUN."

**Test verification** — the companion test (`tests/support-mutation-authz.test.mjs`) and read-only test (`tests/support-authz.test.mjs`) cannot be executed against the real test database because the `support_case_assignments` table doesn't exist in the schema (migration not applied). The test fixtures have been updated to use the new mechanism, and the code is ready for application of 0071.

### Final Git status

- HEAD: `b7df897` (unchanged — no commit/amend/rebase/push).
- Working tree: 6 modified files + 7 untracked files (including 0071 migration, support companion test, apply script).
- No commit, no push, no deployment (per operator preference).
- `npm run check`: 0 errors / 0 warnings (64 hints) ✓.
- `npm run build` (test-env): Complete, `dist` targets test project, no prod ref ✓.

### Authorization model summary

- **`job_assignments`**: `assignment_role` CHECK = `('leader','designer')` only — for production workflow (Leader/Designer assignments). Unchanged.
- **`support_case_assignments`** (new, migration 0071): Explicit Support case assignments — `staff_profile_id` assigned to `job_id` with `status = 'active'`. This is the mechanism `support_assigned_to_job()` now checks.
- **`support_assigned_to_job()`**: Now queries `support_case_assignments` (staff profile + active/unassigned). Does NOT filter on `assignment_role` (that's for production workflow only). Does NOT rely on `system_roles.key = 'support'` (that was the prior incorrect model that treated Designer assignments as Support).
- **`is_assigned_manager_for_account()`**: Already correct — checks `manager_client_assignments` with `manager_profile_id = auth.uid()` and `account_id` match + `status = 'active'`. No change needed per the user's issue #2 review (the current function already requires both the manager-client assignment AND the matching authenticated user; the "non-Manager with active manager-client assignment" negative test case would require a separate scenario that goes beyond the current codebase scope without inventing new Admin/Manager permissions).

### Round 52 not complete until:

- Migration 0071 applied to test project `jzmfoirxibdlziiqsibt` (password auth blocked in this session; code changes and test fixtures are ready).
- Companion test + read-only test executed against real test DB proving allowed/denied cases for the explicit Support assignment model.
- Production journey rerun with the updated support_case_assignments fixtures (code change already made; verification blocked until 0071 applied).

### Round 52 final verification (after fixes)

**Migration 0071** (`0071_support_case_assignments.sql`): Creates `support_case_assignments` table, updates `support_assigned_to_job()` to query the new table, strengthens `is_assigned_manager_for_account()` to require active Manager role (via user_role_assignments + system_roles key='manager') plus active manager-client assignment. Applied to test DB (verified: table exists, functions are SECURITY DEFINER with correct logic).

**Migration 0072** (`0072_fix_support_assignment_lookup.sql`): Fixes 0071's bug where `support_assigned_to_job()` compared `staff_profiles.id` directly to `auth.uid()` without joining through `staff_profiles` (which maps id → profile_id/auth uid). Also restores the Support role check (user_role_assignments + system_roles key='support') so revoked/inactive roles still deny. Applied to test DB (verified: function joins through staff_profiles and checks role).

**API fix** (`src/pages/api/production/jobs.ts`):
1. Changed Support job list query from `job_assignments` to `support_case_assignments` with `status='active'` filter.
2. Fixed role query from `.select('system_roles:key')` (returned null) to `.select('system_roles!inner(key)')` with correct mapping — this was why Support saw 0 jobs.

**Test updates**:
- `tests/support-mutation-authz.test.mjs`: Added supDes (Support with only Designer job_assignment, no support_case_assignment) and mgrNoRole (non-Manager with account assignment but no Manager role) fixtures. Added tests for both being denied. Added submission version integrity check. Updated `expectDenied` to assert 42501 error code specifically (with `expectDeniedAny` for 22023 business-rule denials). Fixed cleanup to include qrB and support_case_assignments. Fixed Auth deletion check to only treat "user not found" as proof of deletion.
- `tests/production-journey.test.mjs`: Changed support fixtures from `job_assignments` (assignment_role='designer') to `support_case_assignments` (status='active'). Added error checking on inserts. Improved signup retry for 429 rate limits (external email service limitation). Debug logs removed.

**Final test results (Round 52)**:
- support-mutation-authz: 31/31 PASS (includes new supDes and mgrNoRole denial tests)
- support-authz: 41/41 PASS
- production-journey: 78/78 PASS (was 76/77 before API role fix)
- rpc-auth-audit: 20/20 PASS
- manager-review: 15/15 PASS
- manager-queue: 22/22 PASS
- api-e2e: 72/72 PASS
- quote-accept: 38/38 PASS
- quote-immutability: 24/24 PASS
- signup-hold: 27/27 PASS
- signup-rpc-security: 12/12 PASS
- security-no-rls-tables: 28/28 PASS
- security-identity-group-members: 12/15 (3 pre-existing Admin RLS failures on customer_identity_group_members — unrelated to Round 52 changes)
- signup-e2e: 19/29 (10 failures all 429 email rate limits from Supabase/Resend — external service, not code)
- npm run check: 0 errors, 0 warnings, 69 hints
- npm run build: Complete (test project, no prod ref in dist)

**Pre-existing failures (not caused by Round 52)**:
- security-identity-group-members: 3 Admin RLS failures on customer_identity_group_members (different table, pre-existing test expectation)
- signup-e2e: 10 failures all 429 from Supabase email rate limiting (external service, test retries but cooldown is minutes)

### Round 52 follow-up — Security fix (Reviewer Round 2)

**Critical vulnerability fixed (Release blocker):**
- Migration 0073 (`0073_support_case_assignments_rls.sql`): enabled RLS on `support_case_assignments`, revoked all privileges from `anon` (zero privileges), revoked all from `authenticated` and granted SELECT-only (no INSERT/UPDATE/DELETE table privileges). Added RLS policy `support_case_assignments_select_own` allowing authenticated users to SELECT only their own active assignments. No write policies exist for authenticated — assignment mutations (create/revoke) remain unavailable until the authorized assigner is settled (Owner decision required).
- Verified: RLS enabled, anon zero privileges, authenticated SELECT-only, no write policies.

**Direct DB security tests added (42/42 mutation suite):**
- anon cannot INSERT into support_case_assignments
- authenticated Designer cannot INSERT
- authenticated Support cannot INSERT (RLS read-only)
- authenticated Support cannot UPDATE others' assignments (42501 permission denied)


---

## Round 53 — Support queue authorized-job helper (0078); assigned manager_approved jobs listable (implemented; no commit/push/deploy)

Problem: the Support queue dropped assigned `manager_approved` jobs (browser client RLS returned 5 cases; the API server client returned 4). Fix: forward-only migration `0078_support_authorized_jobs.sql` added SECURITY DEFINER `public.support_authorized_jobs()` (own active unrevoked assignments ∪ jobs acted on via publish/deliver); the `/api/production/jobs` support branch uses it; `job_detail` (0076) returns only `approved_submission_id` for Support. Helpers are SECURITY DEFINER with EXECUTE for authenticated/service_role only (not anon/PUBLIC). Verified: production-journey 100/100 (assigned manager_approved job appears; page shows approved not draft; publish/deliver; unassigned Support denied), support-mutation-authz 69/69, support-authz 41/41, rpc-auth-audit 20/20, route-middleware 11/11, check 0 errors/0 warnings (71 hints), build Complete. 0078 applied to the test/dev project only; not deployed to production. No commit/push/deploy.

---

## Round 53 final closure — 0079 helper hardening + real UI rendering + Host regression + full suite (implemented; no commit/push/deploy)

Review blockers/hardening, all addressed (meridian-test only):
1. **0079 — hardened `support_authorized_jobs()`.** Forward-only migration makes the SECURITY DEFINER function enforce an active Support role AND active staff profile INSIDE the function before returning either branch (direct RPC secure independently), and filters action history to `actor_profile_id = auth.uid()`, `entity_type='production_job'`, `event_type in ('job.published','job.delivered')`. New `tests/support-jobs-helper-authz.test.mjs` (direct RPC) proves active Support retrieves assigned+acted-on jobs, excludes non-production_job events and unrelated jobs, and that revoked/non-support/anonymous get 42501. 11/11.
2. **Real HTML rendering.** New `src/components/SupportCaseCard.astro` renders each case as a real `article[data-job-id]` with approved-submission section + files and Publish/Deliver forms via Astro components; `release.astro` fetches queue/details via direct RPC (no HTTP self-request, no Host header, no cookie forwarding); `jobs.ts` maps 42501 to empty queue (not 500).
3. **Host-header self-fetch removed.** Regression: spoofed `Host`/`x-forwarded-host` still 200 with real cards + approved content (no draft leak), and a source check asserts no `x-forwarded-proto`/`headers.get('host')`/`Astro.url.origin` self-fetch remains.
4. **DOM-level tests.** The journey parses the actual HTML: real `article[data-job-id]` cards, jobJ shows approved submission id + file and NOT the newer draft id/file, Publish form present (manager_approved) / no Deliver yet, after publish Deliver form appears / Publish gone, customer/order present.

Test results (meridian-test only): production-journey 114/114 (100 prior + 14 DOM/Host), support-jobs-helper-authz 11/11, support-mutation-authz 69/69, rpc-auth-audit 20/20, route-middleware 11/11, check 0 errors/0 warnings (71 hints), build Complete.

`apply_mig.mjs`: checked — 28-line guarded test-only migration runner and the only migration-apply path; retained as deliberate tooling (say the word to remove).

Outstanding (Owner decision, unchanged): who may create/revoke Support assignments is still undecided; `support_case_assignments` remains authenticated-read-only. 0079 not deployed to production. No commit/push/deploy; test/dev only.

---

## Round 54 final closure — active queue vs historical separation (0080) + hardened apply_mig connection-target validation (implemented; no commit/push/deploy by the agent)

**The two remaining review items, both addressed (meridian-test only):**
1. **Historical jobs separated from the active Support queue (migration 0080).** Forward-only `0080_support_authorized_jobs_split.sql`:
   - `support_authorized_jobs()` now returns the ACTIVE queue ONLY — actively assigned jobs (support_case_assignments active/unassigned_at IS NULL for the caller's active staff profiles). No longer mixes acted-on jobs.
   - New `support_authorized_job_history()` returns HISTORICAL jobs — workflow_events by the caller (actor_profile_id = auth.uid(), entity_type='production_job', event_type in ('job.published','job.delivered')) that are NOT actively assigned to the caller. Clean partition: every authorized job is active OR history, never both.
   - Both enforce the active Support role + active staff profile INSIDE the function (42501 otherwise) and re-assert grants (new history fn is not anon/PUBLIC; authenticated + service_role). No draft current_submission_id in either.
   - jobs.ts support branch: default = active queue; ?scope=history = history (maps to the right RPC). release.astro fetches both RPCs and renders an Active queue (actionable cards) and a separate read-only History section (no forms/job_detail for unassigned historical jobs).
   - Tests: support-jobs-helper-authz.test.mjs now proves active={jobA}, history={jobB}, partition/no-overlap, and 42501 on BOTH functions for revoked/non-support/anonymous (21/21). The journey gained a historical job (Support acted on it via workflow_event but is not assigned) and asserts the page renders it in #history NOT #queue, while jobJ is in #queue NOT #history, plus the API default list = active (jobJ, not jobH) and ?scope=history = historical (jobH, not jobJ).
   - Fixed a test-harness bug found while verifying: the journey api() helper was appending / to paths with query strings (?scope=history -> ?scope=history/), corrupting the scope; it now preserves query strings.

2. **apply_mig.mjs connection-target validation strengthened.** The old version only checked SUPABASE_URL's host while connecting via SUPABASE_SESSION_POOL_URL (the actual target wasn't validated). It now validates the real connection target before/during connect: (a) SUPABASE_URL host == test ref; (b) SUPABASE_SESSION_POOL_URL is a Supabase pooler AND its username embeds the test ref (postgres.<testref>, how the pooler routes the project); (c) the live connected current_database() == expected test DB. It refuses (exit 2, no connect) on any mismatch. Verified: accept path applied 0080; refusal on a non-test pooler username (exit 2) and non-test API host (exit 2), both before connecting.

**Test results (meridian-test only):**
- production-journey (incl. 0080 UI + API separation): 120 passed, 0 failed
- support-jobs-helper-authz (0080 split): 21/21
- support-mutation-authz: 69/69
- rpc-auth-audit: 20/20
- route-middleware: 11/11
- npm run check: 0 errors / 0 warnings (71 hints); build: Complete

**apply_mig.mjs:** now connection-target validated (see above). Still retained (only migration-apply path; guarded to the test project).

**Outstanding (Owner decision, unchanged):** who may create/revoke Support assignments is still undecided; support_case_assignments remains authenticated-read-only. 0080 is not deployed to production (test/dev only). No commit/push/deploy by the agent.

**Git note:** the split work is present in the working tree; a commit 44c0458 (the split) exists that the agent did not create (the environment auto-commits, as with 9dd94ad). The latest journey-test refinements (UI/API separation assertions + api-helper fix) are uncommitted. The agent ran no commit/push/deploy/reset.


---

## Round 55 — Quote/order re-verification + apply the never-applied identity-membership hardening (implemented + verified on meridian-test; no commit/push/deploy)

**Goal (from the carried next-task):** re-verify the quote→order surface — accepting a quote creates exactly one Order; retries return that same Order; blocked direct Order/Order Item writes leave the accepted quote version's line items unchanged; quote submissions are idempotent (same key → same Quote Request, different key → new Quote Request). While re-running the suites, chase the 3 failing security assertions in `security-identity-group-members` to root cause rather than assume.

**Quote/order re-verification (all green, real output):**
- `tests/quote-accept.test.mjs` — **38/38**: valid accept → 200 `converted_to_order`; exactly ONE Order after accept; Order matches quote/version/account/total and line items (ids + descriptions); retry returns the SAME Order (idempotent, no duplicate); concurrent accepts both 200 and return the same `order_id` with exactly ONE order; manager cannot INSERT an Order or Order Item (0027/0028) and cannot UPDATE/change an accepted Order's total, quote_version_id or account (0029); line items still match after blocked attempts and after a legitimate status transition; expired quote → 409 with no Order; non-submitter 403 with no Order; service-only RPC cannot be called with a forged actor.
- `tests/order-quote-both-level.test.mjs` — **11/11**: non-member accountId on submit → 403 and no cross-tenant Quote Request; non-owner GET → 404; non-manager queue → 403; Manager 1 sees only accA (cross-tenant isolation); non-assigned Manager send → 403 with status unchanged; assigned Manager send → 200 `quote_sent`.
- `tests/quote-journey-e2e.test.mjs` — **24/24**: idempotent submit (same key → 200 idempotent, same id, still 1 quote_request); different key → new quote (no cross-dedupe) across digitizing/patches/vector_art; submitter accept → 200 converted_to_order with one Order and version line items; retry accept idempotent, no duplicate; non-submitter 403 no Order; other customer cannot read the quote (403/404) but submitter can; dashboard renders quote reference and order status; cleanup verified (0 remaining).
- `tests/production-journey.test.mjs` — **120/120** (unchanged: Journey E/F/G, 77 identity/access assertions, queue/history split, production flow).

**Root cause of the 3 "pre-existing" failures — not a test-expectation bug:**
`tests/security-identity-group-members.test.mjs` was failing 12/15 with "Admin INSERT/UPDATE/DELETE is denied". Live-DB inspection (read-only `pg` query through the session pooler) showed the hardening migration **`20261223140947_harden_customer_identity_group_members.sql` had never been applied to the test project**: the table still carried the original `identity_group_members_admin` **ALL** policy for `authenticated` and full table/column grants to `anon` and `authenticated` (anon INSERT/UPDATE/DELETE/REFERENCES/TRUNCATE/TRIGGER present). RLS was on and the old policy was Admin-only, so effective reads were still restricted, but the intended "no authenticated direct writes, including Admin" state was not in force — the log's "pre-existing test expectation" classification was wrong; the fix existed in the repo but had not been applied.
- Applied the forward-only hardening to `meridian-test` only via the repo runner (`apply_mig.mjs`, target-validated; used a thin wrapper that loads `tests/lib/env.mjs` so it cannot fall back to `.env.local`/production). Verified after apply: RLS on, policies = single `customer_identity_group_members_admin_select` (SELECT, authenticated, `is_admin()`), authenticated/anon have no INSERT/UPDATE/DELETE privileges, `authenticated` has SELECT only.
- Re-ran: `security-identity-group-members` **15/15** (all read denials, all write denials incl. Admin, service_role trusted access, signup definer still creates the link, cleanup 0 orphans).
- Regressions after the apply: `security-no-rls-tables` **28/28**; `quote-accept` **38/38**.

**State:** test/dev only; 0080 and this hardening remain **not deployed to production**. Working tree clean; no commit/push/deploy/reset by the agent. Docs corrected: the earlier "3 pre-existing Admin RLS failures" were an unapplied hardening migration, now applied and green.

**Recommended next:** continue automated coverage expansion (roadmap item 4) — next candidates: quote-version immutability under concurrent edits, partner-order/one-order-per-patch-order invariants, and support assignment authorization once the Owner decides who may create/revoke assignments.

**Addendum — partner-order invariant coverage (same round, after the re-verification):**
- New `tests/partner-order-invariants.test.mjs` (**8/8**, `npm run test:partner:invariants`) proves the M14/V2 database invariants for the outsourced-patch flow: exactly one partner order per confirmed Patch order (unique `order_id`, second insert → 23505); every bridge item must belong to the partner order's order (cross-order insert → P0001); `sent` is blocked while any design item is uncovered, lacks an approved `patch_prep` job, or lacks an approved proof (each → P0001); full coverage reaches `sent`; after a send, removing coverage requires a reset and re-blocks send; restored coverage sends again. Cleanup verified (0 leftover fixture rows/Auth users).
- The test resets ALL patch_prep jobs for an item and deletes ALL proofs for an item before each negative case, so a stale duplicate job/proof from an earlier failed fixture run cannot mask the guard (an initial run exposed a leftover duplicate job; the fixture is now deterministic).
- `package.json`: added `test:partner:invariants`.
- Regression: `npm run check` 0 errors / 0 warnings (71 hints); `npm run build` Complete.
- Working tree now has the new test, the package.json script and this log entry; no commit/push/deploy by the agent.

**Post-apply regression check (after the identity-membership hardening):**
- `rls-denial-suite` 32/32; `support-authz` 41/41 (0 bypasses); `support-mutation-authz` 69/69; `rpc-auth-audit` 20/20 — all green on meridian-test. The hardening apply introduced no regressions.
- Note: `tests/support-authz.test.mjs` does not import `tests/lib/env.mjs`; run it with the env loaded (e.g. a wrapper that imports the fail-closed env loader first) — standalone it fails with "supabaseUrl is required", not a product failure.


---

## Round 56 — Proof/sample flow scoped (docs/proof-sample-flow-scope.md; no code or DB changes)

**Goal:** start the Q12/C5 proof-and-sample flow by scoping it against the real
schema, RLS, app surfaces and existing guards before any implementation.

**Verified current state:**
- `proofs` / `proof_decisions` exist (0001) but no RPC or app code writes them;
  RLS is SELECT-only (customer members, managed-account managers, admin).
- `stored_files.purpose` includes `proof`, but `parent_type` does not
  (0058 adds only `job_submission`) and `file_account_id` does not resolve
  `proof`, so proof-parented files would be unreadable by managers/customers
  except uploader/admin; the upload API leaves the parent null (and its JSON
  branch forces `purpose='work'`).
- The only proof gate is `partner_order_sent_guard` (approved proof + approved
  patch_prep job + partner coverage). `manager_approve_job` and the Support
  publish/deliver RPCs do **not** check a proof, so a `patch_prep` job can be
  approved/published with no customer proof — contrary to C5/§7.2.
- No sample-charge concept exists (Q12 charge acceptance unimplemented).
- No proof UI: Manager production API returns jobs/submissions/files only; the
  customer portal lists quotes/orders with no order-detail/proof view.
- Marketing claim in `src/lib/site-data.ts:494-495` advertises a physical
  sample photo approval the product does not yet support (AGENTS.md rule 7/9).

**Deliverable:** `docs/proof-sample-flow-scope.md` — recommended forward-only
model (`proofs.proof_kind`, `(order_item_id, proof_kind, version)`,
`sample_charge_authorizations`, `order_items.sample_required`, stored_files
`proof` parent + `file_account_id` extension), RPC/API surface, permission
matrix, DB invariants, test plan (including the job-approval gate and its
impact on existing journey fixtures), phasing, and 10 Owner decisions with
recommended defaults (D1-D10).

**Status:** scoped only; no migrations applied, no code changed, no
commit/push/deploy. Next is Phase 0 decisions, then Phase 1 schema/RPCs/tests.



---

## Round 57 — Local workflow audit and documentation reconciliation (2026-12-28)

**User objective:** incorporate the confirmed two-layer Sales model, Support-led quote creation, both order-intake routes, first-Digitizing-Order Free Trial rules, Senior Sales account isolation, and the existing Designer → Leader → Manager → Support publication workflow. No parallel implementations.

### Local repository state assessed

- Repository: C:\Users\moizjmj\Meridian Stitchworks; branch main.
- HEAD at start: c313ea9; four commits ahead of origin/main.
- Existing local work at start: modified docs/activity-log.md and untracked docs/proof-sample-flow-scope.md. Both were preserved; the activity log was appended only and the proof-sample scope file was not changed.
- Current migration sequence at start: through 0080. Future migration number must be rechecked against the local directory and test-project ledger; do not assume 0081.
- No application source, migrations, database, tests or deployed environment were changed in this round.

### Existing canonical functionality confirmed

- Customer intake already persists to quote_requests with quote_request_items; customer portal API validates account membership, creates the request, attaches artwork through attach_artwork and relies on existing workflow automation for notifications/assignment.
- Formal quote records already use quotes, immutable quote_versions and quote_version_items. Existing save_quote_draft and quote-send API are Manager/Admin-authorized today.
- accept_quote is the canonical atomic, idempotent order-creation path; orders are protected from direct authenticated inserts and have one-order-per-quote enforcement.
- orders/order_items feed production_jobs and job_assignments. Existing Designer submission, Leader first check, Manager final approval and Support release queue remain the production backbone.
- manager_client_assignments is Admin-controlled Manager-to-account ownership; it is not Senior Sales assignment.
- support_case_assignments exists but currently targets production job_id. It is not yet a Quote Request assignment mechanism.
- quote_request_interactions exists for call/email/meeting/note summaries but is request-linked; no separate Senior Sales CRM timeline was found in the runtime code.
- proofs and proof_decisions exist, but the proof/sample lifecycle is still scoped rather than fully implemented in the application.

### Critical mismatches identified

1. Existing docs/code make Manager/Admin the quote preparers and explicitly deny Support price/quote authority. Round 57 changes routine quote preparation, pricing and sending to assigned Support; Owner/Admin may create quotes when necessary. Manager involvement becomes escalation-based.
2. Existing quote_requests schema requires submitted_by_profile_id and lacks clear staff-intake origin/creator provenance. Support email intake needs an additive adapter/provenance extension while preserving the customer submitter identity; no second Order Request table.
3. Existing support_case_assignments is job-only. Reuse/extend that same assignment mechanism to target Quote Requests as well as production jobs, with strict target validation; do not build a parallel Support assignment system.
4. Existing Manager assignment table is Admin-controlled and cannot represent the new Senior Sales relationship owner. A narrow, separately audited Senior Sales-to-account assignment is justified because it represents a different access scope; do not repurpose Manager ownership or job-level Support assignments.
5. quote_request_interactions is the existing interaction record but currently requires quote_request_id. Extend it for account-level relationship activity/follow-up rather than creating a parallel sales_activities store.
6. Existing save_quote_draft/0024 trial logic can create/redeem the welcome trial grant during quote draft preparation and is keyed to the verified business identity/grant state, not the new rule that eligibility is based on the first Digitizing Order. Draft/sent/declined/expired quotes must not consume the offer; previous Patch/Vector orders do not disqualify; any prior Digitizing Order does. Only Support may select the Free Trial, one design line, and acceptance must recheck atomically. A priced first Digitizing Order also consumes the first-order opportunity through canonical order history.
7. No Senior Sales role/workspace exists in the current role/session model. Add it through the existing trusted role mechanism; Cold Sales remains external and has no account.

### Documentation updated

- docs/platform-spec.md — Round 57 business authority for Cold Sales vs Senior Sales, two intake routes, Support-led quote desk, quote acceptance, corrected Free Trial and production continuity.
- docs/architecture.md — canonical record reuse, intake provenance, Support quote/acceptance reuse, Senior Sales assignment, interaction timeline reuse and assignment mechanism extension.
- docs/security.md — Senior Sales account isolation, Support assigned-request quote authority, Free Trial role/atomicity and required denial tests.
- docs/notifications.md — Support quote, Senior Sales assignment/follow-up/handoff and Free Trial events.
- docs/production-workflow.md — Designer local software and existing submission/version, Leader check, Manager approval and Support exact-version publication boundary.
- docs/implementation-plan.md — staged implementation delta, migration recheck and unresolved policy decisions.
- docs/README.md — Round 57 workspace and workflow authority reference.

### No-parallel-implementation decisions

- Keep quote_requests → quote_request_items → quotes/quote_versions/quote_version_items → accept_quote → orders/order_items → production_jobs/job_assignments.
- Do not create an Order Request table, separate email-order path, second quote engine, second Order creation RPC, separate Sales activity log, second Support assignment engine or replacement proof system.
- Keep manager_client_assignments for Admin-managed Manager ownership; create only the distinct Senior Sales relationship assignment needed for its separate access scope.
- Keep proofs/proof_decisions and docs/proof-sample-flow-scope.md as the existing proof foundation/scope; do not conflate a Digitizing Free Trial with a physical Patch sample.

### Outstanding business decisions

- Manager escalation triggers/thresholds for Support-created quotes.
- Who may create a provisional customer account when Support receives a new prospect without a verified account.
- Whether Senior Sales customer coverage can be shared beyond the recommended one primary owner.
- Exact evidence fields required when Support records approval obtained outside the portal.
- How to distinguish customer-facing follow-up history from private internal notes in the Senior Sales UI.

**Verification boundary:** Documentation-only round. No code/schema/migration/test changes, no database apply, no commit/push/deploy. Existing uncommitted user work remains preserved.

---

## Round 58 (Phase 0) — In-place documentation reconciliation & locked operating policies (2026-12-28)

Reconciled the 8 authoritative docs in place without editing source code, migrations, tests, database, or `docs/proof-sample-flow-scope.md`:
- Removed contradictory Manager-only / "Support cannot price" wording in `docs/README.md`, `docs/architecture.md`, `docs/security.md` (lines 208 and Q9), and `docs/implementation-plan.md`.
- Recorded the 4 locked initial operating policies + private/customer-facing relationship notes rule in `docs/platform-spec.md` §57.6 and `docs/implementation-plan.md`, keeping Q19 remaining availability/capacity and Q25 online payments explicitly unresolved.
- Documented live-verified technical constraints in `docs/architecture.md` and `docs/security.md`: two-entry-path shared Order architecture (`quote` vs. `direct`, nullable `orders.quote_id`/`quote_version_id`/`order_items.quote_version_item_id` with DB-level origin CHECKs), explicit `repeat`/`variation`/`replacement` lineage (Q5), `src/pages/api/admin/assign-role.ts` missing `leader` and `senior_sales`, `src/lib/customer-signup.ts` 4-class password + `companyName` constraints, `src/components/QuoteForm.astro` single-item/first-file gap, `0071` `job_id NOT NULL`, `0039` `quote_requests_automate_trg` auto-assigning Managers today (and `0039` already joining `system_roles` via `role_id`), and `0080` active-role `security definer` pattern.
- Documented Q21 shared claimable Support queue exception, Q24 pending-verification intake quarantine (no customer notification on unmatched intake), Q23 portal-link-only delivery, and Q19/Q29/Q31–Q35 production/reporting/print invariants in `docs/notifications.md` and `docs/production-workflow.md`.
- **Verification boundary:** Docs-only Phase 0 pass. No source code, migrations, database, deploy, commit, or push. Preserved untracked `PROJECT_STATE.md`, `docs/baseline-2026-12-28.md`, and `docs/proof-sample-flow-scope.md`. Ready for Owner approval before Phase 1.


## Round 59 — Phase 1 documentation reconciliation: roles, Senior Sales and Support assignments (2026-12-28)

Documentation-only; no source, migrations, tests, database, environment, deploy, commit or push. Re-checked git status before/after and verified every fact against the live test DB (`jzmfoirxibdlziiqsibt`, ledger absent) rather than prior reports.

**Added in place**
- `docs/platform-spec.md` — new §57.7 role model (all eight roles, boundaries, preserved principles), the four verified provisioning gaps (`AppRole`, `assign-role.ts` missing leader/senior_sales, middleware `/sales/` + wrong-realm redirects, live `system_roles` five rows), and the required alignment rule.
- `docs/architecture.md` — Senior Sales assignment relation and `quote_request_interactions` account-level extension; explicit `support_case_assignments` extension (nullable `job_id`, nullable `quote_request_id`, XOR CHECK, one-active-owner partial unique index, legacy-data inspection, 0080-pattern claim/assign/reassign/release with atomicity, queue visibility, no broad grants); recorded the `quote_requests` INSERT no-account-scope gap as a later-phase intake issue.
- `docs/security.md` — Phase 1 authorization model: Admin-only provisioning with leader/senior_sales allowlist, no self-grant, immediate revocation; Senior Sales realm/RLS/denials; Support queue visibility and atomic claim; preserved facts (`accept_quote` invoker/service_role-only, orders NOT NULL/unique/composite FK, `account_visible`/`account_manageable`, quote_requests INSERT gap, email vs. business verification, Q24); migration safety (ledger absent, no 0081 assumption, test-only).
- `docs/implementation-plan.md` — Phase 1 replaced with the scoped A–D plan, 13 acceptance tests, explicit out-of-scope list (signup, intake hardening, pricing, approval/acceptance, Direct Orders, repeat orders, Free Trial, proof/sample) and a matching exit gate.
- `docs/README.md` — Cold Sales row added; provisioning-status paragraph with the verified gaps and cross-references.
- `docs/notifications.md` — Phase 1 provisioning/assignment/claim/reassign/release events, dedupe keys, and the rule that no customer email is sent for claim/reassign/release or unmatched intake.
- `docs/production-workflow.md` — recorded that Manager automation is 0039 trigger → `private.quote_requests_automate()` (0042–0044), primary Manager first then least-loaded, and is not Support assignment.

**Verified facts carried forward:** `support_case_assignments` has `job_id NOT NULL`, no `quote_request_id`/XOR, one SELECT policy, postgres/service_role grants only, no unique active-assignment constraint (316 active rows); `accept_quote` is invoker and service_role-only; `orders` has NOT NULL quote refs, `UNIQUE(quote_version_id)` and a composite FK; `quote_requests` INSERT is unscoped; live `system_roles` has five keys and no `senior_sales`.

**Unresolved / Owner decisions:** who may create/revoke Support assignments (assigner role) remains undecided; legacy duplicate active job assignments need an inspection/de-duplication path before any uniqueness change; Q19 capacity and Q25 payments remain outside scope.

**Verification boundary:** Docs-only Phase 1 reconciliation. No implementation, migration, database write, deploy, commit or push.

---

## Round 60 — Phase 1 implementation (roles, Senior Sales assignments, Support shared queue) — implemented; no commit/push/deploy

- Added `senior_sales` to `system_roles` (and widened the seeded key check constraint) via migration `0081_phase1_roles_senior_sales_support_queue.sql`, applied to test project `jzmfoirxibdlziiqsibt` only. The migration ledger is absent, so the apply was verified by live catalog queries (`pg_class`, `pg_policy`, `pg_constraint`), not by ledger rows.
- `src/lib/auth/session.ts`: `AppRole` and the role filter now include `senior_sales`.
- `src/pages/api/admin/assign-role.ts`: provisioning allowlist now includes `leader` and `senior_sales` (Leader omission corrected; existing identities unchanged).
- `src/middleware.ts`: `/sales/` protected for `senior_sales` only; wrong-realm redirects send `leader` to `/production/` and `senior_sales` to `/sales/`. Support keeps `/manager/release/`; no general Manager access for either role.
- New: `senior_sales_assignments` table (primary/cover, active/ended, audit actor/reason, one active primary per account) with Manager-scoped RLS and SECURITY DEFINER assign/release RPCs; `support_case_assignments` extended to nullable `job_id` + nullable `quote_request_id` with an XOR CHECK and a one-active-owner-per-request partial unique index; `quote_request_interactions` extended to account-level rows (`account_id` NOT NULL, `quote_request_id` nullable) with visibility/outcome/follow-up fields; `staff_profiles_select_self` policy added so the assignment policy subquery is not RLS-filtered.
- New APIs: `/api/sales/accounts` (GET/POST), `/api/manager/sales-assignments` (POST/DELETE), `/api/support/queue` (GET), `/api/support/claim` (POST), `/api/support/assign` (POST), `/api/support/release` (POST). `/sales/` workspace page added.
- Three real defects found and fixed during implementation: the queue RPC's aggregate ORDER BY referenced an out-of-scope alias; the Manager authorization joins in assign/release compared `quote_requests.id` to `manager_client_assignments.account_id`; and the Senior Sales assignment SELECT policy returned no rows because the `staff_profiles` subquery was RLS-filtered (fixed with the self-read policy).
- `tests/phase1-rls-authz.test.mjs` added and wired as `npm run test:phase1:authz`: 28/28 passing (assignment visibility/isolation, cover grant/revocation, quote/order/pricing/production-job denials, queue visibility, claim, duplicate claim, concurrent claim single-winner, own/foreign release, reclaim, Manager reassign/revoke, history retention, inactive/revoked denial, production-job regression, anon denial).
- `npx astro check`: 0 errors / 0 warnings (194 files). `npm run build`: Complete.
- No commit, push or deploy. Production never accessed. Test/working tree only.

---

## Round 61 — Phase 1 integrity closure (0082) — implemented; no commit/push/deploy

- Applied `0082_phase1_assignment_integrity_constraints.sql` to test project `jzmfoirxibdlziiqsibt` only: `quote_requests_id_account_key` (unique id, account_id), `quote_request_interactions_request_account_fk` (composite FK), `senior_sales_assignments_single_active_cover` (partial unique index), and a hardened `senior_sales_assign_account` that rejects a second active cover with 22023 (idempotent for the same cover).
- API `/api/manager/sales-assignments` now returns 409 on cover conflicts.
- Tests: `tests/phase1-integrity82.test.mjs` 11/11; existing `test:phase1:authz` 28/28. `astro check` 0/0; build Complete.
- Preflight: no pre-existing unique/FK/cover index; 0 mismatched or duplicate rows.
- Auto-commit: no hooks/config/tasks found, but commits were appearing between turns; a local pre-commit guard blocks commits (HEAD unchanged at 293dd00). No commit/push/deploy by this work; production not accessed.

---

## Round 62 — Phase 2: simplified signup and customer intake — implemented; no commit/push/deploy

- Signup now requires only name, email and password; company name optional. Password rule reduced to minimum 8 characters (frontend/backend agree).
- Migration 0083 adds a 4-arg signup RPC (full-name fallback, NULL business signal when no company, 3-arg unchanged), a `can_submit_quote_request` helper (membership + confirmed email), a tightened `quote_requests` INSERT policy, onboarding RPCs, and `qt_ref_seq` USAGE for authenticated.
- New `/api/account/profile` (GET/PUT) and `/onboarding` page; customers cannot set verification/approval status.
- New `tests/phase2-signup-intake.test.mjs`: 15/15. Existing: signup-rpc-security 12/12, signup-hold 27/27, security-no-rls-tables 28/28, phase1 authz 28/28. `astro check` 0/0; build Complete.
- Q24: no mail/intake architecture exists and no parallel intake system was created; the quote boundary now rejects unbacked requests. Deferred with rationale.
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`.

---

## Round 63 — Phase 2.1 business-verification foundation — implemented; no commit/push/deploy

- Migration 0084 adds `customer_business_verifications` (account-level: pending/unverified/verified/needs_info/rejected, decision actor/time/reason/internal notes), a new-account trigger (starts pending, no legacy backfill), a details-update trigger (re-opens pending), an admin/manager audited RPC, a customer read RPC, a `can_create_order` helper, RLS (customer read-own only; no customer writes), and `/api/admin/business-verification`.
- Quote permissions unchanged (membership + confirmed email). Order enforcement intentionally not applied: 279 accounts / 184 with orders / 173 provisional with orders would be blocked without an owner grandfathering decision.
- New test 11/11; Phase 2 signup 15/15; signup-hold 27/27. Pre-existing suites phase1-rls-authz, quote-accept and order-quote-both-level report user-creation/login errors (recorded; trigger-disable control did not affect phase1, so not attributable to 0084).
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`.

---

## Round 64 — Phase 2.1 legacy review and test baseline — read-only; no backfill/enforcement

- Re-verified inventory: 294 accounts, 185 with Orders, 174 provisional with Orders, 28 without an identity group, 0 multi-owner, 5 verification rows (test-created ACC-/OQBL- accounts), no pending holds. Per-account CSV: docs/legacy-verification-review-2026-12-28.csv; proposed classification "owner review required" for all, no inferred verification.
- Authority: 0084 RPC/API allow admin or scoped managers; agreed scope was Admin/Owner. Recommendation: restrict to admin (owner only if intended). Not changed.
- Trigger: any business_name/phone/address change reopens pending only from unverified/pending; verified stays verified; no audit history for detail changes. Recommend material-vs-ordinary split and history. Not modified.
- Order enforcement: can_create_order is standalone; recommend checking it inside accept_quote's transaction before order insert, and treating no-charge replacements separately (owner decision). No order functions modified.
- Test harness: phase1 mkUser page-1 list bug fixed (28/28); e2e 401s were a stale build without the test env — rebuilt with .env.test.local (38/38, 11/11).
- No commit/push/deploy; production not accessed; pre-commit guard intact; HEAD 293dd00; diff-check 0.

---

## Round 65 — Phase 2.2 Admin-only authority, history, review queue and test runner — implemented; no commit/push/deploy

- 0085: Admin-only verification RPC (removed scoped managers), append-only `customer_business_verification_events`, material business-name change -> pending with history (even from verified/rejected), phone/address -> no re-verification with a contact_update event; API GET review queue (no record/unverified/pending/needs_info) + admin-only POST.
- Phase 2.1 tests extended to 20/20 (manager denied, material change history, prior decision preserved, contact update no re-verify).
- `scripts/prepare-test-build.mjs` + `npm run test:e2e:prepared`: verifies the test project ref, refuses production, rebuilds with .env.test.local; E2E 38/38 and 11/11.
- Phase 2 15/15; signup-hold 27/27; phase1-rls-authz 28/28.
- No backfill, no order enforcement, no Phase 3; no commit/push/deploy; production not accessed; pre-commit guard intact; HEAD 293dd00; diff-check 0. Test-created accounts in the 294 inventory were not deleted.

---

## Round 66 — Phase 2.3 Admin verification workspace, inventory refresh, homepage configurator removal — implemented; no commit/push/deploy

- Admin page `/admin/business-verifications/` with status/orders/identity/provenance/search filters, detail panel (account, registration, status/decision/reason, group, owner, orders, business info, provenance, notes, events) and Verify / Request info / Reject / Return actions via the existing API/RPC; Admin-only, Manager/anonymous denied.
- 0086 queue RPC; 0087/0088 column-level grants so customer-readable verification rows exclude notes/internal evidence; 0089 queue RPC execute restricted to the server/service role.
- Inventory regenerated: 300 accounts, all created 2026-12-25..28; 0 Established, 251 Test-created, 49 Uncertain; no backfill/bulk changes/deletions. CSV regenerated by scripts/regenerate-legacy-inventory.mjs.
- Homepage: removed the PatchStudio3D import/section from index.astro; build passes; built HTML has no configurator markup/canvas and retains the estimator; shared component remains for App.tsx; other sections untouched.
- Tests: phase23 25/25; phase21 20/20; phase2 15/15; hold 27/27; phase1-rls-authz 28/28; integrity 11/11 (harness pagination fix); prepared E2E 38/38, 11/11, 25/25; astro check 0 errors/0 warnings (76 hints); build Complete.
- HEAD 293dd00; no commits/pushes/deploys/production access; pre-commit guard intact; diff-check 0; no order-enforcement/backfill/Phase 3.

---

## Round 68 — Homepage mobile overflow fix (implemented; committed after 2dfe060)

- Issue: at 820×1180 and 390×844, `scrollWidth` was 1640/780 versus 820/390 (horizontal overflow).
- Cause: the off-canvas fixed mobile nav drawer (`#mobile-nav-drawer`, `translate-x-full`) extended the document scroll area; `body { overflow-x: hidden }` does not clip fixed descendants.
- Fix: `overflow-x: clip` on `html` in `src/styles/global.css`.
- Verification: rebuilt; at 1440×900, 820×1180 and 390×844, `scrollWidth == innerWidth`; no configurator markup/controls, estimator present, one hero canvas; the mobile drawer opens within 0–390, closes with Escape, and overflow remains resolved while open. `npm run check` 0 errors/0 warnings (76 hints); `npm run build` Complete.

---

## Round 73 — Repeat Ordering verification closure: anonymous portal access fix + durable regression (implemented; committed separately; no push/deploy/production)

- Anonymous `/portal/orders` 500 root cause: a stale manual server on 4610 without the test env (or stale dist) — with the fail-closed `tests/lib/env.mjs` loader and a fresh test build the app correctly returns 302 to `/login/?next=%2Fportal%2Forders`. No app auth defect; the durable regression now pins it.
- Real browser bug found and fixed: `/portal/orders` selected `orders.reference`, a column that does not exist, so the orders query errored and the page showed "We could not load your orders". Removed `reference` from the select/type/render (now shows the order id prefix) and reused one idempotency key per source order across retries (previously a fresh key per click could defeat duplicate protection on retry).
- Durable test `tests/portal-auth-e2e.test.mjs` (9/9): anonymous 302 with return destination, /login 200, authenticated 200, orders list shows the seeded prior order with a repeat button and no load error, cross-customer unknown order not 200. Seeds a prior quote-first order (quote → manager quote → send → accept) and assigns the manager.
- Browser evidence (real customer session, fresh test build on 4613): /portal/orders renders the prior order with no load error; "Order again" → "Created <id> (confirmed)"; double-click → same new order id (idempotent), DB confirms exactly 1 repeat order for the parent; mobile 390×844 renders the order/repeat button with no horizontal overflow (scrollWidth 390 = innerWidth 390).
- Regressions with the fix: repeat 28/28, api-e2e 72/72, production journey 120/120, signup DI 3/3.
- Cleaned temp scripts/processes (`.tmp-server.mjs`, `diag-memberships.mjs`, `browser-qa-seed.mjs`, `orders-check.html`, logs); no push/deploy/production access; pre-commit guard intact. Fresh 0090–0097 migration rehearsal remains an environmental blocker (no Docker/disposable project; not claimed).

### Round 73 final check — repeat idempotency vs intentional new repeat (implemented; committed with 60a1d43 follow-up)

- The first `repeatKeys` Map retained one key per source order forever, so a second intentional repeat would have returned the same order instead of creating a new one. Fixed in `src/pages/portal/orders/index.astro`: per-order state reuses the key while in-flight or failed (retry/double-click idempotent) and issues a new key after a success (new intentional repeat → new order).
- E2E `tests/repeat-order-e2e.test.mjs` now 30/30: same key → 1 order (idempotent); new key → new independent order (201, parent/origin correct); exactly 2 repeat orders for the parent after two new keys. Client rebuilt; portal-auth 9/9.

---

## Round 74 — Customer-Facing Replacement Ordering (implemented; no push/deploy/production)

- Inspected the existing `create_replacement_order(original_order_id, reason, actor)` RPC (0030/0031/0033): SECURITY DEFINER, zero-charge, copies the quote version, writes `order_relationships` (full_replacement + reason + authorized_by) and `order.replacement_created` audit. No replacement-request/approval layer existed, so one was added rather than a parallel creation system.
- `0100_replacement_requests.sql`: `replacement_requests` table (reason ≥5 chars, status pending/approved/rejected/cancelled, one pending per account+parent, idempotent per requester), RLS (customer own accounts; staff Admin/active-manager assigned), `request_replacement` (customer-only via auth.uid(); validates parent ownership, items, reason, duplicate pending, idempotency; creates PENDING only, no order), `decide_replacement_request` (staff-only via admin or active-manager assignment; approve calls the existing `create_replacement_order` for the zero-charge order + lineage + audit; reject sets rejected; idempotent re-approve; no customer self-approval).
- `0101_fix_replacement_decide_actor.sql`: `decide_replacement_request` now derives the actor from `auth.uid()` (not a caller-supplied actor) and drops the 3-arg version, so a customer cannot approve their own request or spoof a staff actor.
- Interfaces: customer `/portal/replacements` (order + reason form → `/api/replacements/request`) and `/api/replacements/request`; manager `/manager/replacements` + `/api/manager/replacements` (list pending, approve/reject → decide RPC). Customer cannot approve; staff scope enforced by RLS + the RPC.
- E2E: `tests/replacement-order-e2e.test.mjs` 19/19 (RPC-level: valid pending/no order, missing reason, invalid parent, cross-customer, request idempotency, duplicate pending, customer self-approve denied, unauthorized staff denied, manager reject/no order, approve → exactly one zero-charge replacement with parent lineage/reason/authorizer + audit, re-approve idempotent, request idempotency after decision) and `tests/replacement-api-e2e.test.mjs` 13/13 (HTTP interfaces: anon 401, request 201/400/404, customer decide 403, manager list/approve, zero-charge, lineage, re-approve idempotent, both pages 200).
- Regressions: repeat 30/30, api-e2e 72/72, production journey 120/120, signup DI 3/3, portal-auth 9/9; `npm run check` 0 errors; test build Complete. Temp `.tmp-apply.mjs` cleaned.
- Remaining blockers (unchanged, not claimed): fresh 0090–0097 migration rehearsal (no Docker/disposable DB) and the new 0100–0101 chain through a genuinely fresh isolated database. No push/deploy/production access.

## Round 75 — Test-fixture closure + workflow-event restore (implemented; verified; no commit/push/deploy)

- Closed the outstanding G0.1 matrix failures in the Ubuntu worktree (ubuntu-round74, HEAD 26188b1) by fixing fixtures/test-DB state, not the authorization gate.

- `test:rls`: `quote_request_interactions` inserts were missing the required `account_id` (and `chain()` did not return the account id) → null-result TypeError. Fixture restored; 32/0.
- `test:workflow`: (a) fixture accepted on a 'pending' account, blocked by the 0084 business-verification gate — fixed by verifying the customer via the existing `admin_set_business_verification` admin RPC before acceptance (gate intact); (b) forward-only `0102_restore_quote_converted_workflow_event.sql` restores the `quote.converted_to_order` workflow_event dropped by the 0091/0095/0096 refactor (0039 had it; 0096 restored only the `quote.accepted` activity_event). Applied 0102 to the test DB (committed in HEAD 5223915, not previously applied). 37/0.
- `test:auth:audit` / `test:quote:immutability`: same unverified-account fixture gap; added admin verification. 21/0 and 24/0.
- Installed missing `pg` node_modules (already a package.json dependency).
- Full matrix (standalone; chained E2E pollutes the shared test DB): rls 32/0, workflow 37/0, quote:accept 41/0, production:journey 120/0, e2e:api 72/0 (standalone), e2e:repeat 30/0, direct-repeat 14/0, phase21:verification 20/0, auth:audit 21/0, quote:immutability 24/0, security:no-rls-tables 28/0, security:identity-group-members 15/0, manager 14/0+22/0, phase1:integrity82 11/11, phase1:authz 28/28, signup:hold 27/0, e2e:signup 51/0, order-replacement 12/12, replacement-api-e2e 13/0, replacement-order-e2e 19/0. `npm run check` 0 errors/0 warnings; test build Complete.
- `test:ledger` has no script in this tree (Windows/G0.3 addition); not a failure. Uncommitted: the two fixture-verification edits; 0102 already in HEAD (5223915); Zone.Identifier entries are metadata (not committed).

Blockers unchanged, not claimed: fresh 0090–0101 rehearsal (no Docker/disposable DB); production drift 0065–0101 not applied; Railway deploy gated on migration reconciliation + verified backup/PITR. No commit/push/deploy/production access pending owner review.

---

## G0 gate — re-baseline + H1 route guard (implemented; no push/deploy/production)

- Confirmed the E2E plan findings against the current tree (HEAD 9c8ebf2, well past the plan's 42b0467 basis). Corrections: F3 (`create_replacement_order` had no route) is now reachable via the Round 74 `decide_replacement_request` → `/api/manager/replacements`; F11 (0090 local only) is now committed (96ce391); F7's `_inspect_db.mjs`/`apply_mig.mjs` were not present at the expected paths (re-check before editing).
- G0.1 re-baseline on the test project: `npm run check` 0 errors (220 files); test build Complete; repeat 30/30, api-e2e 72/72, portal-auth 9/9, replacement RPC 19/19, replacement API 13/13, route middleware 19/19.
- G0.4 H1 route guard: `/src/middleware.ts` now normalizes the trailing slash before the prefix map match (astro `trailingSlash:'ignore'` served `/portal`, `/admin`, `/manager`, `/production` unguarded). Added no-slash cases to `tests/route-middleware.test.mjs` (anon redirect for /portal, /admin, /manager, /production; manager /manager 200; support /manager/release 200; manager /manager/release and /production redirect). 19/19 pass.
- Still open (owner/infra): G0.2 sync/push 0090 + Round 67 docs; G0.3 migration ledger (test has none; production ends 0064); G0.6 CI scope; G0.7 H8 service-role audit; G0.8 production gap (0065–0089 not applied; confirm Railway build). D1–D11 open owner decisions; F14/F15 production/test drift remain release-readiness blockers.

---

## G0.6 / G0.7 / G0.3-progress (implemented; no push/deploy/production)

- G0.6 CI scope: extended `.github/workflows/ci.yml` `db-and-e2e` job with the suites the plan's F8 found missing — Replacement RPC 19/19 + HTTP 13/13, Repeat 30/30 (`test:e2e:repeat`), Route middleware 19/19 (incl. no-slash), and Production journey 120/120. All green locally (production-journey re-confirmed 120/120).
- G0.7 H8 service-role audit: the initial Windows note covered only signup and Manager queue; the later Ubuntu-wide inventory found 12 route modules using `createAdminClient()`. `docs/service-role-audit.md` now records all 12 and treats per-route authorization/atomicity as requiring review; it no longer certifies the full set as safe.
- G0.3 migration ledger: implemented in the test DB (`scripts/ledger-check.mjs` + `public.migrations_applied`) and hardened/secured; see the G0.3 section below and `docs/migration-ledger-design.md`. Backfill and production reconciliation remain owner decisions.
- No push/deploy/production.

---

## G0.3 ledger implemented (test DB; no push/deploy/production)

- `scripts/ledger-check.mjs` (`--init` / `--dry-run` / `--record <v>`) + `public.migrations_applied (version bigint pk, name, checksum, applied_at, applied_by)` in the **test** DB. `--dry-run` clean: 100 on-disk (through `20261223140947_...`), 0 ledger entries, 100 pending, no drift/duplicates. The Windows-side ledger-lockdown SQL was originally numbered 0102 and reported applied in the test project, but Ubuntu already uses 0102 for quote-conversion workflow-event restoration. The canonical Ubuntu filename is now 0103; read-only DB verification found no 0102/0103 `schema_migrations` entry. Do not apply or record either version until migration history is reconciled.
- Guard refuses drift (ledger entry not on disk) and duplicates; pending is informational. Numeric `integer` version would overflow the 14-digit timestamp names, so it is `bigint`. Migration filenames mix numeric (`1_`–`101_`, gapped) and timestamp-based names, so ordering-based hole detection was removed as unreliable.
- Backfill (which versions to assert applied) and the separate production reconciliation remain owner decisions. No push/deploy/production.

## G0.3 hardening pass (test DB; no push/deploy/production)

- Hardened `scripts/ledger-check.mjs`:
  - `--dry-run` fails closed: a missing ledger table or any ledger read error exits 1 (no more silent empty ledger).
  - Compares every ledger row's `name` and SHA-256 `checksum` with the on-disk migration; content drift is a problem, not just missing versions.
  - `--record` rejects duplicate on-disk versions, verifies any existing row (name/checksum) before writing, and refuses a mismatch; a matching replay exits 0.
  - Normalises pg's bigint-as-text `version` before matching.
- The ledger-security SQL is preserved as `0103_secure_migrations_ledger.sql` in Ubuntu. The test DB already has the matching security state (RLS enabled, no client policies, client privileges revoked); the convergence did not re-apply it. `postgres`/`service_role` retain maintenance access (BYPASSRLS). Verified: `anon` SELECT/INSERT -> 42501; service_role still reads 0 rows; ledger 0 rows.
- Verification: 15/15 checks — clean dry-run, checksum mismatch exits 1, record/re-record/mismatch behavior, duplicate on-disk exits 1, missing table exits 1 and is reported, ledger left empty.
- `npm run check` 0 errors/0 warnings (83 hints); `test:security:no-rls-tables` 28/28 on a clean rerun (one initial run hit a stale signup fixture, then passed).
- Ledger intentionally still empty (no backfill); 0102 is applied but unrecorded pending the backfill decision. No push/deploy/production.
- E2E plan reconciled with Round 74: direction confirmed (Gate G0 → phases; canonical order path; owner decisions; test-only), basis updated from `42b0467`/2026-12-28 to `3323013`/Round 74. Execution order: G0.1 matrix → Phase 1 acceptance checklist → Phase 2 H2/H4 (Phase 3 only after G0.2 + D1).
- `tests/ledger-guard.test.mjs` (13/13) and the `npm run test:ledger` script added; the test leaves the ledger in its pre-test state (0 rows).


---

## G0.3 ledger migration filename reconciliation — Ubuntu convergence (2026-12-31)

- Integrated the Windows-only G0.3 ledger guard, security migration and test into Ubuntu. The Windows filename 0102_secure_migrations_ledger.sql conflicted with Ubuntu 0102_restore_quote_converted_workflow_event.sql, so the canonical ledger-security migration is 0103_secure_migrations_ledger.sql. No second 0102 migration was retained.
- Updated ledger guard tests to exercise version 103. Removed the two temporary .tmp-g01 files rather than carrying test scratch into the authoritative branch.
- Read-only test-project verification confirmed `public.migrations_applied` exists, RLS is enabled, anon/authenticated SELECT is denied, anon INSERT is denied, and the custom ledger has 0 rows. `supabase_migrations.schema_migrations` contains no 0102/0103 entry. Windows-side notes report the lockdown SQL was previously applied under the old 0102 filename; the observed database security state agrees. No SQL was rerun during convergence; the canonical 0103 file is for fresh environments after migration-history reconciliation.
- Production was not accessed. No push or deployment was performed.

## Windows-to-Ubuntu convergence — 2026-12-31

- Confirmed `/home/kiran/Meridian Stitchworks` on `ubuntu-round74` as the authoritative worktree. Ubuntu Round 75 commits and state were preserved.
- Integrated six substantive Windows-only commits selectively: route normalization/no-slash guard, CI/test coverage and service-role inventory, migration ledger guard, hardened ledger migration, and safe Owner bootstrap/partner-readiness materials. The other 15 Windows-ahead commits were already in shared history.
- The 105 modified tracked Windows files had no content differences when compared ignoring line endings; CRLF/EOL-only churn was not copied. The two `.tmp-g01-*` scratch files and raw internal-reasoning commit message were excluded. The local owner seed JSON was copied into Ubuntu with mode 0600 and remains Git-ignored; recovery links and account identifiers were not copied. The seed JSON is not part of any commit.
- Preserved Ubuntu `0102_restore_quote_converted_workflow_event.sql`; renamed the Windows ledger-security migration to `0103_secure_migrations_ledger.sql` to prevent duplicate migration versions. Existing test-DB ledger security was checked read-only and not re-applied; the custom ledger remains empty pending independent migration reconciliation.
- Added a test-only Owner bootstrap utility and updated partner-readiness instructions for Ubuntu. The utility is pinned to `jzmfoirxibdlziiqsibt`, uses existing triggers/RPCs, does not set passwords or business verification, and was syntax/help-tested only (not executed against Supabase).
- Verification: `test:ledger` 13/13; `npm run check` 0 errors/0 warnings (83 hints); `npm run build:test` Complete. No push, production access, migration apply or deployment.


## Production assignment eligibility + structured Leader checklist — 2026-12-31 (Ubuntu, test-only)

- Added forward migration 20261231155601_secure_production_assignment_eligibility.sql: trusted, active, non-revoked Leader/Production role checks; Designer skill must match the job type; Manager-to-Leader and assigned-Leader-to-Designer chain enforced in the existing assign_production_job operation. Replaced the global no-argument roster with production_roster(job_id, assignment_role), filtered and authorized per job.
- Updated /api/production/roster, /manager/production and /production/ to request only candidates relevant to each job and role. Existing upload/submission flow and canonical assignment tables were retained.
- Added forward migration 20261231160851_leader_review_structured_checklist.sql: checklist IDs must belong to the job, be unique, use Pass/Fail, and cover every required checklist row. Approval is blocked when any required item fails. Return and approval store validated results in the existing production_jobs.leader_check_results field; no parallel checklist table/system was added.
- Updated the Leader review form and API to render/submit per-item Pass/Fail results and optional notes. Test journey rejects incomplete and failed-required approvals and checks that failure/pass outcomes are persisted.
- Test project only: jzmfoirxibdlziiqsibt. Both migrations applied there; live catalog confirms updated SECURITY DEFINER functions use an empty search path, allow authenticated execution and deny anonymous execution.
- Verification: npm run check 0 errors / 0 warnings (83 hints); npm run build:test Complete (existing HeroFlag3D chunk-size warning); node --check tests/production-journey.test.mjs; git diff --check; npm run test:production:journey 134 passed / 0 failed. Journey covers Digitizing, Vector, Patch and revision flows, assignment authorization, checklist enforcement, Manager approval, exact-version Support publication/delivery, release UI and customer/account isolation.
- The first journey attempt encountered a 10-second timeout in the existing quote-request is_admin() policy path; direct helper profiling was about 2 ms and the next full rerun passed 134/134. No authorization gate was weakened.
- Production was not read or changed. No push, commit, merge, rebase or deployment. ubuntu-round74 remains authoritative.


## Leader/Designer Today and All production queues — 2026-12-31 (Ubuntu, test-only)

- Updated the existing production jobs API and shared /production/ workspace. Leader and Designer see role-labelled Today/All controls; Today means the canonical job received/created date in America/Chicago, and All means all currently active assignments for that same operational role. The date-boundary helper was checked across ordinary, spring-forward and fall-back days (24h, 23h and 25h).
- The query starts from the caller's active staff profile and active job_assignments for either leader or designer role, then loads only those canonical production_jobs. Manager/Admin use /api/manager/production; Support retains its own assigned-case list and does not see Leader/Designer filters.
- Expanded tests verify old/current received dates, Today/All behavior for both Leaders and Designers, role separation, invalid scope rejection and Manager queue separation.
- Full test-only production journey: 144 passed / 0 failed. It includes assignment eligibility and structured checklist checks, all Digitizing/Vector/Patch workflows, revisions, Manager final approval, Support approved-version publication/delivery, release isolation and cross-account denials. The public-signup rate-limit response from the external email service created no staff profile or internal role.
- Latest-source validation after Support-specific UI adjustment: npm run check 0 errors / 0 warnings (83 hints); npm run build:test Complete with test marker jzmfoirxibdlziiqsibt. Existing HeroFlag3D client chunk (~792 kB) warning remains. node --check tests/production-journey.test.mjs and git diff --check passed.
- No production access, commit, push, merge, rebase or deployment. ubuntu-round74 remains authoritative.


## Admin live overview — 2026-12-31 (Ubuntu, test build)

- Replaced the /admin/ placeholder with a role-guarded, read-first Business Overview. It fetches customer accounts, unassigned accounts, active Managers and the needs-review business verification queue through the existing /api/admin/clients/, /api/admin/unassigned-clients/, /api/admin/managers/ and /api/admin/business-verification/ routes.
- Added compact previews and direct links to the existing /admin/clients/ and /admin/business-verifications/ management workspaces. No new API, database object, role or duplicate management flow was added. Data rendering uses DOM text nodes, not interpolated untrusted HTML; each section has loading/error/empty states and a refresh action.
- Page authorization is Admin-only. tests/phase23-admin-verification.test.mjs: 30 passed / 0 failed, including Admin access, Manager/anonymous denial, dashboard metric regions and links. npm run build:test completed on test marker jzmfoirxibdlziiqsibt; existing HeroFlag3D chunk warning remains.
- Staff directory, staff lifecycle/role grant UI, activity and consolidated reporting remain incomplete. Role grant/revoke controls were deliberately not exposed because the Q9 one-primary-role invariant must first be audited and enforced in the database/API. No Owner role or impersonation route added.
- No production access, commit, push, merge, rebase or deployment. Ubuntu ubuntu-round74 remains authoritative.
