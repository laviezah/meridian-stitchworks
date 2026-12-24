# PRP: 001 — RPC Authorization + API Validation Audit

> **Version:** 1.0
> **Created:** 2026-12-24
> **Status:** Complete — implemented and verified 2026-12-24 (see Audit Matrix & Resolution below)
> **Type:** Audit + targeted fixes (roadmap item 3: database permissions, RLS, RPC authorization and API validation)

---

## Goal
Systematically audit **every Supabase RPC (SECURITY DEFINER)** and **every API route** (`src/pages/api/**`) for **(a) authorization** (who may call it; service_role vs authenticated vs anon; `is_admin()` / `auth.uid()` / ownership / membership checks) and **(b) input validation** (shape, types, limits, and authz on inputs). Fix gaps via forward-only migrations (definer hardening) and/or route guards/validation, and lock each with automated denial/validation/idempotency tests. End state: a complete audit matrix, no unguarded privileged entry points, and a green regression suite.

## Why
- Closes roadmap item 3 (RPC authorization + API validation) after the signup/quote/identity hardening (0023, 0028–0035).
- Prevents unauthorized or privileged actions and malformed input from reaching Supabase, orders, quotes, accounts and identity groups.
- The 0035 duplicate-signup hold/resolution is the reference pattern: definer functions that validate actor + business rules before writing, with holds/state instead of silent grants.

## What
An audit matrix (RPC/route → caller role → required authorization → input validation → status OK/gap/fix), targeted fixes for any gaps, and automated tests proving denials + validation + idempotency.

### Success Criteria
- [x] Every SECURITY DEFINER RPC and every API route is enumerated with its caller role and required authorization.
- [x] Each has documented **and tested** authorization (anon/authenticated/non-admin denied where required; trusted service/definer path still works) and input validation (malformed/oversized/missing rejected).
- [x] Gaps fixed via forward-only migrations and/or route guards, with automated tests proving denials + validation (not just happy path).
- [x] All existing suites green (signup, quote, RLS, identity-group, no-rls) + new audit tests; `npm run check` (0 errors) and `npm run build` clean.

---

## All Needed Context

### Documentation & References
```yaml
- file: AGENTS.md
  why: Project rules (forward-only migrations; single source of truth; no commit/push/deploy/DNS without authorization; no fabricated metrics; secrets via env only; validate inputs; accessible/semantic; Core Web Vitals).
- file: .github/workflows/ci.yml
  why: CI runs `npm ci` + `npm run test` (build+verify) and DB/E2E jobs (test:manager, test:rls, test:e2e:api, test:e2e:signup, test:signup:unit) against the isolated test project only — never production (fail-fast guard). Use the same commands for validation.
- file: package.json
  why: Real scripts (`npm run check`, `npm run build`, `npm run test:<area>`); the audit tests should run via these or `node tests/<file>.test.mjs`.
- file: supabase/migrations/ (all)
  why: The full set of SECURITY DEFINER RPCs (`create_customer_account_at_signup`, `resolve_signup_hold`, `save_quote_draft`, `accept_quote`, `attach_artwork`, `managed_account_ids`, order/quote guards, etc.), RLS policies, grants, and the ledger (may lag functionally-applied 0028–0033).
- file: src/lib/customer-signup.ts + tests/signup-rpc-security.test.mjs + tests/signup-hold.test.mjs
  why: Reference definer + permission-denial + hold patterns and test conventions.
- file: src/pages/api/** (routes)
  why: API routes to audit for actor resolution (user vs admin client), validation, and authz on inputs.
```

### Current Codebase Structure
```text
src/pages/api/**        # API routes (validate input, resolve actor, call RPCs / service client)
src/lib/**              # TS helpers (customer-signup.ts, etc.)
supabase/migrations/    # SECURITY DEFINER RPCs + RLS + grants + ledger
tests/                  # *.test.mjs (node:test): signup-rpc-security, signup-hold, quote-accept,
                        # security-no-rls-tables, security-identity-group-members, rls, api-e2e, …
```

### Desired Structure (files to add/modify)
```text
PRPs/001--rpc-auth-validation-audit.md   # this PRP
tests/rpc-auth-audit.test.mjs            # (new) audit matrix + denial/validation/idempotency assertions
supabase/migrations/00NN_<fix>.sql        # (new, only if a gap needs a definer/grant/RLS fix)
src/pages/api/**                         # (modify, only if a route needs a guard/validation)
docs/activity-log.md, docs/security.md   # (append) findings + fixes + test results — no duplicate docs
```

### Known Gotchas & Library Quirks
```text
CRITICAL: pgcrypto is in the `extensions` schema (not `public`); definers with locked search_path must qualify it (extensions.digest) or calls fail.
GOTCHA: customer_account_memberships.role allows only owner/admin/user.
GOTCHA: Direct 5432 is blocked — use the Supabase pooler (aws-0-eu-central-1.pooler.supabase.com:6543, TLS); `supabase db query` is ONE statement per call (use an explicit transaction for multi-statement applies).
GOTCHA: The migrations ledger may lag functionally-applied migrations (0028–0033 were applied but unlogged) — verify objects, not just the ledger, before re-applying; never re-apply a functionally-applied migration blindly.
LIMIT: DB tests must target the isolated TEST project (CI refuses production, fail-fast). Resolve the pooler password from .env.local; never commit secrets.
NOTE: Project/CI uses npm; operator prefers pnpm — if migrated, swap npm→pnpm.
```

---

## Implementation Blueprint

### Data Models
None new for the audit itself. If a gap requires a schema change (e.g. a missing grant, a new column, or a tightened policy), use a forward-only `00NN_` migration and list the exact change here.

### Tasks (in execution order)
```yaml
Task 1: Enumerate the attack surface
  - FIND: all `.rpc(` calls in src/ (e.g. customer-signup.ts, manager/clients.astro, quotes/request.ts, manager/quote-requests/[id]/quote.ts, quote/[id]/respond.ts) and all SECURITY DEFINER functions in supabase/migrations/.
  - BUILD: an audit matrix (RPC/route, definer owner, search_path, granted roles, caller role, required authz, validation, status).

Task 2: Audit RPC authorization
  - For each RPC: confirm owner (postgres/service), locked search_path, and the actor check (auth.uid()/is_admin()/ownership/membership) before any write; confirm grants (revoke anon/authenticated, grant service_role/authenticated as needed).
  - FIND pattern: "security definer" / "set search_path" / "is_admin(" / "auth.uid()" in supabase/migrations.
  - FLAG gaps where a definer writes without an actor/ownership check or is over-granted.

Task 3: Audit API route validation + authz
  - For each route: confirm actor resolution (user client vs admin/service client), input validation (shape/type/limit), and authz on inputs (ownership/membership) before writes.
  - FIND pattern: "await request.json()" / "admin.rpc" / "getAdmin" / "userClient" in src/pages/api.
  - FLAG gaps where a route trusts input or writes without an ownership/membership check.

Task 4: Fix gaps (forward-only, minimal)
  - Migration: tighten definer (owner, search_path, actor check, grants) or add a guard/validation in the route.
  - PRESERVE existing public signatures and error-handling patterns; mirror neighboring code.
  - Never edit applied migrations.

Task 5: Tests
  - CREATE tests/rpc-auth-audit.test.mjs (or extend an existing suite): denial cases (anon/authenticated/non-admin/non-owner), validation cases (malformed/oversized/missing), idempotency/regression, and happy-path trusted-service cases.
  - MIRROR conventions from tests/signup-rpc-security.test.mjs / tests/security-no-rls-tables.test.mjs (service vs anon/authenticated clients, cleanup, pooler for DB).

Task 6: Validate + document
  - Run L1/L2/L3 (below); fix and re-run until green; run the full CI-equivalent suite against the isolated test project.
  - Append findings + fixes + results to docs/activity-log.md and docs/security.md (single source of truth; no duplicate docs). No commit/push/deploy without explicit authorization.
```

### Pseudocode (with CRITICAL details)
```text
# Task 2/3 audit pattern (per RPC/route)
function audit_entry(entry):
    role = entry.caller_role            # anon | authenticated | service_role
    required = entry.required_authz     # none | admin | self | ownership | membership
    valid = entry.validates_input       # shape/type/limit check present
    if role not in allowed_for(required):      -> FLAG "authorization gap"
    if not valid:                              -> FLAG "validation gap"
    # CRITICAL: a definer that WRITES must validate the acting user and ownership/membership
    # before any insert/update; never trust client-supplied identifiers for authorization.

# Fixed definer pattern (reference: 0023/0035)
create or replace function <rpc>(args…) returns …
  language plpgsql security definer set search_path = public, pg_temp as $$
  declare …
  begin
    -- 1. validate inputs (shape/null/limits)
    -- 2. resolve + authorize actor (auth.uid()/is_admin()/ownership/membership) if not service_role
    -- 3. perform the write(s) atomically
    -- 4. audit (activity_events) where the operation is privileged/ambiguous
  end $$;
-- revoke from anon/authenticated; grant to the intended trusted role; owner postgres

# Fixed route guard pattern (reference: server routes)
const user = await getUserFromRequest(request);
if (!user && !isAdminRoute) return 401;
const body = validate(await request.json());   // shape/type/limit; reject with 400
// authorize ownership/membership before any write; use the admin/service client only after checks
```

### Integration Points
```yaml
DATA:
  - none for the audit; add a forward-only 00NN_ migration only if a fix requires schema/grant/policy change.

CONFIG:
  - none (tests use the isolated test project via .env.test / env.mjs; DB via the pooler).

ENTRY POINTS:
  - RPCs: supabase/migrations/* (SECURITY DEFINER functions) + callers via .rpc( in src/.
  - Routes: src/pages/api/** (server endpoints).
  - Tests: tests/rpc-auth-audit.test.mjs (new) + existing suites (regression).
```

---

## Validation Loop

### Level 1: Syntax & Style
```bash
npm run check      # Astro/TypeScript diagnostics (0 errors)
npm run build      # production build
```

### Level 2: Unit Tests
```bash
# New audit tests (node:test, .mjs) — denials, validation, idempotency, happy path:
node tests/rpc-auth-audit.test.mjs
# or its script: npm run test:rpc-auth-audit
# Regression (existing suites must stay green):
npm run test:signup:rpc:security && npm run test:signup:hold && npm run test:signup:unit \
  && npm run test:quote:accept && npm run test:security:no-rls-tables \
  && npm run test:security:identity-group-members && npm run test:rls
```

### Level 3: Integration Test
```bash
# Apply any forward-only migration(s) via the pooler (one statement per call / explicit tx),
# then run the DB integration test against the ISOLATED TEST project (never production):
#   - exercise each audited RPC/route with allowed + denied + malformed inputs
# Expected: denials return no side effects; malformed input rejected; trusted path works; no regressions.
# Full CI-equivalent (build + DB/E2E vs test project only):
npm ci && npm run test && npm run test:manager && npm run test:rls \
  && npm run test:e2e:api && npm run test:e2e:signup && npm run test:signup:unit
```

---

## Audit Matrix & Resolution (results)

**Result: complete.** All 22 API routes and every RPC (SECURITY DEFINER + service_role-only invoker) audited. No write-path authorization/validation gaps. One real defect found and fixed (0036): `resolve_signup_hold` called the no-arg `is_admin()` with a uuid argument (`is_admin(auth.uid())`), breaking the authenticated admin guard for all authenticated callers (errored instead of a clean 42501); fixed to the no-arg call. New test `tests/rpc-auth-audit.test.mjs` (20 assertions) locks accept_quote (forged-actor denial + service-only grant + idempotency), save_quote_draft (non-assigned-manager denial + assigned-manager allowed + malformed-line 22023 x4 + two-free_trial 22023), resolve_signup_hold (non-admin 42501 after 0036 **and** authenticated-admin allow post-fix), and attach_artwork (non-member denial **and** member trusted-path success). (The one-time-welcome entitlement is covered by welcome-trial.test.mjs; accept_quote HTTP/expiry/concurrency/order-immutability by quote-accept.test.mjs.)

**Item 4 (expand automated tests)**: added trusted-path positives — 5b proves the 0036 fix on the intended authenticated-admin path (signup-hold only used service_role), and 6b proves attach_artwork's member trusted path (the audit test had only proved its denial). Fixture fixes along the way: mkUser returns {email,id} (use .id); supabase-js query builders aren't Promises (no .catch — use try/catch).

**Verified (real output, isolated test/dev project, clean sequential run with pauses to avoid DB contention)**: rpc-auth-audit 20/20; signup-hold 27/27; quote-accept 38/38; signup-rpc-security 12/12; security-no-rls-tables 28/28; security-identity-group-members 15/15; welcome-trial 19/19; quote-immutability 24/24; `npm run check` 0 errors; `npm run build` Complete. 0036 applied to test/dev only (never production). (no-rls-tables and welcome-trial showed transient dips (25/1, 10/11) only in a tight back-to-back loop — DB-contention flakes, not regressions; each green on clean re-run and after the audit test.)

## Final Checklist

- [x] All tests pass: full suite + new audit tests (denials, validation, idempotency, regression)
- [x] No type errors: `npm run check` (0 errors)
- [x] Build succeeds: `npm run build`
- [x] Manual/integration test successful (allowed + denied + malformed per entry)
- [x] Authorization denials verified (not just happy path); no side effects on denial
- [x] Input validation verified (malformed/oversized/missing rejected)
- [x] Fixes are forward-only migrations / route guards; existing signatures preserved (0036: function-body fix, signature preserved)
- [x] Documentation updated (existing specs/activity-log — no duplicate docs)
- [x] No commit/push/deploy/DNS without explicit authorization

---

## Anti-Patterns to Avoid

- ❌ Don't create new patterns when existing ones work (mirror definer/route/test conventions)
- ❌ Don't skip validation or authorization checks because "it should work"
- ❌ Don't ignore failing tests — fix them
- ❌ Don't edit applied migrations — add forward-only
- ❌ Don't re-apply functionally-applied but unlogged migrations blindly — verify objects first
- ❌ Don't run DB tests against production (CI guard refuses)
- ❌ Don't trust client-supplied identifiers for authorization
- ❌ Don't catch all exceptions — be specific
- ❌ Don't commit/push/deploy/DNS without explicit authorization

---

## Notes

- The audit may surface multiple gaps; prioritize by impact (privileged/data-exposure first, then validation abuse, then hardening).
- The 0035 signup hold/resolution is the reference pattern for "validate actor + business rules, hold/state instead of silent grants, audit privileged actions."
- Record findings/fixes/results in the existing `docs/activity-log.md` and `docs/security.md` (single source of truth; no duplicate docs).
- Next after this audit: continue expanding automated tests (roadmap item 4) and re-verify item 2 (order/quote) surface.
- No production migration/deploy and no commit/push without explicit authorization (per operator preference).

## Round 41 — status update

Journey E (production → delivery for Digitizing/Vector/Patches), F (genuine customer revision with a unique RE and the original order/quote intact) and G (77 identity/access assertions) are implemented and verified; `tests/production-journey.test.mjs` 77/0, regressions green. Fixes: migrations 0053–0059 (submit correlation/checklist/parent, revision notification profile ids, deliver order `completed`, active staff) and `src/lib/storage.ts` `resolveParent` for `job_submission`. Known: browser UI E2E not driven; `workflow_events` privilege hardening residual. No commit/push/deploy; test/dev only.