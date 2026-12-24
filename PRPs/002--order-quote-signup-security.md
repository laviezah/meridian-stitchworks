# PRP 002: Order/Quote security — both-level re-verification & lock (item 2) + signup residual

> **Version:** 1.0
> **Created:** 2026-12-24
> **Status:** Complete — 2026-12-24 (both-level denial coverage extended and verified; test-only, no code/migration fix needed — source audit showed the routes/policies already had correct authz, so the gaps were test coverage, not code holes).

## Result (2026-12-24)

- **Audit (task 2):** HTTP gaps = submit cross-tenant, quote-view non-owner, queue non-manager + cross-tenant isolation, send non-assigned manager (all routes have correct logic → test gaps, not holes). DB gap = `notifications` RLS absent from the denial suite (RLS+policies exist in 0001/0013). RPC coverage complete (accept_quote, save_quote_draft, resolve_signup_hold, attach_artwork, create_replacement_order via rpc-auth-audit/order-replacement).
- **Extended (task 3):** new `tests/order-quote-both-level.test.mjs` (Level 1, 11/11) + `tests/rls-denial-suite.mjs` notifications block (4 new assertions; 32/32, was 28). `package.json` script `test:order-quote:both-level` added.
- **Fix (task 4):** none needed (no genuine hole found; routes/policies already correct).
- **Verify (task 5):** order-quote-both-level 11/11, rls-denial-suite 32/32, full regression green (api-e2e 72/72, quote-accept 38/38, quote-immutability 24/24, rpc-auth-audit 20/20, manager-queue 22/22, manager-review 14/14, signup-hold 27/27, signup-rpc-security 12/12, welcome-trial 19/19, identity-group-members 15/15, order-replacement 12/12, no-rls-tables 28/28, signup-recovery 7/7, tier1 80/80); check 0 errors; build Complete.
- **Docs (task 6):** `docs/activity-log.md` Round 35, `docs/security.md` §20, this status. **Pre-existing/out-of-scope:** `signup-e2e.test.mjs` 10 failures (not caused by this task; signup untouched; signup RPC security green via signup-hold/signup-rpc-security/signup-recovery) — needs separate investigation. No commit/push/deploy (operator preference); test/dev only.

**Project:** Meridian Stitchworks — Astro + TypeScript (SSR/pages), Supabase (Postgres + Auth + RLS + SECURITY DEFINER RPCs), **npm** (`package-lock.json`; CI runs `npm ci` + `npm run …`). Tests: `node --test` on `tests/*.test.mjs` against the isolated Supabase **test** project. Migrations: forward-only in `supabase/migrations/`. See `AGENTS.md` (no commit/push/deploy/DNS without explicit authorization; test/dev only; no fabricated metrics/customers; single source of truth — no duplicate docs).

---

## Signup E2E follow-up (Round 37, 2026-12-24) — linked; does NOT change this PRP's Complete status

The pre-existing `signup-e2e` 10 failures were investigated (Round 37). Root causes: (1) **Infra** Supabase email-send rate limit (429 `over_email_send_rate_limit`, long window, project-wide, no API reset/raise with current keys) rejecting signups before account creation — not a Meridian defect; (2) a **latent E2E-vs-0035 mismatch** (section 6 expected pre-0035 separate-account/two-groups/duplicate_candidate, but approved 0035 HOLDS duplicates -> 202/no account/`identity.duplicate_hold`, no auto-merge, Admin-resolution covered by green `signup-hold`); (3) an **error-mapping honesty bug** (`customer-signup.ts` mapped any auth error incl. 429 to 400 "Try a different email", so weak-password/duplicate-email E2E cases passed for the wrong reason). Fixed: `customer-signup.ts` 429 for rate limits (real rejections still 400; no security/business-rule change); `signup-recovery.test.mjs` +3 rate-limit regression tests (10/10); `signup-e2e` section 6 aligned with 0035 approved hold. Verified: signup-recovery 10/10, signup-hold 27/27, signup-rpc-security 12/12, check 0 errors, build Complete. signup-e2e 16/14 — all 14 remaining are the infra rate limit (429); it must be reset/raised in the Supabase dashboard (or Management-API access granted) for the E2E to reach the 201/202 paths and the actual weak-password/duplicate-email 400 rejections. No commit/push/deploy; test/dev only.

---

## Goal
Re-verify and LOCK the Order/Quote surface (roadmap item 2) at **both** the Server/API and Database levels, and confirm the remaining signup residual — closing the signup and Order/Quote security gaps — without unnecessary architectural changes.

## Why
Order/Quote is the highest-value customer and manager surface. A customer must never be able to use an RPC or API route to access or modify another customer's orders or quotes. Passing API tests alone is not sufficient: a green API suite with a database-level hole is a failure. (Per the architecture review: verify security at BOTH levels — Server/API: authentication, input validation, customer/role authorization; Database: RPC authorization, safe privileges, RLS enforcement.)

## What

### Surfaces in scope (grounded)
**API routes** (`src/pages/api`): `quotes/request.ts`, `quote/[id].ts`, `quote/[id]/respond.ts`, `files/upload.ts`, `auth/me.ts`, `notifications.ts`, `manager/queue.ts`, `manager/quote-requests/[id]/quote.ts`, `manager/quote-requests/[id]/quote/send.ts`, `manager/quote-requests/[id]/review.ts`.
**Database (RPCs/migrations):** order-replacement lineage migrations `0030-0033`; signup-hold `0035`; `0036` (`resolve_signup_hold` `is_admin()` fix); `..._harden_customer_identity_group_members`. Relevant RPCs: `accept_quote`, `save_quote_draft`, `resolve_signup_hold`, `attach_artwork`, order-replacement, identity-group/membership hardenings.
**Existing tests:** `quote-accept`, `quote-immutability`, `order-replacement`, `api-e2e`, `rls-denial-suite`, `tier1-4`, `rpc-auth-audit`, `signup-rpc-security`, `signup-hold`, `signup-recovery`, `welcome-trial`, `security-no-rls-tables`, `security-identity-group-members`.

### Two-level verification requirement (the gate)
For every order/quote surface (route + RPC), produce evidence for BOTH:
- **Level 1 — Server/API:** authn, input validation, ownership/role authz; cross-tenant denial returns the contract error with NO side effects.
- **Level 2 — Database:** the RPC independently authorizes; cross-tenant denial raises / RLS-blocks with NO side effects; underlying tables covered by `rls-denial-suite`.

A surface is "locked" only when BOTH levels pass. API-only green is NOT sufficient.

### Success Criteria
- [ ] Every order/quote API route has a cross-tenant denial test (Level 1) with no side effects.
- [ ] Every order/quote RPC has a cross-tenant denial test OR is covered by `rls-denial-suite` (Level 2), with no side effects.
- [ ] `rls-denial-suite` covers all order/quote tables (no untested table).
- [ ] Full suite green (all `tests/*.test.mjs`), `npm run check` 0 errors, `npm run build` Complete.
- [ ] Any gap found is fixed via code change and/or a forward-only migration (never edit applied migrations); re-run green.
- [ ] Package manager stays **npm** (no `pnpm-lock.yaml`, no competing lockfiles).

## Round 41 — status update

Journey E/F/G are implemented and verified (`tests/production-journey.test.mjs` 77/0; regressions green). The order/quote re-verify/lock work from PRP 001 is unchanged and remains the prior audit item; no new schema or auth change was introduced by Round 41 beyond 0053–0059 and the `job_submission` file-signing resolver. No commit/push/deploy; test/dev only.

---

## All Needed Context
Copy `PRPs/templates/prp_base.md` (Context / Blueprint / Validation / Checklist / Anti-Patterns). Key extras:
- `AGENTS.md` — project rules; no commit/push/deploy/DNS without authorization; test/dev only; forward-only migrations; single source of truth.
- `supabase/migrations/` — match conventions; verify objects (not just ledger) before re-applying; pgcrypto in `extensions` schema; locked `search_path`.
- `tests/rls-denial-suite.mjs` — the DB-level denial harness; extend per table.
- `tests/rpc-auth-audit.test.mjs` — RPC authz matrix (`accept_quote`, `save_quote_draft`, `resolve_signup_hold`, `attach_artwork`), 20/20 green; extend for any new order/quote RPC.

## Implementation Blueprint
### Tasks (execution order)
1. REFRESH: `PRPs/templates/prp_base.md` — add the "Two-Level Security Verification" section (done with this PRP prep).
2. AUDIT: map each order/quote route + RPC to its current API-denial and DB/RLS-denial evidence (fill the template matrix). Identify surfaces with only one level or none.
3. EXTEND: add order/quote cross-tenant denial tests at the missing level(s) — API route denials (403/404, no side effects) and RPC/RLS denials (raise/block, no side effects); extend `rls-denial-suite` for any uncovered order/quote table.
4. FIX (only if a gap is found): code fix and/or forward-only migration; never edit applied migrations; re-run.
5. VERIFY: run the full suite (paused, clean sequential) + `npm run check` + `npm run build`; record both-level evidence per surface.
6. DOCS: update `docs/activity-log.md` (Round), `docs/security.md`, and this PRP status; no duplicate docs.

### Pseudocode (per surface)
```
# Level 1: API denial
res = await callRoute(route, { as: otherCustomer })
expect(res.status in [403, 404])
expectNoSideEffects(res)   # no row created/modified

# Level 2: RPC/RLS denial
const { error } = await userClient.rpc(rpcName, { p_actor: otherCustomer.id, ... })
expect(error)              # denied
expectNoSideEffects()      # no row changed
```

## Validation Loop
- Level 1: `node tests/<new>.test.mjs` (API denials) — expect 403/404, no side effects.
- Level 2: `node tests/rls-denial-suite.mjs` + `node tests/rpc-auth-audit.test.mjs` — expect denials, no side effects.
- Full: `npm run test` (build+verify) + relevant `npm run test:<area>`; `npm run check` 0 errors; `npm run build` Complete.
- Manual QA (terminal transcript): the denial tests' pass/fail output + the matrix fill; clean sequential run with pauses (avoid DB-contention flakes).

## Final Checklist
- [ ] Both levels green for every order/quote surface (matrix filled with evidence).
- [ ] `npm run check` 0 errors; `npm run build` Complete; full suite green.
- [ ] Denials verified (not just happy path); no side effects on denial.
- [ ] Forward-only migrations only; no applied migrations edited; test/dev only (never prod).
- [ ] Docs updated (no duplicates); no secrets in client; no commit/push/deploy/DNS without authorization.

## Anti-Patterns to Avoid
- ❌ Relying on API tests alone (DB-level hole).
- ❌ Trusting a caller-supplied ownership/actor claim in an RPC.
- ❌ Editing applied migrations; re-applying unlogged migrations blindly (verify objects first).
- ❌ Running DB tests against production (CI guard refuses).
- ❌ Switching to pnpm / adding competing lockfiles (project is npm).
- ❌ Committing/pushing/deploying without explicit authorization.

## Notes
Signup is largely closed via `0035`/`0036` (hold-resolution `is_admin()` fix; the authenticated-ADMIN path is proven in the 20/20 `rpc-auth-audit`). Order/Quote re-verify/lock is the remaining item per PRP 001's "Remaining." Zod is not a dependency; manual validation is acceptable (security comes from authz, not a parser). Package manager is npm (established); stay on npm.