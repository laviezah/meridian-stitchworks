# Meridian Stitchworks — Project State (local snapshot)

_Last updated: 2026-12-28. This is the current working snapshot; `docs/activity-log.md` is the detailed dated log. The `meridian_stitchworks` Cognee entry is the recall index. If this file and the activity log disagree on current state, update both; the log remains the history._

## Repository / git

- GitHub: `laviezah/meridian-stitchworks` (origin `https://github.com/laviezah/meridian-stitchworks`; distinct from Crystal Web Solution / `ethancrystal/crystalwebsolution.com`)
- Local: `C:\Users\moizjmj\Meridian Stitchworks`
- Branch: `main`; HEAD `c313ea9` "test: add partner-order invariants and quote/order re-verification docs"; ahead 4 of `origin/main`
- Working tree: 8 docs modified — `docs/README.md`, `activity-log.md`, `architecture.md`, `implementation-plan.md`, `notifications.md`, `platform-spec.md`, `production-workflow.md`, `security.md` (the business-workflow specification integration; 235 insertions, 8 deletions); untracked `docs/proof-sample-flow-scope.md`
- No commit, push or deploy by the agent without explicit authorization; test/dev Supabase only. The production project reference `vluuyfwxyeswwrvdwoiw` must never be used.

## Current phase

Business-workflow specification integration (uncommitted doc edits) plus proof/sample scoping. Round 56 scope exists in `docs/proof-sample-flow-scope.md`; no schema, RPC or UI changes for the proof/sample flow yet.

## Last verified (before the doc-only edits)

- `production-journey` 120/120
- partner-order invariants 8/8
- `quote-accept` 38/38
- `security-identity-group-members` 15/15
- `no-rls-tables` 28/28
- `rls-denial-suite` 32/32
- `support-authz` 41/41
- `support-mutation-authz` 69/69
- `rpc-auth-audit` 20/20
- `npm run check` 0 errors / 0 warnings (71 hints)
- build Complete

The 8 doc edits and the scope document are documentation-only and came after this baseline.

## Key constraints and open points

- Migrations are forward-only; no production writes/migrations/deploys; test/dev only.
- Q12: online sample approval via a high-resolution photograph of the actual physical sample, uploaded to the authenticated portal; not routed through the partner.
- Q11: receive-and-check with mandatory Meridian QC before dispatch.
- Proof/sample flow is scoped only; no implementation yet.
- Five Owner decisions are open: sample charges; who sets `sample_required`; Designer proof permissions; Support proof permissions; job-approval gating.
- Spec-integration findings: no Sales Rep role exists despite the required attribution path; quote creation must be two-step (Digitizing/Patches/Vector forms); the free trial is currently redeemed at quote creation, conflicting with the spec's first-Digitizing-order rule; proofs have no write path; the only proof gate is `partner_order_sent_guard`.

## Next

1. Finish the spec-integration cross-check and `docs/activity-log.md` update.
2. Resolve the five decisions above.
3. Phase 1 schema/RPCs/tests (0081+) once the decisions are made.

## Where things live

- This file: current local snapshot.
- `docs/activity-log.md`: dated rounds and detailed history.
- `docs/proof-sample-flow-scope.md`: proof/sample implementation scope.
- Cognee `meridian_stitchworks`: 2026-12-28 project-state entry and memory operating routine (recall index).
- Git: commits/pushes are the user's; the agent leaves changes uncommitted unless explicitly authorized.