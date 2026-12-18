# Activity Log — Meridian Stitchworks

Running record of work completed each round. Update this file at the end of every
round so the current state is always visible. Append a new entry; do not delete
history. Entry order is newest at the top.

Authority: implementation plan and platform spec remain the source of truth for
*what* to build; this file is the operational record of *what was done and verified*.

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
