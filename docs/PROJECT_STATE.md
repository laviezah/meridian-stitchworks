# Project State — Meridian Stitchworks

Snapshot: 2026-12-29 (Round 74). No push/deploy/production access; test/dev only.

## Current focus
- Repeat Ordering: customer-facing, browser-verified (desktop+mobile), idempotency
  vs intentional new repeat fixed (30/30 E2E), portal-auth 9/9.
- Replacement Ordering (Round 74): customer request → staff review → restricted
  zero-charge creation via the existing `create_replacement_order` RPC.
  - `0100` (requests table + RLS + request/decide RPCs), `0101` (decide actor from
    auth.uid(), no spoof/self-approval).
  - Interfaces: `/portal/replacements` + `/api/replacements/request`;
    `/manager/replacements` + `/api/manager/replacements`.
  - E2E: replacement-order 19/19 (RPC), replacement-api 13/13 (HTTP interfaces).

## Verified baselines
- repeat-order-e2e 30/30; api-e2e 72/72; production-journey 120/120;
  signup-endpoint-di 3/3; portal-auth-e2e 9/9; replacement-order-e2e 19/19;
  replacement-api-e2e 13/13; `npm run check` 0 errors; test build Complete.

## Blockers (not claimed)
- Fresh 0090–0097 (and new 0100–0101) migration rehearsal through a genuinely
  fresh isolated database: no Docker/local Supabase and no disposable project
  authorization. Recorded as a release-readiness blocker.

## Next
- Round 75 / owner review; arrange the isolated-DB migration rehearsal when
  infrastructure or authorization is available.