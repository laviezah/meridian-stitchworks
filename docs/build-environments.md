# Build environments and deployment safety

Local build and test workflow for Meridian Stitchworks. The rules below are
enforced by scripts, not by convention.

## Projects

| Purpose | Supabase project reference | How to build |
| --- | --- | --- |
| Test (isolated) | `jzmfoirxibdlziiqsibt` | `npm run build:test` |
| Production | `vluuyfwxyeswwrvdwoiw` | `ALLOW_PRODUCTION_BUILD=1 npm run build:production` |

`.env.local` points at the production project. `.env.test.local` points at the
test project. Both are local and untracked.

## Commands

```bash
npm run build            # REFUSES when the resolved project is production
npm run build:test       # test build; required for any test or E2E run
npm run build:production # explicit production build; requires ALLOW_PRODUCTION_BUILD=1
npm run test             # astro check + test build + dist/SEO verification
npm run test:e2e:prepared
npm run test:e2e:api
npm run test:e2e:signup
```

`npm run build` fails before compilation when the resolved Supabase reference is
the production project, when the reference keys disagree (for example a test
`SUPABASE_URL` with a production `DATABASE_URL`), or when no reference can be
resolved. It prints the project reference and the env keys involved, never key
values. Use `npm run build:test` for normal work.

A production build requires the explicit opt-in `ALLOW_PRODUCTION_BUILD=1` and
must resolve to the production project across every connection key. It writes a
production marker to `dist/.build-env.json`. Building is not deploying:
deployment requires separate, explicit authorization.

## Why the build output is wiped

The compiled server reads its Supabase URL from the environment at request time,
so `dist` cannot be fingerprinted by project reference. Every test/production
build therefore removes `dist` first and writes `dist/.build-env.json`
(`mode`, `projectRef`, `builtAt`). A build from another environment cannot be
mistaken for a test build.

**A test-project build must never be deployed to production.** The marker exists
so the environment is auditable, not to make a test build deployable.

## Pre-commit guard

`.git/hooks/pre-commit` (local, untracked) enforces:

1. Migrations are forward-only: modifying or deleting an existing
   `supabase/migrations/*` file is blocked; only new files may be added.
2. `docs/legacy-verification-review-*.csv` (account PII review export) is blocked.
3. `.env`, `.env.local`, `.env.test.local`, `.env.production` and `*.env` are blocked.

`git commit --no-verify` remains the deliberate bypass after reviewing the staged
diff. The disabled Phase 1 guard is kept as
`.git/hooks/pre-commit.disabled-phase1-closure` for rollback.

## Verification performed (2026-12-29)

- `npm run build` with `.env.local` (production): refused, exit 1, no compile.
- Mixed environment (test `SUPABASE_URL`, production `DATABASE_URL`): refused.
- `npm run build:production` without `ALLOW_PRODUCTION_BUILD=1`: refused.
- `ALLOW_PRODUCTION_BUILD=1 npm run build:production`: built, marker `production/vluuyfwxyeswwrvdwoiw`.
- Production opt-in with consistent test references: refused.
- `npm run build:test`: built, marker `test/jzmfoirxibdlziiqsibt`.
- Hook tests in a throwaway repository: 8/8 (3 allowed, 5 blocked: modified
  migration, deleted migration, PII CSV, `.env.local`, `.env.test.local`).

## Untracked files and their status

- `supabase/migrations/0090_phase3_shared_order_schema.sql` — **required**, not a
  draft. It is the only DDL for `orders.origin`, nullable `quote_id`/
  `quote_version_id` for quote-origin CHECK, `orders.parent_order_id`, and the
  nullable `order_items.quote_version_item_id`. Migration 0095 contains no DDL
  and depends on these columns; a fresh database applying only tracked
  migrations would fail at 0095. Commit it together with 0095.
- `docs/legacy-verification-review-2026-12-28.csv` — **parked**. A private
  300-account review export containing owner email/phone/address/notes, generated
  by `scripts/regenerate-legacy-inventory.mjs` and not read by the application.
  Keep it untracked and out of commits (the hook blocks it).

Neither file was staged, deleted or modified for this work.