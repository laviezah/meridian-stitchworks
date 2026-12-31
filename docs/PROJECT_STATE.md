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

## Round 75 — Owner/admin seeding on the test project (implemented; no commit/push/deploy; production untouched)

- Created both owner accounts on the verified `meridian-test` project (`jzmfoirxibdlziiqsibt`) via the existing architecture only:
  - Auth users (`email_confirm: true`, **no password**), `staff_profiles` rows, `admin` role from `system_roles` + `user_role_assignments`, customer account via the service-role-only `create_customer_account_at_signup(user_id, company, email, full_name)`, owner membership, provisional identity group, business verification `verified`.
  - Moiz Jamil: auth `d4da3bc1-d8fd-4053-a57c-ebdc6549ca44`, account `6bb2a7cd-f398-456f-af11-ed46cae3b92f` (C-10F7).
  - Sergio Crafito: auth `5ebbfb2e-a018-4066-8b89-2026f40b2337`, account `60e6a90a-fb30-4bf9-a375-5a5eb68fc596` (C-2A92).
- Idempotent script: `scripts/seed-owners.mjs` (+ `owners.seed.json`, gitignored). Hardened after review:
  - **Refuses to run against production** (`vluuyfwxyeswwrvdwoiw`) unless `ALLOW_PRODUCTION_SEED=I-have-a-reason` is set; verified the refusal path exits non-zero with no writes.
  - **Does not write business verification by default.** Without `--verify` it creates users/roles/accounts and leaves verification untouched. With `--verify` it sets a missing/pending row to `verified` but **refuses** to touch `rejected`/`needs_info` (human review required). Direct writes bypass the audited RPC, so this is opt-in and loudly logged.
  - No password is ever set/requested; existing users/roles/accounts are never modified (re-run reports `existing`/`already`).
  - Verified paths: fresh create leaves verification pending; idempotent re-run creates nothing; `--verify` sets once and is a no-op after; `rejected` refuses with exit 1.
- Cleanup during verification: removed 2 leftover duplicate Moiz accounts (C-2FC6, C-56C9) that had zero memberships and dangling verification/identity-group rows, plus 2 temporary verify-test accounts and their auth users. Final state: 0 zero-membership accounts created in the seeding window; owner accounts not orphaned; no test users/accounts left.
- No passwords set/stored: bootstrap password used only to authenticate the provisioning RPC was reset to random unknown values, then both owners' passwords were reset to random and recovery links generated and written to gitignored `.owner-recovery-links.txt` (2 links, one per owner; no bootstrap password in it) for out-of-band delivery. Bootstrap password rejected on both accounts. Confirmed absent from script, working tree, Git history, tracked files, and shell history.
- Verified: 1 Auth user + 1 staff profile (active) + 1 owner membership + 1 customer account each; both in the `admin` role (300 admin assignments total, only these 2 have customer accounts — admins do not require customer accounts); `is_admin()` true; business verification `verified`; email confirmed; no duplicate accounts; no orphan owner records.
- **Caveat — self-verification:** each owner's own `admin_set_business_verification` call set their own account to `verified` (`decided_by` = that owner's profile id). This satisfies the status but is self-service by an admin on their own account. If a separation-of-duties review is required, a second party should re-verify; not changed pending review.
- **Caveat — pre-existing fixture orphans:** the test DB contains 116 customer accounts with zero memberships that predate this work (names like "Test Account", created in earlier rounds). They are not from this seeding and were left untouched.
- Email-change check: Sergio's email changed to a temporary address and back with **no duplicate account** (same UUID, single membership) — requirement 4 satisfied. Final stored email restored to `sergiocrafito@gmail.com`.
- Production (`vluuyfwxyeswwrvdwoiw`) was **not** accessed or modified, per authorization.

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