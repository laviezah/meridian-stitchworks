# Meridian Stitchworks — Documentation Index

This documentation describes **one integrated application**: the public B2B website plus authenticated Customer, Senior Sales, Support, Manager, Admin/Owner and Production workspaces. Manager, Leader and Designer are distinct roles; the production hierarchy adds no separate workspace. The active documents below form one specification set; they do not define separate applications or competing data stores. The nine legacy USA Digitizers screenshots supplied in `web.zip` are interpreted in [platform-spec.md §12](platform-spec.md); they are workflow references, not authority to copy branding, sample data or legacy permissions.

## Start here

| Document | Authority |
|---|---|
| [platform-spec.md](platform-spec.md) | **Product and business authority:** user journeys, surfaces, business rules, accepted decisions, requirements and acceptance criteria. |
| [architecture.md](architecture.md) | **Technical authority:** canonical data model, source of truth, domain operations, transactions, statuses and application integration. |
| [security.md](security.md) | **Security authority:** identity realms, permission boundaries, Manager client scoping, delegated Leader/Designer job scope, RLS, Storage and denial tests. |
| [notifications.md](notifications.md) | **Notification authority:** customer milestones, staff/admin recipients, channels, reminders, privacy and delivery reliability. |
| [production-workflow.md](production-workflow.md) | **Production-process authority:** Designer assignments in the **For Digitizer’s/Vector Team** section, Leader coordination, job packets, skills, submissions, revisions, proof preparation and the outsourced patch handoff boundary. |
| [implementation-plan.md](implementation-plan.md) | **Delivery authority:** implementation sequence, exit gates, end-to-end checks and release controls. |
| [activity-log.md](activity-log.md) | **Operational record:** what was done and verified each round, current gaps, and next steps. Update it every round. |
| [../prd.md](../prd.md) | **Public website and acquisition authority:** marketing pages, content, SEO, navigation, accessibility and lead-entry points. Authenticated workflow details defer to the platform spec. |

## Roles and workspaces

| Workspace | Route | Scope |
|---|---|---|
| Customer | `/portal/` | The user's own customer company and permitted customer-facing records. |
| Cold Sales | *external* | Sales representative working outside Meridian; no Meridian account, login, role, API permission or customer-record access. |
| Production — Designer | `/production/` | In **For Digitizer’s/Vector Team**, the Designer performs only jobs assigned to them; no prices, customer contact details or partner data. |
| Production — Leader | `/production/` | Supervises jobs delegated by the Manager, sees Today/All views only within that scope, and assigns/coordinates a Designer per the shared-pool rule in platform-spec.md M6. |
| Senior Sales | `/sales/` | Restricted relationship role; sees only customer accounts explicitly assigned by a Manager (primary owner or temporary cover). Manages follow-ups, Free Trial feedback, history and handoffs to Support; cannot quote, price, order, approve production or publish proofs. |
| Support | `/manager/` | Least-privilege role with explicit Quote Desk and release route allowlists; claims/works Quote Requests (shared unassigned queue exception to Q21), prepares/prices/sends routine quotes within Owner-configured limits, records verified external approval, and publishes exact Manager-approved deliverable versions. Cannot assign production staff or approve production quality. |
| Manager | `/manager/` | Only customer accounts assigned by Admin; assigns Senior Sales within scope, approves quote exceptions/escalations, manages orders/workload, assigns jobs to Leaders and retains final quality approval. |
| Admin / Owner | `/admin/` | All business records, staff and settings; Owner-configured Support pricing limits, exceptional quote authoring (no Free Trial override), Admin-only partner costs and Admin→Manager client assignment control. |

**Role distinction:** The Manager owns assigned-client order/workload operations, assigns Senior Sales within scope, approves quote exceptions, creates jobs, assigns them to Leaders, and retains final quality approval. A Leader supervises delegated production, performs the first completeness check, and assigns/coordinates the named Designer. Support is a separate limited staff role in the existing Manager workspace; it handles routine quoting for assigned/claimed Quote Requests and publishes only Manager-approved deliverables after approval. Cold Sales is an external function with no Meridian account. Preserve screenshot labels: individual assignee **Designer**, separate field/filter **Leader**, and section heading **For Digitizer’s/Vector Team**. Designer and Digitizer refer to the same production function/person, not separate roles. Production skills are `digitizing`, `vector_art` and `patch_prep`; patch manufacturing is outsourced, with no in-house Patch Production role or partner login in the first release.

**Provisioning status (implemented 2026-12-28, Round 60).** `system_roles` now carries six staff keys — `admin`, `leader`, `manager`, `production`, `support`, `senior_sales` — with `customer` as the customer realm rather than a staff role. `src/lib/auth/session.ts` types `AppRole` with `senior_sales`; `src/pages/api/admin/assign-role.ts` allows `admin`, `manager`, `leader`, `support`, `production` and `senior_sales`; `src/middleware.ts` protects `/sales/` for `senior_sales` only and routes wrong-realm `leader` and `senior_sales` sessions to `/production/` and `/sales/` respectively. Support keeps its restricted `/manager/release/` access and has no general Manager access. Admin-only provisioning, no self-grant, immediate revocation and API-level authorization are enforced by the existing RPCs and route handlers. See platform-spec.md §57.7, security.md §Round 60 and activity-log.md Round 60.

## One source of truth

- One Supabase PostgreSQL database per environment is authoritative for business records.
- One shared, versioned service/form contract defines category fields and options; frontend and server validation use it.
- One domain operation owns each business write; every workspace calls the same operation.
- Quotes, accepted orders, jobs, files, statuses, assignments, activity and notification delivery each have one canonical record/source as defined in [architecture.md](architecture.md).
- Dashboards, counters, badges and customer progress are derived views, not editable duplicate state.
- Immutable quote/order snapshots preserve history and point to the exact source version; they are not independently editable copies.
- [service-catalog.md](../service-catalog.md) is an **unapproved historical business reference**, not the runtime form schema, price authority, turnaround promise or service-capability approval.

## Precedence and conflict handling

Authority is specific to the subject; no document overrides all the others:

1. **Business behavior and settled decisions:** `platform-spec.md`.
2. **Data ownership, canonical records, domain operations and technical design:** `architecture.md`.
3. **Permissions, identity separation and enforcement:** `security.md` (mandatory even when a feature description is broader).
4. **Notification recipients, customer milestones and delivery timing:** `notifications.md`.
5. **Production task execution:** `production-workflow.md`.
6. **Build order and release gates:** `implementation-plan.md`.
7. **Public-page content and SEO:** root `prd.md`, subject to the business-truth rules in `AGENTS.md`.

A lower-level plan, old issue, sample, service-catalog entry or user-interface label cannot create a second business rule. If an unresolved decision is found, record it in the platform spec's open-questions section and keep the implementation blocked only where the decision is genuinely required.

## Historical planning documents

The original `docs/ways-of-work/plan/meridian-29-page-platform/` feature plans describe an earlier static, simulated quote-form concept. They are retained for history and any still-useful public content ideas only. They are **superseded for quoting, customer identity, data persistence, roles, pricing, turnaround, order creation and fulfilment** by the current documents indexed above. Do not implement their simulated reference numbers, fourth quote category, fixed prices or guaranteed turnaround statements.

## Usability standard

Every workspace must be simple for people who are not comfortable with complex software: plain words, readable text, large touch targets, short guided forms, one obvious next action, clear status text, preserved entered data, and no reliance on hover or colour alone. Apply the accessibility and acceptance requirements in [architecture.md](architecture.md) and [implementation-plan.md](implementation-plan.md) to every role—not only customers.



## Round 57 — Additional role workspace and workflow authority

The product now includes a restricted Senior Sales relationship-management workspace at /sales/. Senior Sales can access only customer accounts explicitly assigned by a Manager within that Manager's own assigned-client scope. Cold Sales remains an external function with no Meridian login. Support remains in the existing Manager workspace but now owns routine formal quote preparation/sending and authorized quote conversion for assigned Quote Request cases; this does not grant production assignment or production approval.

The new workflows extend the existing canonical quote_requests → quotes / immutable quote_versions → accept_quote → orders → production_jobs chain. Customer Place an Order creates a Quote Request, not an Order. Support-assisted email intake and Senior Sales handoffs must use that same request chain. The Senior Sales assignment relation is distinct from Admin-controlled Manager ownership and job-level Support assignments because it represents a different scope, not a duplicate customer or order system.

See platform-spec.md §57 for business authority, architecture.md Round 57 for data/domain integration, security.md Round 57 for enforcement, notifications.md Round 57 for events, production-workflow.md Round 57 for production continuity, and implementation-plan.md Round 57 for sequencing.

## Round 62 — Phase 2: simplified signup and customer intake (implemented; no commit/push/deploy; production not accessed)

### Signup (name, email, password only)
- `src/pages/signup.astro`: company name field removed; copy states email verification is required and company details can be added afterwards.
- `src/lib/customer-signup.ts`: company name optional; password rule reduced to a minimum of 8 characters (no upper/lower/number/symbol combination) — frontend and backend agree. Supabase Auth still applies its own breach/leaked-password protections.
- `supabase/migrations/0083_phase2_simplified_signup.sql`: adds a 4-argument `create_customer_account_at_signup` overload. With no company name the account is named after the user's full name (a person, not a fabricated business), the business-name identity signal stays NULL so it cannot create false duplicate candidates, and the identity-group label uses the account label. The 3-argument function is unchanged and still requires a company name (backwards compatibility for existing callers/tests).
- The RPC remains SECURITY DEFINER, service_role-only, validates the Auth user and profile, and is idempotent per user. Ambiguous duplicates still hold (no account, no merge).

### Progressive onboarding
- `supabase/migrations/0083...`: `customer_update_business_profile` (owner/staff only; accepts only company name, phone, address — no status/verification parameters) and `customer_my_profile` (caller's own memberships).
- `src/pages/api/account/profile.ts` (GET/PUT) and `src/pages/onboarding.astro`. Customers cannot set verification or approval status.

### Quote Request authorization
- `public.can_submit_quote_request(account_id)`: membership in the account plus a confirmed email in auth.users; the browser-supplied account ID is re-checked server-side.
- `quote_requests` INSERT policy now uses that helper and still requires `submitted_by_profile_id = auth.uid()`. Unconfirmed addresses cannot sign in, and unconfirmed memberships are denied by the helper. Sequence usage for `qt_ref_seq` granted to authenticated.

### Q24 external email intake
- No mail/intake architecture or intake table exists in the repository, and the brief forbids creating a parallel intake system. No intake path was invented. The quote-request boundary now rejects any request that is not backed by a confirmed, authorized membership, so unmatched senders cannot create customer requests. Deferred until an intake source exists; exact safeguard requirements are recorded in `docs/security.md`.

### Attachments and notifications
- Signed URLs are generated only by the authenticated `/api/files/[id]/sign` path via `src/lib/storage.ts`; no signed or public URLs appear in notification templates. Private storage remains private.

### Tests
- New `tests/phase2-signup-intake.test.mjs` (npm `test:phase2:signup`): 15/15 — signup without company, 4-arg RPC fallback and NULL business signal, 3-arg contract, nonmember blocked, confirmed member allowed, unconfirmed cannot sign in, helper allow/deny.
- `signup-rpc-security` 12/12, `signup-hold` 27/27, `security-no-rls-tables` 28/28, `phase1-rls-authz` 28/28.
- `astro check` 0 errors / 0 warnings (73 hints); `npm run build` Complete.

### Git / safety
- No commit, push or deploy; production not accessed; the pre-commit guard is intact. HEAD remains `293dd00`.

## Round 63 — Phase 2.1 business-verification foundation (implemented; no commit/push/deploy; production not accessed)

### Model (migration 0084)
- New account-level table `customer_business_verifications` (status: unverified/pending/verified/needs_info/rejected, decided_by/at, reason, internal notes). One row per account, so employee memberships cannot create conflicting states.
- New accounts start `pending` (trigger); existing accounts are NOT backfilled. Updating business signals re-opens `pending` only from unverified/pending.
- Admin/manager RPC `admin_set_business_verification` (audited to `activity_events`) + `src/pages/api/admin/business-verification.ts`; customers have no write path (RLS) and cannot self-verify.
- `can_create_order(account_id)` helper: true only when status = 'verified'.
- Quote permissions intentionally unchanged: `can_submit_quote_request` still requires membership + confirmed email only.

### Legacy inventory (live test DB)
- 279 accounts, 297 identity groups, 252 group memberships (27 accounts have no identity group); 184 accounts have 386 Orders; 173 provisional accounts have Orders; 5 confirmed groups; no pending signup holds.
- No account has a verification row yet (new signups only).

### Enforcement stop (owner decision required)
- The order-acceptance gate was intentionally NOT applied. With no verified legacy accounts, enforcing it in `accept_quote` would block every existing account from new Orders — 279 accounts / 184 with order history. Per the task's stop rule, this requires an owner decision on grandfathering before any enforcement migration.
- Recommendation: owner chooses (a) admin-reviewed backfill for established accounts with audit, or (b) a documented transition period with an explicit override; then wire `can_create_order` into `accept_quote` and direct/repeat creation.

### Tests
- New `tests/phase21-business-verification.test.mjs` (npm `test:phase21:verification`): 11/11 — new signup pending, no legacy backfill, quote permission unchanged (confirmed provisional owner submits), customer cannot self-verify, admin verifies with audit + actor, order gate opens, non-admin denied.
- Phase 2 signup suite 15/15; signup-hold 27/27.
- Observed pre-existing failures in `phase1-rls-authz`, `quote-accept` and `order-quote-both-level` at user creation/login (exact errors recorded); disabling the 0084 account trigger did not change the phase1 result, so they are not attributable to 0084. Not weakened or skipped.

### Git / safety
- No commit, push or deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`. 0084 is an untracked migration; the API route and test are new files.

## Round 64 — Phase 2.1 legacy review and test baseline (read-only; no backfill/enforcement; production not accessed)

### Re-verified inventory (live test DB, 2026-12-28)
- 294 accounts, 185 with Orders, 174 provisional accounts with Orders, 28 accounts without an identity group, 0 multi-owner accounts, 5 verification rows (all on test-created `ACC-`/`OQBL-` accounts from the e2e runs, not legacy), no pending holds (6 resolved duplicate holds).
- These counts differ from the earlier 279/184/173/27 snapshot because subsequent test runs created additional accounts in the shared test database. Per-account data is in `docs/legacy-verification-review-2026-12-28.csv`; the proposed review classification is "owner review required — no verification evidence" for every row. No account was classified verified from active status, order history, email confirmation, or group status.

### Verification authority discrepancy
- 0084's `admin_set_business_verification` accepts `is_admin()` OR `managed_account_ids()` (i.e., any manager with a scoped account), and the API allows admin/manager. The agreed requirement was Admin/Owner. Recommendation: restrict the RPC/API to admin (and owner only if the owner is intended to self-review), preserving manager scope elsewhere. Permissions were not changed.

### Business-detail re-verification behavior
- The 0084 trigger reopens `pending` on any change to business_name, phone or address, but only when the current status is `unverified`/`pending`; a `verified` account stays verified after any change, and `rejected`/`needs_info` are untouched.
- Verification history is not preserved: the row is updated in place, and detail-triggered changes write no audit event (only admin decisions do).
- Recommendation: treat company/business name as material (request review) and phone/address as ordinary contact (no status change); append a verification-history/audit row for material changes. Trigger not modified.

### Order-enforcement compatibility (no changes)
- `can_create_order` is a standalone helper (true only when status = 'verified'); `accept_quote` and `create_replacement_order` do not call it.
- Recommended transactional point: inside `accept_quote` after locking the quote/order and before inserting the Order, check `can_create_order(account_id)` and raise a clear error; future Direct/Repeat creation should use the same check. No-charge replacements linked to a legitimate existing Order should be handled separately (not a new commercial sale) — either exempt with an explicit replacement authorization or require the original account's verified state plus lineage/approval; this needs an owner decision. No order-creation function was modified.

### Test-harness repairs (test-only; no production code, no weakened assertions)
- `phase1-rls-authz`: `mkUser` only checked page 1 of `listUsers`, so a newly created user beyond page 1 produced "user not found". Fixed to use the create response and paginate when the user already existed. Suite now 28/28.
- `quote-accept` / `order-quote-both-level`: 401 on HTTP login came from a stale `dist/server` build that did not use the test environment. Rebuilt with `.env.test.local` loaded; both suites now pass (38/38 and 11/11). Add a build/test preflight so e2e never runs against a stale/non-test build.

### Test results
- phase1-rls-authz 28/28; quote-accept 38/38; order-quote-both-level 11/11; phase21 11/11; phase2 signup 15/15; signup-hold 27/27.

### Git / safety
- No commit, push, deploy or production access; pre-commit guard intact; HEAD `293dd00`; diff-check exit 0. Test-only harness change in `tests/phase1-rls-authz.test.mjs`; legacy CSV added under `docs/`; no status backfill, no enforcement migration, no Phase 3.

## Round 65 — Phase 2.2 Admin-only authority, history, review queue and test runner (implemented; no commit/push/deploy; production not accessed)

### Authority (decision A)
- 0085 makes `admin_set_business_verification` Admin-only (`is_admin()`), removing scoped-manager access. The admin API now requires `admin` only (GET queue and POST update).
- Managers can manage customer relationships but can no longer certify business identity. Owners were not granted a separate path; the agreed Admin/Owner role maps to Admin here.

### History and material changes (decision B)
- New append-only `customer_business_verification_events` (account, from/to status, reason, source admin/material_change/contact_update/system, actor, notes, timestamp) with a read policy for the account's members/admin. The current row is no longer the only evidence.
- Business-name change now requests review (`pending`, reason `material_change`) even from verified/rejected, and records the prior status in history. Phone/address changes do not re-verify and record a `contact_update` event with no status change.
- The previous admin decision remains in history; the current row keeps the latest decision fields.

### Admin review workflow (decision C)
- `GET /api/admin/business-verification` returns the review queue: accounts with no verification record plus unverified/pending/needs_info, with name, status, decision time and reason. POST remains the admin status change.

### Quote preservation (decision D)
- `can_submit_quote_request` is unchanged (membership + confirmed email). Confirmed-email provisional owners can still submit; the new history/trigger changes do not affect quote permission (covered by tests).

### Order gate preparation (decision E)
- `can_create_order` remains the verified-only helper; the transactional insertion point in `accept_quote` and the no-charge replacement exception are documented but not wired, because the legacy grandfathering decision is still pending. No order-creation function was modified.

### Test runner (decision F)
- `scripts/prepare-test-build.mjs` reads `.env.test.local`, refuses any non-test/production project reference, and builds with the test env; `npm run test:e2e:prepared` builds and runs the E2E suites. This fixes the stale-build 401s.

### Tests
- Phase 2.1 suite extended to 20/20: Admin-only (manager denied), material company-name change -> pending with history from verified to pending, prior admin decision preserved, phone/address update keeps verified with a contact_update event.
- Prepared E2E: quote-accept 38/38, order/quote both-level 11/11. Phase 2 15/15, signup-hold 27/27, phase1-rls-authz 28/28.

### Git / safety
- No commit, push, deploy or production access; pre-commit guard intact; HEAD `293dd00`; diff-check exit 0. No backfill, no order-enforcement migration, no Phase 3. The 294-account inventory still includes test-created accounts; they were not deleted, per instruction.

## Round 66 — Phase 2.3 Admin verification workspace, legacy inventory refresh, homepage 3D configurator removal (implemented; no commit/push/deploy; production not accessed)

### A. Admin verification workspace (Workstream A)
- New `/admin/business-verifications/` page (Admin-only, server-side redirect; API re-checks admin). Filter by status (including no record/pending/needs_info/rejected/verified/all), Order history, identity-group status, provenance and search; detail panel shows account/registration, verification status/decision/reason, identity group, owner/contact, Order count/latest, business info, provenance/basis, internal notes, and up to 20 verification events (from/to/source/reason/time).
- Admin actions: Verify, Request additional information, Reject, Return for further review. All call the existing `admin/business-verification` API/RPC; reasons are required for non-verified outcomes; actor/timestamp/from-to are recorded in the append-only events table. Managers receive 403 on the API and are redirected on the page; anonymous is denied/redirects.
- 0086 adds `admin_business_verification_queue()` (read-only aggregate of accounts, verification, identity group, owner, orders, signals and events; provenance derived from owner email + creation date, with uncertain fallback). 0087/0088 replace table-level SELECT with column grants so customers cannot read `notes`/internal evidence; 0089 restricts the queue RPC to the server/service role (the API still enforces Admin). No new verification table/RPC/audit system beyond the queue aggregate required by the workspace.
- Legacy inventory regenerated: 300 accounts, all created 2026-12-25 through 2026-12-28. Classification: 0 Established, 251 Test-created, 49 Uncertain. The live test DB contains no pre-2026-12-25 established accounts; the prior 294-account inventory was itself test data in this database. The CSV (`docs/legacy-verification-review-2026-12-28.csv`) is regenerated by `scripts/regenerate-legacy-inventory.mjs` with per-row proposed status/reason and event history. No automatic verification, no backfill, no bulk changes, no deletions.
- Order enforcement, `accept_quote`, `create_replacement_order` and all Order paths were not modified. The legacy grandfathering decision and the no-charge replacement exception remain open.

### B. Homepage 3D configurator removal (Workstream B)
- `src/pages/index.astro`: removed the `PatchStudio3D` import and the `<PatchStudio3D client:visible />` section; the estimator and final CTA sections remain, with renumbered comments only. No CSS hiding, no replacement section.
- Built homepage verification: `dist/client/index.html` contains no configurator markup/strings (PatchStudio3D, layer separation, 3/4 Studio, edge profile, hide controls) and no `<canvas>`; the estimator is still present. `npm run build` passes. The shared component remains for `src/meridian-2/App.tsx` (not imported by the homepage); shared logo/assets/illustrations are untouched. No other homepage sections were changed.

### C. Tests and verification
- `tests/phase23-admin-verification.test.mjs` (new, included in `npm run test:e2e:prepared`): 25/25 — Admin queue access, Manager/anonymous denial, filters, Admin decision actor/timestamp/history, Manager/anonymous approval denial, customer self-verification denial, customer cross-account read denial, customer internal-notes denial, material company-name change → pending with preserved history, contact-only update keeps verified with a contact_update event, and Admin page access/redirects.
- Phase 2.1 suite 20/20; Phase 2 15/15; signup-hold 27/27; phase1-rls-authz 28/28; integrity 0082 11/11 (harness `mkUser` now uses the create response/paginates when the user already exists). Prepared E2E: quote-accept 38/38, order/quote both-level 11/11, phase23 25/25. `astro check` 0 errors/0 warnings (76 hints); build Complete.
- The integrity failure was a harness lookup issue (new auth user beyond page 1), not an assertion weakening; the create response is now used.

### D. Repository / safety
- HEAD remains `293dd00`; no commits, pushes, deployments or production access. Pre-commit safeguard intact. Diff-check exit 0 (CRLF normalization warnings only). New files: 0086–0089, the admin page/API, phase23 test, inventory/CSV scripts, updated docs/PROJECT_STATE. No order-creation changes, no backfill/enforcement, no Phase 3.
