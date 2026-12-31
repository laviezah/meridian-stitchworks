# Privileged client inventory (G0.7 / H8)

## Scope

This is an inventory of API route modules that call createAdminClient() in the current Ubuntu tree. A service-role client bypasses ordinary RLS, so each route must perform its own authentication, authorization and record-scope checks before using it. The presence of a route in this list is not, by itself, proof that its use is safe.

## Current inventory

Twelve route modules use the privileged client:

- src/pages/api/admin/business-verification.ts
- src/pages/api/admin/clients/[id]/assignment.ts
- src/pages/api/auth/signup.ts
- src/pages/api/files/[id]/sign.ts
- src/pages/api/files/upload.ts
- src/pages/api/manager/production.ts
- src/pages/api/manager/queue.ts
- src/pages/api/manager/quote-requests/[id]/quote.ts
- src/pages/api/manager/quote-requests/[id]/quote/send.ts
- src/pages/api/manager/quote-requests/[id]/review.ts
- src/pages/api/quote/[id]/respond.ts
- src/pages/api/quotes/request.ts

The original Windows note counted only signup and Manager queue. That count was incomplete for the current tree: the other routes also use privileged access for admin-scoped operations, production/quote reads, Storage signing/upload, or audit writes.

## Review standard

For every route above, verify all of the following before describing it as safe:

1. Authentication and trusted role/capability checks happen before privileged access.
2. Manager/customer/job scope is checked using the caller's authorized records, not caller-supplied IDs alone.
3. Business state changes are delegated to the canonical transactional RPC where one exists; do not split a business write and its required audit into separate unprotected operations.
4. Storage object creation and stored-file metadata remain correlated; failure handling must not leave orphaned objects or rows.
5. The matching API/RPC/RLS/Storage denial and success cases are covered by tests.

## Evidence and known limitation

Existing coverage includes signup endpoint atomicity tests, Manager queue tests, production-journey tests, quote/order tests, file-access tests and the Admin verification/assignment suites. This document is an inventory and review checklist, not a completed per-route atomicity certification. Do not repeat the prior claim that only two privileged routes exist or that no non-transactional privileged writes exist until every listed route has been audited against its current implementation and tests.

Re-run the inventory when a new createAdminClient() call or privileged storage/database client is introduced.
