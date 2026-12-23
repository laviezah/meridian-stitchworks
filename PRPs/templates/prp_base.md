# PRP: [Feature Name]

> **Version:** 1.0
> **Created:** [Date]
> **Status:** Draft | Ready | In Progress | Completed

**Project:** Meridian Stitchworks — Astro + TypeScript (SSR/pages), Supabase (Postgres + Auth + RLS + SECURITY DEFINER RPCs), **npm** (`package-lock.json`; CI runs `npm ci` + `npm run …`). Tests: `node --test` on `tests/*.test.mjs` (unit + DB integration against the isolated Supabase **test** project). Migrations: forward-only in `supabase/migrations/`, applied via the Supabase pooler. See `AGENTS.md` for project rules (SEO/perf/a11y/conversion are core requirements; no fabricated metrics/rankings/customers/testimonials; forward-only migrations; single source of truth — no duplicate docs; secrets via env only, never client; validate inputs; accessible semantic HTML; Core Web Vitals; preserve working functionality; prefer small reviewable changes; **no commit/push/deploy/DNS changes without explicit authorization**).

---

## Goal
[What needs to be built — be specific about the end state]

## Why
- [Business value and user impact]
- [Integration with existing features]
- [Problems this solves and for whom]

## What
[User-visible behavior and technical requirements]

### Success Criteria
- [ ] [Specific measurable outcome 1]
- [ ] [Specific measurable outcome 2]
- [ ] [Specific measurable outcome 3]

---

## All Needed Context

### Documentation & References
```yaml
# MUST READ - Include these in your context window
- file: AGENTS.md
  why: Project rules — SEO/perf/a11y/conversion are core; no fabricated metrics; forward-only migrations; single source of truth (no duplicate docs); secrets via env only (never client); validate inputs; accessible semantic HTML; Core Web Vitals; no commit/push/deploy/DNS without explicit authorization.
- file: package.json
  why: The real scripts/validation commands (`npm run check`, `npm run build`, `npm run test:<area>`) and how CI runs them (`.github/workflows/ci.yml`: `npm ci` + `npm run test` + DB/E2E jobs).
- file: supabase/migrations/ (latest)
  why: Existing SECURITY DEFINER RPCs, RLS policies and the ledger — match conventions; migrations are forward-only (never edit applied ones).
- file: tests/ (existing suites)
  why: Test conventions — `node:test`, asserts, cleanup, service vs anon/authenticated clients, DB integration vs the isolated test project, pooler for DB access.
```

### Current Codebase Structure
```text
src/
  pages/          # Astro routes (pages/, api/, manager/, quote/, …)
  lib/            # TS helpers (e.g. customer-signup.ts)
  components/  layouts/  styles/  content/   # per project layout
supabase/
  migrations/     # 0001..00NN forward-only SQL
tests/            # *.test.mjs (node:test); DB integration vs isolated test project
.github/workflows/ci.yml   # npm ci + npm run test + DB/E2E jobs
```

### Desired Structure (files to add/modify)
```text
[path/to/new_file]        # [Responsibility]
[path/to/existing_file]   # MODIFY: [what changes]
```
(Migrations: `supabase/migrations/00NN_<description>.sql` — forward-only, never edit applied migrations.)

### Known Gotchas & Library Quirks
```text
CRITICAL: Supabase pgcrypto lives in the `extensions` schema (not `public`); a definer's locked `search_path` must qualify it (e.g. extensions.digest) or calls fail with "function does not exist".
GOTCHA: customer_account_memberships.role allows only owner/admin/user — other values violate the check constraint.
GOTCHA: Direct Postgres 5432 is blocked; use the Supabase pooler (aws-0-eu-central-1.pooler.supabase.com:6543, TLS) for DB queries/applies. `supabase db query` runs ONE statement per call (no multi-command); use an explicit transaction for multi-statement applies.
GOTCHA: The migrations ledger (supabase_migrations.schema_migrations) can lag functionally-applied migrations — verify objects, not just the ledger, before re-applying.
LIMIT: DB integration tests must target the isolated TEST Supabase project (never production); CI refuses to run them against production (fail-fast guard).
NOTE: Project/CI uses npm (package-lock.json, npm ci) — the project is established on npm. Operator prefers pnpm, but stay on npm: do not introduce pnpm-lock.yaml or competing lockfiles. (If/when migrated to pnpm, replace npm ci/npm run with pnpm install/pnpm run.)
```

---

### Two-Level Security Verification (required — API tests alone are not sufficient)

Every change touching authorization, input validation, or order/quote/customer data must be verified at BOTH levels, with recorded evidence for each:

**Level 1 — Server/API:** authentication (who is calling), input validation (shape/types/required/format/cross-field), and customer/role authorization (ownership + role per route). A denial must return the contract error with NO side effects. Manual validation is acceptable (Zod is not a dependency); centralized schemas are optional, not a security substitute.

**Level 2 — Database:** every SECURITY DEFINER RPC must independently authorize (never trust a caller's ownership claim), use safe privileges (no exposed tables/views, locked `search_path` qualifying `extensions.*`), and be backed by RLS/RLS-denial coverage on the underlying tables. A DB-level denial (RPC raises / RLS blocks) must hold even if the API layer is bypassed or misconfigured.

**Per-surface matrix (fill for each touched surface):**

| Surface | API denial (403/404, no leak) | DB/RPC denial (raise/RLS block, no side effects) | rls-denial-suite covers table? |
|---|---|---|---|
| [route or RPC] | [test id] | [test id] | [yes/no] |

Passing API tests alone is NOT sufficient — a green API suite with a DB-level hole is a failure. Record both columns' evidence (file + test id) in the PRP.

---

## Implementation Blueprint

### Data Models
(Only if the feature adds/changes tables. Otherwise: "none". For migrations, list new/changed tables, columns, indexes, RLS policies and grants.)

### Tasks (in execution order)
```yaml
Task 1: [Description]
  - MODIFY: [path/to/existing_file]
  - FIND pattern: "[existing symbol or text]"
  - INJECT after: "[anchor]"
  - PRESERVE: existing public signatures

Task 2: [Description]
  - CREATE: [path/to/new_file]
  - MIRROR pattern from: [path/to/similar_file]
  - MODIFY: names and core logic
  - KEEP: error handling pattern identical

Task N: [Description]
  ...
```

### Pseudocode (with CRITICAL details)
```text
# Task 1: [Description]
function new_feature(param):
    # PATTERN: Validate input first (see src/pages/api/** and existing validators)
    validated = validate(param)

    # GOTCHA: [Resource] must be acquired through [existing helper]
    # CRITICAL: [External constraint, e.g. DB target must be the test project]
    result = call_dependency(validated)

    # PATTERN: Return the project's standard response shape
    return format_response(result)
```

### Integration Points
```yaml
DATA:
  - [Migration, schema or storage change, or "none"]

CONFIG:
  - add to: [path/to/config]
  - pattern: "[How settings are declared in this project]"

ENTRY POINTS:
  - add to: [path/to/routes, CLI, or module index]
  - pattern: "[How features are registered in this project]"
```

---

## Validation Loop

### Level 1: Syntax & Style
```bash
npm run check      # Astro/TypeScript diagnostics (typecheck; no separate linter configured)
npm run build      # production build
```
Run FIRST — fix errors before proceeding. (No eslint/biome is configured; use `npm run check` for type/syntax.)

### Level 2: Unit Tests
Test cases to create in `tests/`, following an existing suite (e.g. `tests/signup-rpc-security.test.mjs` or `tests/quote-accept.test.mjs`):
- Happy path: [input] -> [expected result]
- Invalid input: [input] -> [expected error / empty]
- Authorization denial: [non-admin / non-owner / anon] -> [denied, no side effects]
- Dependency failure: [timeout / error] -> [expected handling]
- Idempotency / regression: repeat call -> [same result / no duplicate]

```bash
# Run the new test(s) and iterate until passing (node:test, .mjs):
node tests/<new-file>.test.mjs
# or its package script, e.g.: npm run test:<area>
```

### Level 3: Integration Test
```bash
# Build/start (for HTTP features):
npm run dev        # or build + serve

# Exercise the feature end to end:
#   - HTTP feature: call the route and assert status/body
#   - DB feature: apply the forward-only migration via the pooler, then run the DB integration test
# Expected: [observable result]
```

---

## Final Checklist

- [ ] All tests pass: `npm run test` (build+verify) and the relevant `npm run test:<area>` / DB suites
- [ ] No type errors: `npm run check`
- [ ] Build succeeds: `npm run build`
- [ ] Manual test successful (via the app/route or the integration test)
- [ ] Error cases handled gracefully; authorization denials verified (not just happy path)
- [ ] Logs informative but not verbose; no secrets in client code
- [ ] Documentation updated (existing specs/activity-log — no duplicate docs)

---

## Anti-Patterns to Avoid

- ❌ Don't create new patterns when existing ones work (mirror existing RPC/API/test conventions)
- ❌ Don't skip validation because "it should work"
- ❌ Don't ignore failing tests — fix them
- ❌ Don't hardcode values that should be config/env
- ❌ Don't catch all exceptions — be specific; handle errors explicitly
- ❌ Don't edit applied migrations — add a forward-only migration
- ❌ Don't re-apply functionally-applied but unlogged migrations blindly — verify objects first
- ❌ Don't run DB tests against production (CI guard refuses)
- ❌ Don't commit/push/deploy/change DNS without explicit authorization (per operator preference)

---

## Notes

[Additional context, decisions made, or future considerations]