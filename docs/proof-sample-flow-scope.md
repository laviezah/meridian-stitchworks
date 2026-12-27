# Proof & sample flow — scope

Status: **scope only**. No code, schema or data changed by this document.
If implemented: forward-only migrations, test/dev project first, no production
deploy without explicit Owner authorization.

---

## 1. Objective

Make the promised proof loop real and auditable for Patch orders:

1. Designer prepares the digital artwork proof/mockup.
2. Manager reviews and publishes it to the customer.
3. Customer approves or requests changes in the authenticated portal.
4. A change becomes a linked revision/edit job with the customer's notes.
5. When a physical sample is required, the Manager uploads the exact
   high-resolution sample photographs as a **separate** proof event; the customer
   approves or requests changes to the pictured physical sample.
6. Bulk production / partner send happens only after the required approvals and
   the approved prep job.
7. Any customer sample charge is disclosed and accepted before it is incurred.
8. The finished order still returns to Meridian for physical receiving/QC before
   dispatch (Q11 gate).

Out of scope for this pass: partner portal (V9), online payments (Q25),
routinely couriering a physical sample to the customer (explicitly not the
normal method), and a general rewrite of the production workflow.

---

## 2. Current state (verified in this repo)

### 2.1 Schema exists but is mostly unused

- `public.proofs` (`0001_core_schema.sql:467`): `order_item_id`, `version`,
  `status` (draft/published/approved/changes_requested/archived),
  `stored_file_id`, `created_by`, `created_at`, unique `(order_item_id, version)`.
- `public.proof_decisions` (`0001_core_schema.sql:479`): `proof_id`,
  `profile_id`, `decision` (approved/changes_requested), `notes`, `created_at`.
  No uniqueness on the current decision per profile.
- No `proof_kind` / sample marker, no `published_at` / `published_by`, no proof
  notes, no source (designer vs partner-provided), no link to a revision job.
- No RPC or app code writes to either table. `grep` over `supabase/migrations`
  and `src` finds only the partner-send guard reading them and the SELECT
  policies. There is no proof RPC, no upload/attach path, no UI.
- RLS is SELECT-only for both tables
  (`0001_core_schema.sql:965-990`): customer members of the account, managers
  with managed accounts, and admin may read. No INSERT/UPDATE policies; writes
  would have to be SECURITY DEFINER RPCs (the established pattern).
- `stored_files.purpose` includes `'proof'`, but `parent_type` does **not**
  (`0001_core_schema.sql:405`; 0058 adds `job_submission` only).
  `file_account_id` (`0011_data_model_alignment.sql:163`) does not resolve
  `'proof'`. The scoped `stored_files` read policy (`0009...:J`) would resolve
  to no account for a proof-parented file, so such a file would be unreadable
  by managers/customers except the uploader/admin. The upload API
  (`src/pages/api/files/upload.ts`) accepts a `purpose` but leaves the parent
  null and, in its JSON branch, forces `purpose = 'work'`; it does not attach a
  proof.
- The Manager production API
  (`src/pages/api/manager/production.ts`) returns jobs, assignments,
  submissions and their files, but not proofs.
- The customer portal (`src/pages/portal/index.astro`) lists quotes/orders only;
  there is no order-detail or proof view.

### 2.2 Existing database gates

- `partner_order_sent_guard` (`0011_data_model_alignment.sql:61`): a partner
  order cannot reach `sent` unless every order item is covered by that partner
  order and has an approved `patch_prep` job **and** an approved proof (proof
  row status `approved` **or** an approved `proof_decisions` row). This is the
  only proof gate.
- `manager_approve_job` (`0047_production_workflow_rpcs.sql:445`) does **not**
  check for a proof. `support_publish_job` / `support_deliver_job` likewise do
  not. So a `patch_prep` job can be manager-approved and published with no
  customer proof — this contradicts C5 and §7.2 ("production does not proceed
  until a proof is approved"; "bulk production starts only after ... approved
  prep job").
- No sample-charge concept exists, so Q12's "disclose and obtain acceptance for
  any customer charge before incurring it" is unimplemented.

### 2.3 Marketing claim that is not yet backed by the product

`src/lib/site-data.ts:494-495` (patch FAQ) states: "Before any mass
manufacturing begins, we provide a high-resolution pre-production digital photo
proof of the actual stitched or molded sample for your written approval."
AGENTS.md rule 7/9 forbids advertising unverified capabilities. Either the flow
below is built, or the claim is revised; the scope treats the claim as a
dependency of completion.

---

## 3. Requirements traced

- **Q12 (resolved):** when a patch sample is required, the normal review is a
  high-resolution photo of the actual physical sample, uploaded to the
  authenticated Customer Portal; customer approves/requests changes online; no
  routine physical sample shipment; Manager controls the sample step and records
  the exact photo/sample version and decision; disclose and obtain acceptance
  for any customer charge before incurring it; finished order still receives
  Meridian physical receiving/QC before dispatch.
- **§7.2:** digital proof submitted by Designer → Manager publishes → customer
  decides → change becomes a linked revision/edit job with notes → if a physical
  sample is required, the Manager uploads the sample images as a versioned
  customer proof → customer approves the pictured sample → bulk production only
  after required sample-image approval and approved prep job → preserve the
  digital and sample decisions as separate events; one does not replace the
  other. Digitizing sew-out approval is an optional Admin setting, default off.
- **C5:** proof review for Patches; changes block production until approved.
- **V2:** partner order cannot reach `sent` without an approved prep job and
  customer proof.
- **Q11:** receiving/QC before dispatch (adjacent; the scope adds the gate, not
  a new receiving module).
- **D4:** submission blocked until required slots/checklist are complete; proof
  should be a required deliverable slot for `patch_prep` when the proof gate is
  on.

---

## 4. Recommended model (minimal, forward-only)

Design goal: keep the existing tables, make the two proof events first-class,
and put the enforceable rules in DB constraints/triggers plus thin SECURITY
DEFINER RPCs. Do not add a parallel proof system.

### 4.1 `proofs`

Add:

- `proof_kind text not null default 'digital_artwork'`
  check in ('digital_artwork','physical_sample','sew_out') — `sew_out` for the
  optional Digitizing gate (Q4), so one mechanism serves all proof gates.
- `published_at timestamptz`, `published_by uuid references profiles(id)`;
  `notes text`.
- `supersedes_proof_id uuid references proofs(id)` (optional; versions already
  chain per item/kind — use only if audit needs explicit links).
- Replace the unique key with `(order_item_id, proof_kind, version)` so digital
  and sample versions keep independent sequences and neither replaces the
  other's decision. Existing rows (if any) must be backfilled/renumbered; the
  test/dev DB is empty, but production needs a pre-flight count.
- Add a trigger/constraint: `published_at is not null` iff
  `status in ('published','approved','changes_requested','archived')`? (decide:
  keep `published` as the published-but-undecided state; approval is a
  separate status). Recommended statuses stay as-is and `published_at` is set
  when leaving `draft`.
- Immutability: once `approved`, the proof row and its file link are immutable;
  a change creates a new version. Enforce via trigger (block UPDATE of
  status/stored_file_id after approved) or RPC-only writes with RLS deny.

### 4.2 `proof_decisions`

- Unique current decision per (proof_id, profile_id): e.g. a partial unique
  index on `(proof_id, profile_id)` where `is_current` (add `is_current boolean`
  + trigger on supersede) **or** simply forbid updates/deletes and allow only
  one insert per (proof, profile), with a new proof version required to decide
  again. Recommended: one row per (proof, profile); a correction creates a new
  proof version. This prevents "double approve" and keeps the decision tied to
  an exact version.
- `decided_at` = `created_at` (exists); add `decision_source text default
  'customer'` if staff-on-behalf is ever allowed (recommended: not allowed).
- No UPDATE/DELETE policies for authenticated; RPC inserts only.

### 4.3 Sample requirement and charge

- `order_items.sample_required boolean not null default false` (per design/item;
  Manager sets it). Optionally an order-level default, but per item matches
  "each design item" in V2/§7.5.
- `sample_charge_authorizations` (new table):
  `id`, `order_id`, `order_item_id` null (order-level sample), `amount
  numeric(12,2) not null check (amount >= 0)`, `currency text not null default
  'USD'`, `status text check ('required','accepted','declined','waived')`,
  `quote_version_id` (reference to the quoted/approved version, if any),
  `accepted_by profiles/id`, `accepted_at`, `declined_by`, `declined_at`,
  `notes`, `created_by`, timestamps. One active authorization per
  (order, item) where status in ('required','accepted'); a new authorization
  only after decline/expiry.
- Gate: when `sample_required` is true and the sample proof is being produced/
  approved, there must be an accepted authorization (or amount 0 / an
  authorized waiver) before the sample proof can be approved and before bulk
  production/partner send. The charge is disclosed to the customer in the
  portal before acceptance; acceptance is a distinct customer action.
- Owner decision needed: whether sample charges are allowed at all, how they
  are quoted (pre-order quote line vs post-order authorization), who can waive,
  and what a decline triggers (no sample / Manager decision / credit). This
  scope assumes a post-order authorization record with amount $0 allowed and
  no payment processing (Q25 out of scope).

### 4.4 Files

- Add `'proof'` to `stored_files.parent_type` check.
- Extend `file_account_id` with `'proof'` → proof → order item → order account.
- Add an attach path (RPC or extended upload) that inserts `stored_files` with
  `parent_type='proof'`, `parent_id=proof.id`, visibility `staff` while draft
  and `customer` when published to the customer, after verifying the actor may
  publish for that account. Tighten the insert `with check` to the resolved
  account for non-admin staff (current insert policy is role-only).
- Storage cleanup/versioning: each proof version is a separate file row; never
  overwrite an approved file. (Existing `stored_files` has no delete policy for
  staff; admin-only update. Confirm orphan handling.)

### 4.5 Workflow gates

- `patch_prep` job manager approval requires, for the order item: an approved
  `digital_artwork` proof, and an approved `physical_sample` proof when
  `sample_required` is true (or a waived/declined sample per Owner rule).
  Implement in `manager_approve_job` (new migration) with a clear error code;
  update existing journey fixtures/tests that approve patch jobs without proofs.
- Partner send guard: extend the proof check to require the right kind(s)
  (digital always; sample when required) rather than "any approved proof".
  Keep the existing coverage/job checks.
- Support publish/deliver: do not bypass the proof gate; publishing a job to
  the customer can proceed only after the job is manager-approved (which now
  implies proof approval). If Support is allowed to publish proofs, decide
  explicitly (spec says Manager publishes proofs).
- Customer revision: on `changes_requested`, create the linked revision job
  (reuse/extend `request_job_revision`) with the customer's notes, set the
  proof to `changes_requested`, notify Manager/Designer, and keep the original
  decision immutable. The new work produces a new proof version.
- Idempotency: publish/decide accept an idempotency key (or unique constraint)
  so retries do not create duplicate decisions/notifications.

---

## 5. API / RPC surface (proposed)

All SECURITY DEFINER, `search_path` pinned, execute granted to the narrow role
set (never anon/public), with the same error-code style as existing RPCs.

- `publish_proof(p_proof_id, p_idempotency_key)` — Manager/Admin for an
  assigned account; draft → published; sets `published_at/by`; notifies the
  customer account members; returns the proof.
- `upload_proof_file` / `attach_proof_file(p_proof_id, p_file_ids)` —
  Manager/Admin (or Designer for the initial digital draft if D4 says so);
  validates ownership, sets the file parent/visibility, attaches to the proof.
- `decide_proof(p_proof_id, p_decision, p_notes, p_idempotency_key)` —
  authenticated customer member of the order's account (no staff-on-behalf by
  default); approved/changes_requested; inserts the decision, updates the proof
  status, on change creates the revision job and notifies; on approve marks
  approved and notifies. Rejects undecided/unpublished/already-decided-proofs.
- `set_sample_required(p_order_item_id, p_required)` — Manager/Admin.
- `create_sample_charge(...)` / `accept_sample_charge(p_id, p_idempotency_key)` —
  Manager/Admin create a required authorization; customer accepts (or declines)
  in the portal; amount/currency immutable after creation; waiver by authorized
  role only.
- Thin API routes only where the UI needs file upload/proxying
  (`/api/proofs/...`, reuse `/api/files/upload` with parent linkage). Prefer
  RPCs for state changes so every transition is auditable and atomic.

Read paths: new/updated API for Manager (proofs per order/item) and a customer
order-detail page that reads through RLS (no admin client) where possible.

---

## 6. UI surface

- **Manager production:** per `patch_prep` job/order item, a proof panel:
  digital proof upload/publish (Designer draft if allowed), sample section
  gated by `sample_required`, sample charge banner (required/accepted/
  declined) with customer-acceptance status, revision link if the current
  proof was changed, and blocked-action reasons ("customer approval needed",
  "sample charge not accepted"). Only authorized roles see actions; internal
  notes/partner identity/cost never leak.
- **Customer portal:** new order-detail/proofs page (or a clear section on the
  dashboard) listing proofs in order: digital first, sample later when required;
  version, status in plain words, file view/download, Approve / Request changes
  with a notes box, and the sample charge accept/decline flow when required.
  Empty/loading/error states, accessible controls, mobile-first, no internal
  job/partner/cost data. Deep links require sign-in and current authorization.
- **Notifications:** customer "proof published", "sample photo ready / charge
  required", "decision received" (Manager/Designer), revision created. Reuse
  `notify_profiles`; keep customer-facing copy free of internal steps.

---

## 7. Permission matrix (proposed)

| Actor | View own/assigned proofs | Upload draft | Publish | Decide | Sample flag | Charge |
|---|---|---|---|---|---|---|
| Customer member (own account) | yes | no (unless D3) | no | yes | no | accept/decline |
| Manager (assigned account) | yes | yes | yes | no (staff-on-behalf off) | yes | create/waive per D2 |
| Admin | yes | yes | yes | no (or explicit) | yes | yes |
| Production/Designer (assigned job) | yes (recommended) | yes for initial digital draft if D4 | no | no | no | no |
| Support | read-only if assigned (recommended) | no | no | no | no | no |
| Partner | no | no | no | no | no | no |

Open: D3 (customer uploads), D4 (Designer proof upload/view), D5 (Support read).

---

## 8. Invariants to enforce (DB where possible)

1. A proof cannot be approved before it is published; only an authorized
   customer member can decide; decisions are immutable and one per (proof,
   profile).
2. A new proof version never alters or replaces an earlier decision; digital
   and sample decisions are separate rows/events.
3. `patch_prep` manager approval requires the approved proof(s) required for
   that item; partner send still requires full coverage + approved prep job +
   approved proof(s).
4. Sample production/approval is blocked when a required sample charge is not
   accepted (amount > 0), and when declined.
5. Proof files resolve to the correct account and are not visible to
   unauthorized accounts/partners; approved files are not overwritten.
6. Publish/decide are idempotent; concurrent double-approve yields one decision.
7. No routine physical sample shipping is encoded as a business rule; the
   system records the photo-based decision and must not create a physical
   shipment line by default. (Shipping is dispatch of the finished order, not
   the sample.)

---

## 9. Test plan

New/updated suites (test/dev only):

- **DB/RLS:** transition rules (draft→published→approved/changes), decision
  uniqueness/immutability, cross-account/customer denial, manager unassigned
  denial, production/support denial per D4/D5, sample charge gate, job approval
  gate, partner send with digital-only vs sample-required, file parent/account
  resolution, approved-file immutability, idempotency/concurrency.
- **API/RPC:** auth 401/403, invalid state 422/22023, cross-tenant 404/403,
  upload type/size, charge accept/decline, revision linkage, notifications.
- **UI:** Manager publish/sample upload/charge banner; customer approve/changes
  and charge accept; mobile + accessibility; no internal/partner/cost leakage;
  deep-link auth.
- **Regression/E2E:** existing production journey (may need proof fixtures for
  patch approvals), partner-order invariants, quote/order suites, RLS suite.
  E2E happy path: order → patch_prep → Designer proof → Manager publish →
  customer approve → job approved → partner sent. Sample path: sample required
  → charge required → customer accepts → Manager uploads sample photos →
  customer approves → bulk/partner sent. Changes path: request changes →
  linked revision job → new proof version → approve.
- **Marketing:** update the FAQ claim only after the flow is live; otherwise
  revise it.

---

## 10. Phasing

1. **Phase 0 — decisions (below).** No code.
2. **Phase 1 — schema + RPCs + API tests (no UI):** migrations 0081+, proof
   columns/keys, charge table, file parent/account resolution, RPCs, guards,
   DB/API tests. Verifiable without UI.
3. **Phase 2 — Manager UI + tests:** proof/sample/charge panel, blocked states.
4. **Phase 3 — Customer portal UI + E2E:** order detail/proofs, approve/change,
   charge acceptance; E2E happy/sample/changes paths.
5. **Phase 4 — integration/ops:** job-approval and send-guard extensions,
   receiving/QC dispatch linkage check, docs, marketing claim, full regression.

---

## 11. Open decisions for the Owner (recommended default in brackets)

- **D1** Who sets `sample_required`, and per item or per order? [Manager, per
  order item, default off; sample only when the partner's construction needs a
  physical sample.]
- **D2** Are sample charges allowed, how are they quoted, who can waive, and
  what does a decline trigger? [Allowed only if quoted to the customer;
  post-order authorization record; amount $0 allowed; Manager/Admin waive with
  reason; decline blocks the sample and raises a Manager decision — no new
  order/charge bypass.]
- **D3** May customers upload their own photos (references/reference samples),
  or only Manager/partner-provided sample photos? [Only Manager/partner-provided
  sample photos; customer cannot upload a sample proof.]
- **D4** Do Designers/Production see proofs, and may the Designer submit the
  initial digital proof? [View assigned-job proofs; Designer submits via the
  existing job submission; Manager creates/publishes the proof record.]
- **D5** Does Support get read access to assigned proofs (no actions)? [Read-only
  if assigned; no publish/decide.]
- **D6** One published version per (item, kind) at a time, or multiple with
  latest-wins? [Allow multiple versions; UI shows the latest published; guards
  accept any approved version; archive superseded published versions.]
- **D7** Should digital proof approval gate `patch_prep` job approval? [Yes.]
- **D8** Retention/access for sample photos and charge records? [Retain for the
  account's order lifecycle + audit window; customer/staff access per matrix;
  Admin-only reports if needed.]
- **D9** Should the optional Digitizing sew-out gate share this mechanism?
  [Yes, `proof_kind='sew_out'`, default off.]
- **D10** Notification recipients/opt-outs for proof and sample-charge events?
  [Customer account members; Manager/Designer on decisions/revisions; no
  partner/customer cost data.]

---

## 12. Risks / notes

- Existing journey tests may approve `patch_prep` jobs without proofs; the job
  approval gate will require fixtures/expectations updates (correct behavior,
  but plan for it).
- Adding a proof file parent/type touches RLS/file resolution for all uploads;
  test the scoped read policy and the upload path before enabling customer
  visibility.
- Keep the digital and sample decisions explicitly separate in UI and audit; do
  not let a sample approval mark the digital proof approved.
- The marketing claim is currently ahead of the product; do not leave it live
  if the flow slips.
- No production migration/deploy; test/dev only, consistent with project rules.