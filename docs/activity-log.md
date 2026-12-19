# Activity Log — Meridian Stitchworks

Running record of work completed each round. Update this file at the end of every
round so the current state is always visible. Append a new entry; do not delete
history. Entry order is newest at the top.

Authority: implementation plan and platform spec remain the source of truth for
*what* to build; this file is the operational record of *what was done and verified*.

---

---

---

---

---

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
