# Activity Log — Meridian Stitchworks

Running record of work completed each round. Update this file at the end of every
round so the current state is always visible. Append a new entry; do not delete
history. Entry order is newest at the top.

Authority: implementation plan and platform spec remain the source of truth for
*what* to build; this file is the operational record of *what was done and verified*.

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
