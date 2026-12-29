# Service-role / privileged client audit (G0.7 / H8)

Scope: API routes that obtain a privileged (service-role / admin) client, so that
any write through them is provably atomic and covered by a test.

## Method

`grep -rlE "createClient|getAdmin|adminClient|SUPABASE_SERVICE_ROLE|service_role|role: ['\"]service_role" src/pages/api`

## Result (current tree)

**2 routes use a privileged client** (the plan's F13 "12 routes / 8 write" was
stale — it was measured before the Round 74/75 consolidation):

| Route | Privileged use | Writes? | Atomicity evidence |
| --- | --- | --- | --- |
| `src/pages/api/auth/signup.ts` | privileged/admin client to complete account creation | No direct `insert/update/delete` in the route; creation is delegated to a SECURITY DEFINER function / RPC | `tests/signup-endpoint-di.test.mjs` 3/3 (atomic account creation), `tests/signup-rpc-security.test.mjs`, `tests/signup-recovery.test.mjs` |
| `src/pages/api/manager/queue.ts` | service-role client **only** because RPC `quote_workflow_status_batch` (0041) is service_role-only; reads a batch of `quote_requests` / `quote_request_items` | **Read-only** (batch status lookup) | `tests/manager-queue.test.mjs` (part of `test:manager`) |

## Why each is safe / what to watch

- `signup.ts` — the route does not perform partial writes itself; the account
  creation is a single atomic operation behind an RPC. The 3/3 endpoint test
  asserts the all-or-nothing behaviour (no orphan profile/role when the signup
  fails). Any future change must keep the writes inside that atomic call.
- `manager/queue.ts` — read-only batch lookup; the privileged client is a
  necessity of the service_role-only RPC, not a write path. No ordering/charge
  or state mutation happens here.

## Corrections to the plan

- F13's "12 service-role routes, 8 write" is **not accurate for the current tree**:
  the actual count is 2 privileged-client routes, and neither is a non-transactional
  write (one is read-only, one is atomic via RPC). Re-run this audit whenever a new
  admin/service-role client is introduced.

## Residual risk / rule

No non-transactional service-role write was found. Rule: a route that later writes
through a privileged client must (a) do it inside a transaction or a SECURITY
DEFINER RPC, and (b) be covered by an E2E that proves all-or-nothing. This audit
is the baseline for that rule.