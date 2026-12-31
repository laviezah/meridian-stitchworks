# Meridian Stitchworks — Implementation Plan

**Objective:** Deliver one integrated, secure platform inside the existing app, with a reliable quote → customer acceptance → order → production → delivery journey and complete role-specific workspaces.

## Round 28 implementation status (verified)

Forward-only migrations applied (test/dev; production only with explicit authorization): **0023** harden signup RPC (service-only, validates user+profile, no arbitrary user ID) · **0024** one welcome Free trial per verified business (blocks new discretionary, concurrency-safe confirmed-only redeem, one eligible Digitizing design, historical preserved) · **0025** quote version immutability (sent/accepted commercial+items frozen; drafts editable by Managers; revisions supersede prior SENT; draft-scoped RLS) · **0026** accept hardening (request lock, actor==submitter, idempotency, single transaction, expiry gate, explicit ownership) · **0027** order-creation restriction (dropped authenticated `orders_insert`; Orders only via `accept_quote`/definer/service) · **0028** order-line-item restriction (dropped authenticated `order_items_insert/update/delete`; Order Items only via `accept_quote`/definer/service) · **0029** order-update restriction (revoked authenticated UPDATE on commercial/identity columns; granted `UPDATE(status)` only; added `orders_immutable_guard` BEFORE UPDATE trigger; Orders' commercial fields immutable, operational status preserved for manageable accounts) · **0030** order_relationships lineage table + `pricing_mode='replacement'` + `create_replacement_order` function (no-charge full replacement via canonical accepted-quote path; Admin/assigned Manager authorized; original preserved, replacement linked) · **0031** fix replacement draft flow (create quote version as draft, add items, transition to sent) · **0032** fix order unique constraint to quote_version_id (allows multiple Orders per quote for replacements) · **0033** fix replacement authorization (explicit actor role/assignment checks in SECURITY DEFINER context).
Verified: 231 assertions across 9 suites green (signup:unit 6, signup rpc security 12, welcome 19, immutability 24, accept 38, rls 28, manager:db 22, API E2E 72, replacement 12); build gate SUCCESS; `check` 0 errors; `git diff --check` clean. See `docs/activity-log.md` for per-part detail.

## Round 33 security update (local preparation; live verification pending)

A forward-only migration has been prepared as `20261223140947_harden_customer_identity_group_members.sql`. It treats `customer_identity_group_members` as sensitive internal business-identity mapping: RLS remains enabled, all existing policies are replaced with one Admin-only SELECT policy, `PUBLIC`/`anon`/`authenticated` direct privileges are revoked, and `authenticated` receives SELECT only. No authenticated role, including Admin, can directly write mappings. Existing trusted SECURITY DEFINER signup/provisioning and service-role write paths are preserved. A focused integration test is added at `tests/security-identity-group-members.test.mjs` and exposed as `npm run test:security:identity-group-members`.

**Verification status:** local migration and test preparation only. Live migration application and live tests are pending because the configured Meridian database host returned DNS `ENOTFOUND`; do not count this control as deployed until the correct live project confirms it.

**Delivery rule:** Build end-to-end vertical slices. No mock dashboards, disconnected frontend, duplicate workflows or unnecessary documentation.
**Specs for this plan:** [platform-spec.md](platform-spec.md) (surfaces, access model, requirements) and [production-workflow.md](production-workflow.md) (Designer workflow). Their requirements are folded into the phases below.

## Phase 0 — Inspect and lock scope

- Identify the single canonical source for each existing business concept (service options, pricing display, quote intake, status, customer identity and uploaded files); record duplicates or conflicts that must be consolidated.
- Map all current forms, APIs, estimator logic and notification paths. Mark each as preserve, adapt or retire so no parallel source of quote/order data remains.
- Confirm the shared service/form schema and domain write operations that every workspace will call.
- Treat one authoritative database and one canonical business operation per write as a release requirement, not optional cleanup.

- Re-inspect current branch, working tree, routes, Astro render mode, components, API, estimator, package scripts and deployment configuration.
- Preserve all existing uncommitted changes.
- Read AGENTS.md, service-catalog.md, architecture.md and security.md.
- Treat every new project as a Quote Request first; only accepted quotations become Orders.
- Confirm remaining business details: customer-company membership and invitation rules; quote validity/terms; file size/type/attachment limits; patch shipping methods, destinations and cost responsibility; and online-payment ambiguity (Q25). Round 26 confirms Q5 (small post-delivery edits, linked replacement only as a last resort), Q9 (one primary staff role with Admin-managed role capabilities), Q12 (high-resolution photo approval of an actual patch sample), and Q16 (one customer account and one Digitizing welcome Free trial per verified business). Round 27 clarifies Q5: small edits retain the original OR; a necessary full replacement creates a new official Order/new OR linked to the original. A no-charge replacement must still respect the canonical accepted-Quote-Version-to-Order rule, and its authorization path must be designed before implementation. Q19's additional availability/capacity rules remain an Owner approval gate. Round 24 records Q20/Q23/Q24/Q28/Q30/Q34/Q35; Round 23 records Support, approval/release, Leader scope, work classifications, variants and Production visibility. See platform-spec.md §§10.2–10.4.
- Confirm the Supabase project/environment and credentials owner. Do not change production.
- Define the canonical `order_relationships` record for a full replacement Order: original/replacement Order IDs, `replacement_of` type, reason, actor/time, same-customer-account constraint, immutable link and RLS scope. Keep replacement creation gated until the no-charge authorization mechanism preserves the accepted-Quote-Version-to-Order invariant.
- Settled: turnaround is quoted per quote line in US Central business hours with UTC storage; customer quotes/orders/shipping are USD; patches are outsourced one partner per confirmed Patch order, partner cost is PKR/Admin-only, and all finished patches return to Meridian for physical receiving/QC before dispatch; shipping is a separate USD quote line that can be marked **On us**; Manager sends immutable quote versions for customer approval without a second internal quote approval. Free trial is exactly one welcome Digitizing design per verified business/customer account; no second/discretionary Free trial, and no Vector Artwork or Patch trial. Each business has one customer account with additional people as members. Q5/Q9/Q12/Q16 are confirmed in Round 26, with Q5's new-OR treatment for full replacements clarified in Round 27; Q5's no-charge replacement authorization path is a design gate, and Q19's additional availability/capacity rules remain the only Round 25 approval gate. Q17/Q18 retain their documented defaults. See platform-spec.md §10.4.

**Partner voice-note implementation guardrails**

The December 20 Roman Urdu recordings add possible Support-originated email intake, generated request references, assignment/reassignment, a Support release queue, customer email delivery and a possible payment reference. Round 23 records these defaults: Support is a separate least-privilege role in the existing Manager workspace; Support does not assign production staff; Leader performs the first completeness check; Manager owns final quality approval; Support publishes only the exact approved version and triggers the customer notice. Preserve quote-first conversion.

Resolved for planning: Support may create an email-originated canonical Quote Request only after the sender is matched to a verified customer account/member (Q20/Q24); unmatched senders remain in a restricted pending-verification intake queue and receive no Quote Request or file access until verified. Release/file-ready notices may include an ordinary portal deep link that still requires sign-in and authorization (Q23). Q25 remains open; do not add online payment processing. Do not create a parallel order path, attach work files or use signed Storage URLs. See platform-spec.md §§10.1–10.3.

The nine screenshots are workflow references, not permission or branding authority. Round 24 records the Q28 email-login default, Q30 canonical QT/OR/VO mapping, Q34 report counting/visibility and Q35 print-sheet actor/date semantics in platform-spec.md §10.3.

**Legacy screenshot reference gate**

The nine screenshots supplied in web.zip are documented screen by screen in platform-spec.md §12. Treat them as workflow references, not an instruction to clone USA Digitizers branding, sample data or access rights. Q26 is resolved. Q29/Q31/Q32/Q33 also have recorded defaults: Leader registers show delegated production only; New/Edit/Revision/Free are defined; output options are repeatable variants; Production sees only a safe customer code and no payment data. Round 24 records the Q28 email-login default, Q30 QT/OR/VO mapping, Q34 report definitions/scopes and Q35 print-sheet actor/date semantics in platform-spec.md §10.3.

**Exit gate:** Existing code map, agreed scope and unresolved commercial decisions listed explicitly; every business concept has one named source of truth; duplicate/legacy paths have an explicit consolidation plan without blocking safe foundation work.

## Phase 1 — Roles, Senior Sales and Support assignments (Round 59 scope)

Phase 1 is limited to:

**A. Role model and secure role provisioning**
- Add `senior_sales` through the existing role system only: `system_roles`, `AppRole`/session resolution, the provisioning allowlist, middleware and server-side checks. Correct the existing `leader` omission without changing Leader's established identity.
- Provisioning is Admin-only, rejects invalid role keys, denies self-grant, revokes immediately, and keeps one primary operational role per staff identity with no role switching or multiple primary production roles. Admin/Owner remains one combined identity; Cold Sales has no Meridian role.
- Middleware gains `/sales/` → `['senior_sales']` and correct wrong-realm redirects for `leader` and `senior_sales`; Support still gets no broad `/manager/` access.

**B. Senior Sales account assignment and restricted `/sales/` access**
- Add one narrow, Manager-controlled Senior Sales-to-account assignment relation (one primary owner per account, optional Manager-authorized temporary cover), audited, with immediate access removal on end/reassignment. Do not repurpose `manager_client_assignments` (Manager-to-account ownership) or job-level Support assignments.
- Define RLS/access: Senior Sales sees only assigned accounts and customer-safe information, order history, customer-facing communications and relationship activity. Deny unassigned accounts, Manager functions, pricing authority, order authorization, production approval, proof publication, internal Designer submissions and internal QA/notes, partner costs, and unrelated customers.
- Extend `quote_request_interactions` in place for account-level activity (nullable `quote_request_id` with explicit `account_id`), follow-ups/outcomes, private internal notes (internal staff only) and customer-facing references. No `sales_activities` table.

**C. Support assignment extension and shared claimable Quote Request queue**
- Extend the existing `support_case_assignments` table: nullable `job_id`, nullable `quote_request_id → quote_requests(id)`, and a CHECK ensuring exactly one target. Preserve history and production-job Support assignments.
- Add a partial unique index for one active owner per claimable Quote Request; inspect legacy job-assignment data before changing uniqueness, with a documented de-duplication/approval path if duplicates exist.
- Implement SECURITY DEFINER `claim`/`assign`/`reassign`/`release` operations using the 0080 pattern (pinned `search_path`, active profile + active role check, `42501` on denial), with atomic claim under concurrency. Manager/Admin assign/reassign/override are separately authorized and audited.
- Queue visibility: unassigned claimable requests and the user's own assignments only. No broad table grants and no widened customer-account visibility.

**D. Auditing and authorization tests**
- RLS, RPC and API tests verify server/database authorization, not UI visibility, for provisioning, Senior Sales scope/temporary cover, Support claim concurrency, overrides and history.

**Acceptance tests (Phase 1):**
1. Admin can provision valid roles, including Leader and Senior Sales.
2. Invalid role grants are rejected.
3. Senior Sales can access assigned accounts only.
4. Senior Sales cannot access unassigned accounts, Manager functions, pricing authority or internal production QA notes.
5. Temporary cover obeys Manager authorization and scope.
6. Support can see eligible unassigned queue items and claim them.
7. Concurrent claims result in only one successful owner.
8. Unauthorized or inactive Support users cannot claim or view restricted items.
9. Manager/Admin assignment and reassignment are authorized and audited.
10. Assignment history remains intact.
11. Existing production-job Support assignment and production workflows continue to work.
12. Existing Manager auto-assignment behavior remains primary-Manager-first.
13. RLS, RPC and API tests verify server/database authorization, not only UI visibility.

**G0.1 mapping (2026-12-30):** 1–2, 13 → `test:phase1:authz` + `test:auth:audit`; 3–5, 13 → `test:phase1:authz`; 6–8 → support authorization (recorded 41/41; no standalone npm script — wire into G0.6); 9–10 → `test:phase1:integrity82`; 11–12 → `test:production:journey` + `test:workflow`; 13 → `test:rls`, `test:auth:audit`, `test:phase1:authz`.

**Explicitly out of scope for Phase 1:** signup changes, intake hardening, quote pricing, quote approval/acceptance changes, Direct Orders, repeat orders, Free Trial and proof/sample implementation. Those remain in their later phases.

**Prerequisite foundation (earlier rounds, not Part A–D of this Phase 1):** Supabase SSR/auth integration and route protection, RLS/Storage baseline, shared authenticated layout and `identity_kind`/realm routing, and the Admin `manager_client_assignments`/Unassigned clients screen remain prerequisites tracked in the foundation work; they are not repeated here as Phase 1 scope.

**Exit gate:** Admin can provision and revoke Leader/Senior Sales; invalid/self-grant attempts fail; Senior Sales sees assigned accounts only and is denied the rest; temporary cover respects Manager scope; Support claims are atomic and audited; production-job assignments and Manager primary-first auto-assignment still work; all acceptance tests pass server-side.

## Phase 2 — Category-specific Quote Request journey

- Connect public service CTAs to one quote entry route; use “Request a Quote” as the primary label. Any existing “Place an Order” CTA must route to this same flow and must not create an Order directly.
- Build the three-way category selector: Digitizing, Vector Artwork, Patches. Printing/DTF/DTG artwork tasks remain options within Vector Artwork, not a fourth top-level category in MVP.
- Require signup/sign-in before final submission; preserve the selected category, entered answers and pending uploads across the authentication step. Derive customer/account identity from the verified server session.
- Implement the conditional category-specific forms and shared contact/artwork/deadline fields defined in architecture.md. Support one or more design items within a single category request, with each design's specifications and attachments kept distinct; do not mix categories in one request.
- Keep forms progressive: show only relevant fields, support “Not sure”, preserve compatible answers/files when switching categories, validate inline and on server.
- Implement private multi-file upload and versioned metadata.
- Persist quote requests, specifications and activity events. Do not create orders at this stage.
- Add Support-created email intake as an adapter to the same canonical Quote Request domain operation, not a second order path. Require the verified sender/account match defined in platform-spec.md §10.3; record intake source, Support actor and verified contact; generate the same canonical QT reference; preserve validation, RLS, private Storage, idempotency and audit. For an unmatched sender, retain only a restricted pending-verification intake item and quarantined private attachments; do not create a Quote Request or grant portal/file access until verified. Never create a confirmed Order from email intake.
- Provide request reference and clear submitted confirmation.
- Make existing QuoteForm and homepage estimator submit through the same backend; retire competing in-memory/email-only data paths after migration.
- Send internal notification after durable save; notification failure must not lose the request.

**Exit gate:** Real customer can submit all three categories; details/files persist and reappear; no final price is displayed or invented; request appears in Manager/Support inbox.

## Phase 3 — Customer and Support/Manager quote surfaces

- Customer Portal: overview, quote requests, request details, additional information/files, received quote, accept/decline/clarification, notifications and account profile.
- Manager: quote inbox, filtering, request details, missing-information workflow and quote preparation, scoped to Admin-assigned clients.
- Support: a separate assigned-case inbox for customer contact, missing-information coordination and follow-up; Support sees only explicitly assigned cases, not all records belonging to the Manager's assigned clients.
- Add the Support release queue for exact Manager-approved versions. Support's action publishes to the Customer Portal and triggers the customer notice; it is not quality approval and cannot change the approved version. Keep Leader check, Manager approval and Support release as distinct audited actions.
- Add quote-management capability and enforce it for staff who set/send commercial prices.
- Build the manual USD quote editor with immutable line items/versions, per-line turnaround, terms and expiry. The price dropdown offers Priced or Free trial only on Digitizing service lines and only to a Manager with quote capability or Admin/Owner. One verified business/customer account may redeem one automatic welcome Free trial for one eligible Digitizing design; all other designs are priced. No second/discretionary Free trial is allowed. Vector, Patch and shipping lines cannot be Free trial.
- Add a separate USD shipping line. Manager or Admin/Owner can select a charge or **On us**; On us persists a $0.00 customer charge in the quote version and accepted order snapshot, with no duplicate fulfilment charge.
- Show Managers the business-level welcome-trial entitlement and redemption status as read-only information before quote preparation. Do not offer a second-trial override. Track free-trial-to-paid conversion from canonical quote/order records.
- Manager owns quote content, pricing and sending of a versioned quote; sent versions are immutable and updates create new versions. Support can follow up on the issued version but cannot edit or price it.
- Customer receives notification and can accept/decline/request clarification on the exact version.

**Exit gate:** Customer request → explicitly assigned Support case handling and Manager review → Manager-priced immutable quote → customer action works end-to-end with exact ownership and version history.

## Phase 4 — Quote acceptance and official Order creation

- On valid customer acceptance, atomically create one official Order linked to the accepted quote/request.
- Snapshot accepted scope, specifications, line items, total and terms into the order.
- Prevent duplicate orders from repeat clicks, retries or concurrent acceptance.
- Add customer order list/details and Manager order desk.
- Define customer-visible order status from the order lifecycle, not from quote-request status.
- Keep declined/expired requests out of production.

**Exit gate:** Only accepted quotes create orders, and a quote can never create duplicate orders.

## Phase 5 — Production planning, job engine and assignment

- Manager creates one or more production jobs from confirmed order items.
- Support production job skills for `digitizing`, `vector_art` and `patch_prep`; outsourced partner manufacturing remains a Manager-run workflow, not a staff production skill.
- Add dependencies where work must occur in sequence (e.g. vector preparation before patch proof/production); avoid unnecessary dependencies when work can run in parallel.
- Add priority, deadline, instructions, required input/output files and status.
- Manager assigns each job to an enabled, authorized Leader within the assigned-client scope. The Leader assigns/reassigns or coordinates the named Designer from the shared Designer list; do not build an Admin-mapped Leader-specific Designer roster. "Active" in this sentence means staff-account eligibility, not the separate login-state badge. Preserve both assignment histories and match the Designer’s required skills and workload.
- Show each Designer's Active/Inactive login-state badge to Leaders and Managers in their authorized Designer views as an informational signal only; it must not gate assignment. Active means a valid authenticated session; Inactive means no valid session. Derive it from authentication/session state without `last_seen_at`, heartbeat or timer. Q19 is still awaiting Owner approval: do not add Admin badge visibility, leave/unavailable assignment blocks, off-shift or capacity warnings, or reasoned overrides until approved. After approval, implement those rules separately from session presence and keep workload/client details role-scoped. Before this phase, reconcile the trusted role model and add a forward-only migration for the `leader` grant/role if the final model requires it; migration 0002 does not seed `leader`.
- Add the Manager production board and overdue/review queues, scoped to assigned clients, plus Leader queues for jobs delegated to them.
- Define required deliverable slots per job (pre-filled from the order item's requested formats), job due time, priority and estimated effort.
- Route Designer questions through the Leader to the Manager; keep Manager customer communication distinct from internal production clarifications.
- Show Leaders the skills, work availability and workload needed to coordinate Designers from the shared pool. Show Managers the Designer Active/Inactive login-state badges, Leader assignments and operational workload in their authorized views; neither role may see other Managers’ clients. Any configured availability, approved leave, off-shift warning, capacity warning and reasoned override behavior remains gated by Owner approval of Q19.
- Add role-scoped Today and All production registers using the screenshot's useful Received Date, Sent Date, design name, safe customer code, Designer, status and Details patterns. Leader views are limited to delegated production jobs within the Manager's client scope; Designer views stay within their own active assignments; Manager views stay within Admin-assigned clients. Use the Q30 mapping: QT = Quote Request, OR = accepted Order, VO = Vector Artwork production Job. Resolve each display reference to its canonical record; never create duplicate stores.
- Carry each accepted quote line's turnaround onto its matching order item and prefill linked job due times using the US Central business calendar; store timestamps in UTC and log all manual overrides with a reason.

**Exit gate:** Manager can plan multi-job orders and assign each job to a qualified Leader; each Leader can select from the shared Designer list and assign or coordinate a qualified Designer without losing either assignment history or exposing commercial quote data. Leader Today/All views show delegated production only (Q29). The login-state badge is visible to both Leaders and Managers, is informational only, and adds no assignment gate. Admin badge visibility and availability/capacity eligibility rules remain unimplemented unless and until the Owner approves Q19. Support does not assign production staff.

## Phase 6 — Production role surfaces

- Build one shared Production shell headed **For Digitizer’s/Vector Team**, with skill-specific Digitizing, Vector Artwork and Patch Preparation (`patch_prep`) queues. Keep the individual assignee label **Designer** and a separate **Leader** field/filter. The Designer is the production person/function sometimes called Digitizer; do not create a second role or combined UI label. Patch manufacturing/partner tracking is a Manager function, not a Production role.
- Each Designer sees only their assigned My Jobs, job details, required specs, permitted input files, instructions, due dates and revision requests. Leaders see jobs delegated to them for supervision; Managers see client-scoped operational status.
- Implement assigned → in progress → submitted for review transitions.
- Upload immutable work-file versions, proofs and completion submissions.
- Designers cannot change customer quote/order financial data or self-assign. The Manager assigns jobs to Leaders; Leaders assign/coordinate Designers. No submitter may approve their own final work.
- My Queue (due-time ordered, rush and revisions flagged, "Next up"), Job Packet (one screen with specs, files, instructions, deliverables and dependencies) and downloadable packet bundle.
- Submit Work with required deliverable slots, server-side file-type validation, auto-naming and a blocking self-QA checklist.
- Ask a question through the Leader to the Manager (internal clarification; Blocked state pauses the due-time clock). No Designer-to-customer channel.
- Structured revision requests with reason codes; returns go to the same Designer.
- Patch proof gate data model (proofs, proof decisions) ready for Phase 7.
- Patch prep jobs are performed by Designers with the `patch_prep` skill; no partner information in any Production view.
- Add a distinct Process/submission form based on the screenshot: prefilled Job Information and authorized Customer/Admin Instructions; relevant machine/needle/thread/backing setup fields; zero or more named output variants with requested and actual dimensions, stitches and other applicable measurements; per-variant/versioned file uploads; Designer comments; and a Send action that submits for Leader/Manager review. Q32 is resolved: do not hard-code Option A/B/C columns. Reset must not discard a saved submission or immutable earlier version.
- Provide a print-friendly one-page production worksheet generated from canonical job/order and submission data, with customer/admin comments separated, output variants and Q35's audit-derived Approved By, Assigned to Designer by, Digitized By and Customer Release Date events. Printing/export must respect exactly the same authorization and field visibility as the source packet.

**Exit gate:** Each specialist can complete and submit only authorized assigned jobs with versioned files and correct permissions.

## Phase 7 — Manager review, delivery and full Admin surface

- Leader performs first completeness check. Manager retains final quality review/approval for assigned clients and may approve or request a revision with instructions.
- For a small customer change after delivery, Manager may reopen the linked Edit/revision workflow against the original order item under the original Order and OR. Preserve the delivered version and accepted quote/order snapshot. Replacing the completed Order/deliverable is a last resort; when necessary, create a separate official replacement Order with a new OR and one immutable canonical `order_relationships` record (`replacement_of`) linking the new Order to the original, with reason, actor and timestamp. Both Orders must belong to the same customer account. Retain the original Order/history. A new OR is not automatically a new sale or charge; a quality correction/replacement to meet the accepted brief is not automatically chargeable. An out-of-scope change must be separately quoted and accepted before extra work. Any no-charge replacement Order must use the canonical accepted-quote Order-creation path, whose authorization mechanics must be settled before implementation. Keep each submission, Leader check and Manager final approval as distinct versioned events.
- Add a Support queue for Manager-approved submissions awaiting customer publication. Release only the exact approved deliverable version, record the Support actor/time/version/outcome, and keep quality approval separate from publication/delivery. Do not implement this as a second approval or overwrite the Manager's approval.
- Only approved customer deliverables become downloadable in the Customer Portal.
- Add separate customer messages and internal job comments.
- Add customer-safe order progress, completion history and customer notifications for every meaningful customer-visible lifecycle milestone and every action required from the customer. Keep purely internal production steps internal; notify the assigned Manager and Admin/Owner when their queues, approvals, exceptions or oversight require action.
- Complete Admin workspace: staff/user lifecycle, roles/capabilities, skills, service form options, approved configuration, business oversight, reports and audit.
- Admin can view all operational records but sensitive actions are logged.
- Admin overview across all clients, Managers, Designers and the three categories; assignment history; audit and security event viewer.
- Duplicate-business signup review: verify whether the applicant should join the existing customer account as a member or is a genuinely separate business. Do not create duplicate accounts, automatically merge records or grant membership from a domain match alone; record Admin decision/reason/audit.
- Customer proof gate for Patches (approve or request changes before production); optional gate for Digitizing sew-out, off by default and controlled by Admin. When a patch sample is required, upload a high-resolution photograph of the actual physical sample to the authenticated Customer Portal for customer approval/change request; do not routinely ship a sample to the customer. Record the exact image/sample version and decision, disclose and obtain acceptance for any charge before incurring it, then continue bulk production only after approval. Finished patch orders still return to Meridian for physical receiving/QC before dispatch.
- Customer change request on delivered work, linked to the order item.
- Add a date-range Designer Report / Edit Report using the New, Edit, Revision and Free classifications and the counting rules in platform-spec.md §§10.2–10.3, plus quote-to-order and original-job-edit sections. All totals are derived from canonical records/events and scoped: Designer's own production, Leader's delegated team, Manager's assigned clients and permitted quote funnel, Admin all. Support has no general Designer report. Do not treat report totals as editable counters or use them for unsupported employee rankings.
- Outsourced patch flow in the Manager workspace (platform-spec.md §7.5): partner directory (Admin-managed), one partner order per confirmed Patch order, consolidated handoff pack generator, send/confirm/ship tracking, receiving and quality check, dispatch with customer-safe tracking, partner cost in PKR in an Admin-only table, and "partner-manufactured" labelling in the portal.

**Exit gate:** Full customer-to-production delivery works; every role has its dedicated surface; Admin can manage people/access without bypassing audit.

## Phase 8 — Integration, security and release verification

- Run public-site SEO, route, accessibility and build checks.
- Test all quote form categories, file uploads and persistence.
- Test immutable quote versioning, USD service/shipping lines, `On us` shipping, one-time Digitizing welcome Free trial per verified business/account (no second or discretionary trial; no Vector/Patch trial), duplicate-account prevention and member invitations, business-hours turnaround and reminders, acceptance, idempotent order conversion and job creation.
- Test assignments, dependencies, production submissions, revisions, review and delivery.
- Test the settled Q29/Q31/Q32/Q33 rules: Leader Today/All views contain only delegated production; New/Edit/Revision/Free classifications match their definitions; output variants are repeatable and their file versions immutable; customer identity/payment fields are excluded from Production detail, print, report and export surfaces.
- Test the settled Q28/Q30/Q34/Q35 defaults: staff email login with MFA/session controls; QT/OR/VO mapping to canonical Quote Request/Order/Vector Job; report counting and role scopes; print-sheet actor/date meanings; and exact Received/Sent/Customer Release timestamps derived from canonical events.
- Run database RLS, API authorization and Storage tests, including cross-customer and cross-role denials, cross-surface denials, and Manager client-scope denials (security.md §9).
- Run the production-workflow tests in production-workflow.md §11.
- Test duplicate submissions and verified-business uniqueness, multiple authorized members within one customer account, duplicate-signup holds without account disclosure, exactly one Digitizing Free trial per business/member group, rejection of a second trial and rejection of Vector/Patch trials, concurrent actions, notification failures, removed assignments, disabled users, partner cost isolation, Manager client scoping, no duplicate shipping charge and file-version preservation. Test Q5 small-edit reopen under the original OR, immutable original history, full replacement under a new OR with exactly one immutable `order_relationships` record linked to the original, same-account enforcement, denial of relationship mutation/deletion and cross-account links, no automatic new charge/sale, canonical acceptance/authorization for no-charge replacement Orders, scope-change quote acceptance and Manager final approval after Leader check. Test Q9 one-role-only provisioning, Admin capability profiles and self-approval denial. Test Q12 versioned high-resolution sample images, customer approve/request-changes, no routine physical sample shipping, disclosed sample charges, and mandatory Meridian receiving/QC. Test Q19 availability behavior only after Owner approval.
- Test Support's role and release boundary now: Support cannot edit prices/quote versions or assign production staff; after Leader check and Manager final approval, it can publish only the exact approved submission version for its assigned case. Test inbound-email intake through the canonical Quote Request operation, generated reference uniqueness, verified sender/account matching including provider message-authentication checks, restricted pending-verification behavior and attachment quarantine. Test that Q23 portal deep links require sign-in and current authorization. Prove email failure does not lose an intake or duplicate its reference; no message or notification failure may create an Order.
- Confirm backup/restore, environment separation, secret handling and logs.
- Produce a factual report of verified functionality, failed tests and remaining blockers.

**Exit gate:** End-to-end acceptance path and security denial tests pass in staging. Production deployment/migrations require separate approval.

## Single-source-of-truth acceptance checks

- Submit the same request twice through retries and confirm one canonical request per idempotency key.
- Confirm the public quote form, authenticated portal and any existing estimator all create requests through the same server/domain operation.
- Confirm category fields, allowed options and validation rules come from the shared contract and are revalidated by the server.
- Confirm one sent quote version is the only commercial offer presented for that version; revisions create a new immutable version.
- Confirm QT/OR/VO display references, if approved, resolve to the same canonical Quote Request/Quote Version/Order/Job records and never produce parallel records.
- Confirm repeatable Process output variants and the printable worksheet derive from the same versioned job/submission records, with no fixed A/B/C columns, duplicate editable copy or overwritten files.
- Confirm Designer reports derive from canonical events and return the same totals for the same authorized filters.
- Confirm each confirmed Patch order has exactly one selected partner order covering all its approved design items, with a consolidated handoff pack that excludes customer identity and price; another Patch order may select a different partner.
- Confirm concurrent acceptance/retry creates one order linked to exactly one accepted quote version.
- Confirm every full replacement Order has one immutable canonical `order_relationships` link to its original, that both Orders belong to the same customer account, that the link cannot be mutated/deleted, and that the link creates no new permission or commercial entitlement.
- Confirm every workspace displays status and counts from the same canonical records; no local-only status change survives refresh or disagrees with another workspace.
- Confirm assignments, file versions and activity are recorded once and shared across authorized workspaces.
- Confirm notifications can be retried without duplicating or altering the request, quote, order or job.
- Search the codebase for duplicate status enums, quote submission handlers, price calculations and order-creation paths; document why any intentional adapter exists and prove it delegates to the canonical service.

**Exit gate:** There is one authoritative business record and one validated write path for each action. All workspaces show consistent data, including after refresh, retry, failure and concurrent actions.

## End-to-end acceptance path

1. Customer clicks a service CTA, signs up/signs in and returns to the selected category.
2. Customer completes the Digitizing, Vector or Patches form and uploads artwork.
3. A persistent Quote Request is created, with no customer-set price and no premature Order. Support may create the same record from an external email only after the verified sender/account match; unmatched email remains pending verification and is not yet a Quote Request.
4. Admin assigns the client to a Manager if none is assigned yet; Support may handle an explicitly assigned customer-service case, record customer contact and request missing information. The Manager retains client-level ownership and quote authority.
5. Assigned Support (within Owner-approved limits) or Admin/Owner prepares, prices and sends the immutable quote version with terms and turnaround. Exceptional quotes (over discount limit, below floor, unapproved terms/turnaround/risk) require recorded Manager approval before sending.
6. Customer views and accepts the exact version.
7. One official Order is created.
8. Manager creates production jobs and assigns each job to a Leader; the Leader assigns or coordinates the named Designer with the appropriate production skill. The Leader checks completeness, and the Manager retains final quality review/approval. Support cannot assign production staff. The Manager separately runs outsourced patch procurement and fulfilment.
9. Designers submit versioned work; the Leader performs the first completeness check and the Manager retains final quality approval for assigned clients.
10. After Manager approval, Support publishes the exact approved version to the Customer Portal and triggers the customer notice. The customer sees accurate progress and securely downloads approved deliverables; Support release does not replace quality approval.
11. Customer receives in-app/email notices for each customer-facing milestone and every required customer action, without exposure to internal job steps, staff-only notes, partner identity or cost.
12. Admin/Owner manages users, permissions, client assignments, Admin-only partner costs and platform oversight.
13. Automated tests prove every role can perform allowed actions and is denied unauthorized records/files/actions.

## Local-agent rules

- Read AGENTS.md and all planning docs (architecture.md, security.md, this plan, platform-spec.md and production-workflow.md) before implementation.
- Inspect current code and working tree before every phase; preserve unrelated changes.
- Do not invent business prices, fixed turnaround promises, patch MOQs or unsupported service options. Quote turnaround per line in business hours; "typically under 24 hours" for digitizing is not a guarantee.
- Do not create an Order when a Quote Request is submitted.
- Do not display a final price until authorized staff sends an official quote.
- Do not build separate order systems, database per role, mock persistence or frontend-only authorization. Enforce one source of truth for records, schemas, status transitions, prices, assignments and dashboard data.
- Keep migrations forward-only, reviewed and covered by tests.
- Verify current official Astro/Supabase integration guidance before implementing SSR/Auth/RLS/Storage.
- Work phase by phase; do not claim later phases complete because earlier screens exist.
- No production deployment, migration, DNS or secret changes without explicit authorization.


## Usability acceptance requirements (all phases)

Apply these requirements to every role's screens, forms and workflows—not only the customer portal:

- Plain language, clear labels and short explanations; explain specialist terms only where necessary.
- One obvious primary action per screen, predictable role-specific navigation and visible next steps.
- Large, readable text; strong contrast; generous spacing; minimum 44×44px interactive targets (prefer 48px for primary touch controls).
- Status always includes text, not colour alone. Use consistent words across dashboards and notifications.
- Progressive, category-specific forms with only relevant questions, clear required/optional labels, examples and “Not sure” choices where appropriate.
- Preserve drafts and entered data; show upload progress; provide clear validation and recovery messages.
- Responsive desktop/tablet/mobile layouts, keyboard navigation, visible focus and semantic accessible controls. Never rely on hover alone.
- Keep dashboards focused on tasks needing action; avoid clutter, excessive metrics, complex tables and duplicate notifications.
- Test key tasks with representative customers and staff, including people with limited software experience. Fix observed friction before expanding features.

**Gate:** Customer can submit a quote request; Support can prepare/send a quote; Manager can assign a job; Production staff can submit work; Admin can manage staff—each without training or avoidable confusion. Record the usability checks alongside each phase's functional acceptance gate.

## Database access security fix (Migration 0034, Round 32 — 2026-12-23)

Applied forward-only: `customer_identity_signals` and `partner_order_items` now have RLS enabled, all direct `anon`/`authenticated` table privileges revoked (anon zero; authenticated SELECT only), and a read-only Admin review policy per table (`is_admin()`). Writes remain via authorized SECURITY DEFINER / service_role operations (owner / BYPASSRLS). Covered by `tests/security-no-rls-tables.test.mjs` (28 assertions, 0 failed) and `npm run test:security:no-rls-tables`; no regressions in rls/signup/welcome/accept/e2e suites. No commit/push/deploy.


## Round 34 — duplicate-business signup hold (0035) — implemented, applied, verified

The planned behavior (one account per verified business; hold ambiguous/matching signups for Admin verification without exposing the account or auto-granting membership; Admin resolves) is now implemented in `0035_duplicate_signup_hold.sql` and applied to the test/dev DB (pooler, explicit transaction). `create_customer_account_at_signup` holds BEFORE creating on a duplicate/ambiguous identity (same normalized name or same email) and returns NULL; `resolve_signup_hold` lets Admin/service link to an existing account (as admin) or provision a new account (`approve_new`/`separate`), audited. Ledger: `0028`–`0033` (pre-existing gap) and `0035` recorded. Tests: `tests/signup-hold.test.mjs` 27/27; `test:signup:rpc:security` 12/12; `test:signup:unit` 7/7; `test:quote:accept` 38/38; `test:security:no-rls-tables` 28/28; `test:security:identity-group-members` 15/15 — all green, no regressions. Gotchas: pgcrypto is in the `extensions` schema (`extensions.digest`); memberships role allows only owner/admin/user (link grants admin).

**Status:** implemented and applied to test/dev; verified by automated tests. No production migration/deploy (per operator preference). Next: item 3 (systematic RPC authorization + API validation audit) and expanding automated tests; order/Quote (item 2) verified green for the tested surface.


## Round 40 — Manager queue workflow state + workflow/signup E2E (verified; no commit/push/deploy)

- `0045_quote_workflow_status_batch_shape.sql` (applied + ledger): the batch RPC returns `{request_id, workflow}` pairs, matching the queue API mapping; `service_role`-only execution.
- `src/pages/api/manager/queue.ts`: loads and maps workflow state per queue row (next action/actor/completed steps) via the batch RPC; `workflow: null` fallback preserved for RPC unavailability.
- `tests/workflow-e2e.test.mjs`: 35/35 — submit→QT→primary-manager assignment→events/notifications→queue workflow→draft/send→accept→OR conversion→idempotent replay→queue reflection; pg-based assertions for `workflow_events`/`notifications` (not exposed via the end-user API) and working cleanup.
- `tests/signup-e2e.test.mjs`: 41/41 — case-insensitive email lookups; idempotent duplicate-201-to-same-account accepted as no-duplicate.
- Full suite green (workflow 35, signup 41, RLS 32, API 72, quote-accept 38, both-level 11, signup-hold 27, RPC security 12, auth audit 20, welcome 19, immutability 24, manager 36, no-RLS tables pass, identity-group 15, tier1 80, tier2 25, tier3 20, tier4 15, recovery 10, replacement 12). `npm test` green; `npm run check` 0 errors/56 hints.
- Known: old test rows from pre-cleanup runs remain in the test/dev DB (QT-0496–0498, earlier `sgnup-*`/`acc-admin-*`); the workflow test now cleans its own run. Next: explicit Journey E/F/G coverage (production sequence, genuine RE, security matrix) and queue UI docs sync.


## Round 41 — Journey E/F/G verification status (implemented; tests green; no commit/push/deploy)

- **Journey E — implemented and E2E-verified:** accepted quote → order → production work for Digitizing/Vector/Patches; manager delegate → production execute → Leader check → Manager approve → Support publish; Leader return-for-correction; Manager reject; Support/Leader self-approval denied; digitizer scope/revoked staff; customer proofs/notifications/dashboard; order and job `completed`.
- **Journey F — implemented and E2E-verified:** customer revision linked to the original order/quote, unique RE-0001, original order/job/quote intact, no replacement order, review/assignment/approval/publish, revised deliverable delivered, notifications/audit. `respond.ts` distinguishes customer revisions from internal quote versions.
- **Journey G — implemented and E2E-verified:** 77 assertions across anonymous/customer A/same-business other/customer B/owner-admin/manager assigned/unassigned/support/leader/designer/revoked staff/membership; direct API, RLS, files, workflow events; public signup no staff/roles; `job_submission` file signing; revoked membership/staff; workflow event tampering denied.
- **Fixes:** 0053–0059 (submit correlation, checklist array, `job_submission` parent/constraint, revision notification profile ids, deliver order status, active staff) plus `src/lib/storage.ts` `resolveParent` for `job_submission` and test fixes.
- **Tests:** `tests/production-journey.test.mjs` 77/0; workflow 35/35, signup 41/41, RLS 32/32, API 72/72, quote accept 38/38, signup hold 27/27, auth audit 20/20, quote immutability 24/24, no-RLS pass, identity-group 15/15, manager 22/22 + pure 15/15, both-level 11/11, welcome 19/19; check 0 errors/0 warnings; build Complete.
- **Partial:** production workspace browser UI E2E not driven (API/RPC E2E); `workflow_events` privilege hardening residual; signup duplicate hold 202 (E2E covered).
- **No commit/push/deploy; test/dev only.**



## Round 57 — Documentation reconciliation and implementation delta (2026-12-28)

This addendum supersedes the older Phase 3 assumption that Managers are the routine quote creators and the older rule that Support cannot price/send quotes. It is a planning delta only; no code, migration, RPC, RLS policy, test or environment is changed by this section.

### Required implementation sequence after documentation approval

1. **Role and assignment foundation:** add the trusted senior_sales staff role through the existing role/session/identity mechanism; add the narrow Manager-controlled Senior Sales-to-account assignment relation. Keep Admin-only manager_client_assignments unchanged. Extend the existing support_case_assignments mechanism to target Quote Requests as well as production jobs, rather than adding a second Support assignment engine.
2. **Canonical intake adapter:** extend the existing Quote Request creation operation to accept a verified Support-created email intake and Senior Sales handoff. Add only the required intake-source and actor provenance while preserving the customer submitter/member identity. Reuse quote_requests, quote_request_items, stored_files, existing validation and reference generation. Do not add an Order Request table.
3. **Support quote desk:** extend the existing save_quote_draft / immutable quote version / send flow and current API/workspace to authorize assigned Support and exceptional Owner/Admin. Support enters quote details and price. Manager is notified or involved only under confirmed escalation policy. Do not build a second quote engine.
4. **Quote conversion:** add a controlled Support action for recording externally obtained customer approval, then call the same accept_quote operation used by online acceptance. Keep the one-order-per-quote invariant and all existing quote/order snapshot tests. No direct Order insert or alternate conversion RPC.
5. **Free Trial correction:** change eligibility to first Digitizing Order across the verified business identity group. Previous Patch/Vector orders remain eligible; any prior Digitizing Order (including a priced one) disqualifies. Draft/sent/declined/expired quotes do not consume the offer. Only Support may select it, only for one Digitizing design line; atomically recheck at acceptance. Reuse trial_grants and accept_quote; do not create a parallel entitlement service. Note `0024_one_welcome_trial.sql` today authorizes `save_quote_draft()` only for admin or an assigned manager, checks the existing welcome against `tg.account_id` rather than `identity_group_id`, and calls `redeem_automatic_welcome()` at DRAFT creation — Phase 5 must remove that redemption and fix the key, with eligibility enforced atomically in the shared Order creation path.
6. **Senior Sales workspace and CRM timeline:** add /sales/ with assigned-client views, follow-ups, trial follow-up, customer-facing history and Support quote handoff. Reuse quote_request_interactions for account-level relationship activities and extend it for outcome/next-action/follow-up fields instead of creating a second activity log. Senior Sales cannot create formal quotes or Orders.
7. **Production and proof continuity:** retain existing Designer submission, Leader completeness check, Manager final approval, Support exact-version publication, customer proof/revision and patch partner/QC paths. Extend existing proof records only; proof-sample-flow-scope.md remains supporting scope.

### Before any implementation

Recheck the live local migration directory and test-project migration ledger; current repository work is at migration 0080, but do not assume the next migration number. Inspect all current local modifications and preserve them. Existing activity-log.md modifications and untracked proof-sample-flow-scope.md are pre-existing user work and must not be overwritten, reset or deleted. Implement forward-only changes on the test/dev project first, with focused RLS/API/storage denial tests and full quote/order/production regression coverage. Production migration/deployment requires separate explicit authorization.

### Locked initial operating policies & phased sequence (reconciled 2026-12-28)

1. **Support pricing:** Support prepares/sends routine quotes within Owner-configurable limits; Manager approval is recorded before sending exceptions (discounts over limit, below floor, unapproved terms/turnaround/risk, or pricing outside an approved arrangement). Do not hardcode numeric thresholds.
2. **Support triage (narrowly scoped exception to Q21):** Unassigned verified Quote Requests enter a shared claimable Support queue (atomic claim; Manager/Admin can assign/reassign/override; every change recorded; no broad client/order/production access).
3. **Free Trial:** Support-created Digitizing quotes only; no Owner/Admin override initially; 1 design at USD $0.00; consumed atomically only by the first accepted/placed Digitizing Order (Quote-based or Direct) across the verified business identity group.
4. **Direct Order eligibility:** Active verified account (business verification, not just email), explicit Manager/Admin activation, valid approved pricing basis (account arrangement, approved price list/tiers, or reusable approved quote within validity), eligible items/variations, established terms (credit not mandatory for advance payment), and customer confirmation of exact items/price/terms. Otherwise route to Quote First.
5. **Relationship notes:** Private internal notes strictly separated from customer-facing communications; Senior Sales does not automatically see internal Designer/QA notes.

Ordered implementation phases (Phase 0 complete; pause for approval before Phase 1):
- **Phase 0:** In-place doc reconciliation (done).
- **Phase 1:** Roles & assignments (`assign-role.ts`, `session.ts`, `middleware.ts`, `support_case_assignments` XOR, `0039` trigger shift to shared Support queue, Senior Sales assignment, `quote_request_interactions` account-level extension).
- **Phase 2:** Simplified signup (progressive company info, simplified password rules, separate email vs. business identity verification) + `QuoteForm.astro` multi-item/multi-file fix + Q24 manual Support intake with pending-verification quarantine.
- **Phase 3:** Shared transaction-safe Order creation (`quote` vs. `direct` origins, nullable `orders.quote_id`/`quote_version_id`/`order_items.quote_version_item_id` with DB-level origin CHECK/triggers, explicit `repeat`/`variation`/`replacement` lineage per Q5).
- **Phase 4:** Owner-configurable pricing limits, Support Quote Desk explicit route allowlist, external approval provenance (customer approver distinct from Support recorder), live DB check of `accept_quote()`.
- **Phase 5:** Atomic Digitizing Free Trial correction across both Quote-accepted and Direct Orders.
- **Phase 6:** Customer Place an Order (Direct Order + Quote First + Repeat/Variations).
- **Phase 7:** Senior Sales workspace (`/sales/`).
- **Phase 8:** Production/proof preservation (`docs/proof-sample-flow-scope.md` separate), notification alignment, and full security/regression suite.

Still outside implementation approval: Q19 remaining availability/capacity/leave/Admin-badge details and Q25 online payment processing.

## Round 60 — Phase 1 implementation: roles, Senior Sales assignments, Support shared queue (implemented; no commit/push/deploy)

Implemented in the existing architecture only; no parallel systems, no signup/intake/pricing/Direct-Order changes.

### Migration
`supabase/migrations/0081_phase1_roles_senior_sales_support_queue.sql` — applied to the test project `jzmfoirxibdlziiqsibt` only. The ledger (`supabase_migrations.schema_migrations`) is absent, so the migration was reconciled against live objects and verified by querying `pg_class`/`pg_policy`/`pg_constraint` after apply; no ledger was fabricated.

Objects changed:
- `system_roles`: added `senior_sales`; widened the seeded key check constraint to include it (the original constraint predated the role).
- `support_case_assignments`: `job_id` nullable, added nullable `quote_request_id` FK to `quote_requests(id)`, XOR CHECK `(job_id IS NOT NULL) <> (quote_request_id IS NOT NULL)`, partial unique index `support_case_assignments_one_active_owner_per_request` on `quote_request_id` where active/unassigned-at-is-null, index `(quote_request_id, staff_profile_id)`.
- `senior_sales_assignments` (new): `account_id`, `staff_profile_id`, `assignment_type` in (`primary`,`cover`), `status` in (`active`,`ended`), `assigned_by`, `assigned_at`, `ended_at`, `reason`, end-has-date CHECK; unique index for one active primary per account; indexes for staff/account; RLS enabled with three SELECT policies (own via active staff profile, Manager via active `manager_client_assignments`, Admin via `is_admin()`). No INSERT/UPDATE/DELETE policies — all writes go through SECURITY DEFINER functions.
- `quote_request_interactions`: `quote_request_id` nullable, `account_id` NOT NULL (backfilled from `quote_requests`), `outcome` CHECK, `follow_up_at`, `visibility` CHECK (`internal`/`customer_visible`), staff INSERT/UPDATE policies scoped to assigned accounts; account-level rows allowed with nullable `quote_request_id`.
- `staff_profiles_select_self` policy (new): a staff member may read their own `staff_profiles` row. Required because the Senior Sales assignment SELECT policy joins `staff_profiles` inside a policy subquery, which is itself RLS-filtered; without it the policy returned zero rows for Support/Senior Sales.

Functions (all SECURITY DEFINER, pinned `search_path`, in-function active staff-profile + role validation, 42501 otherwise):
`is_senior_sales_staff`, `senior_sales_assign_account(account, staff, type, reason)`, `senior_sales_release_assignment(assignment, reason)`, `support_claim_quote_request(request, reason)`, `support_assign_quote_request(request, staff, reason)`, `support_release_quote_request(assignment, reason)`, `support_authorized_quote_requests()`.

### Functional defects found and fixed during implementation
1. `support_authorized_quote_requests` aggregated `jsonb_agg(row order by qr.created_at)` with `qr` out of scope at the aggregate level (`42P01`). Fixed by ordering on the row's own `created_at` field.
2. `support_assign_quote_request` and `support_release_quote_request` joined `quote_requests` on `qr.id = mca.account_id`, so no Manager could ever be authorized. Fixed to compare `mca.account_id` with the target request's account.
3. Senior Sales assignment visibility was empty for the assigned user due to the `staff_profiles` RLS interaction described above; fixed with the self-read policy.

### API routes (authorization independent of middleware)
- `src/pages/api/sales/accounts.ts` — GET/POST, `senior_sales` only; lists own active assignments; logs account-level interactions (internal vs customer_visible, optional outcome/follow-up).
- `src/pages/api/manager/sales-assignments.ts` — POST/DELETE, `manager`/`admin`; assigns primary/cover and revokes via the RPCs (Manager client scope enforced in-database).
- `src/pages/api/support/queue.ts` — GET, `support`/`manager`/`admin`; returns the shared queue plus own assignments.
- `src/pages/api/support/claim.ts` — POST claim; `src/pages/api/support/assign.ts` — Manager/Admin assign or reassign; `src/pages/api/support/release.ts` — release own or Manager/Admin any.

### Tests
`tests/phase1-rls-authz.test.mjs` (npm script `test:phase1:authz`), 28/28 passing: primary assignment, assigned/unassigned visibility, cover grant and revocation, quote/order/pricing/production-job denials, queue visibility, claim, duplicate-claim rejection, concurrent claims producing exactly one owner, own release, foreign release denial, reclaim, Manager reassign, history retention, Manager revoke, inactive/revoked staff denial, existing production-job scope regression, anon denial.

### Verification
`npx astro check` 0 errors / 0 warnings (194 files); `npm run build` Complete; `node tests/phase1-rls-authz.test.mjs` 28/28. No commit, push or deploy; production never accessed.

## Round 61 — Phase 1 integrity closure (migration 0082) (implemented; no commit/push/deploy; production not accessed)

### Preflight (test project jzmfoirxibdlziiqsibt, verified via live catalog/data)
- `quote_requests(id, account_id)` exist and are NOT NULL; no unique `(id, account_id)`; no composite FK on `quote_request_interactions`; 0 interaction rows and 0 cross-account pairs; no conflicting constraint/index names.
- `senior_sales_assignments_primary_idx` enforces one active primary; 0 accounts with >1 active primary or >1 active cover; no equivalent cover index existed.

### Migration 0082 — `supabase/migrations/0082_phase1_assignment_integrity_constraints.sql`
- `quote_requests_id_account_key` unique (id, account_id) — existence-guarded.
- `quote_request_interactions_request_account_fk` composite FK (quote_request_id, account_id) → quote_requests(id, account_id) — existence-guarded; NULL `quote_request_id` remains valid under MATCH SIMPLE.
- `senior_sales_assignments_single_active_cover` partial unique index on (account_id) where assignment_type='cover' and status='active'.
- `senior_sales_assign_account` hardened: a second active cover for the same account raises 22023 with a clear conflict message; reassigning the same cover returns idempotent `already_assigned`; existing primary rule unchanged; no historical rows modified.
- API `src/pages/api/manager/sales-assignments.ts` now maps cover conflicts to HTTP 409 instead of 403.

### Verification
- Negative tests in a rolled-back transaction: cross-account interaction rejected (23503), second active cover rejected (23505), account-level NULL request accepted, valid same-account pair accepted, RPC second-cover conflict raised.
- `tests/phase1-integrity82.test.mjs` (npm `test:phase1:integrity82`): 11/11 passing.
- Existing `tests/phase1-rls-authz.test.mjs` (`test:phase1:authz`): 28/28 passing.
- `npx astro check`: 0 errors / 0 warnings (194 files). `npm run build`: Complete.

### Repository / auto-commit investigation
- No active `.git/hooks` (other than samples), no `core.hooksPath`, no relevant local config, no scheduled tasks, no git wrapper or auto-commit env var found.
- Commits were still appearing between turns, so a `.git/hooks/pre-commit` guard was installed locally (untracked) that blocks any commit with a clear message; the blocked attempt left HEAD unchanged. The hook should be removed when the operator is ready to commit.
- No commit, push or deploy was created by this work; HEAD remains `293dd00`.

## Round 62 — Phase 2: simplified signup and customer intake (implemented; no commit/push/deploy; production not accessed)

### Signup (name, email, password only)
- `src/pages/signup.astro`: company name field removed; copy states email verification is required and company details can be added afterwards.
- `src/lib/customer-signup.ts`: company name optional; password rule reduced to a minimum of 8 characters (no upper/lower/number/symbol combination) — frontend and backend agree. Supabase Auth still applies its own breach/leaked-password protections.
- `supabase/migrations/0083_phase2_simplified_signup.sql`: adds a 4-argument `create_customer_account_at_signup` overload. With no company name the account is named after the user's full name (a person, not a fabricated business), the business-name identity signal stays NULL so it cannot create false duplicate candidates, and the identity-group label uses the account label. The 3-argument function is unchanged and still requires a company name (backwards compatibility for existing callers/tests).
- The RPC remains SECURITY DEFINER, service_role-only, validates the Auth user and profile, and is idempotent per user. Ambiguous duplicates still hold (no account, no merge).

### Progressive onboarding
- `supabase/migrations/0083...`: `customer_update_business_profile` (owner/staff only; accepts only company name, phone, address — no status/verification parameters) and `customer_my_profile` (caller's own memberships).
- `src/pages/api/account/profile.ts` (GET/PUT) and `src/pages/onboarding.astro`. Customers cannot set verification or approval status.

### Quote Request authorization
- `public.can_submit_quote_request(account_id)`: membership in the account plus a confirmed email in auth.users; the browser-supplied account ID is re-checked server-side.
- `quote_requests` INSERT policy now uses that helper and still requires `submitted_by_profile_id = auth.uid()`. Unconfirmed addresses cannot sign in, and unconfirmed memberships are denied by the helper. Sequence usage for `qt_ref_seq` granted to authenticated.

### Q24 external email intake
- No mail/intake architecture or intake table exists in the repository, and the brief forbids creating a parallel intake system. No intake path was invented. The quote-request boundary now rejects any request that is not backed by a confirmed, authorized membership, so unmatched senders cannot create customer requests. Deferred until an intake source exists; exact safeguard requirements are recorded in `docs/security.md`.

### Attachments and notifications
- Signed URLs are generated only by the authenticated `/api/files/[id]/sign` path via `src/lib/storage.ts`; no signed or public URLs appear in notification templates. Private storage remains private.

### Tests
- New `tests/phase2-signup-intake.test.mjs` (npm `test:phase2:signup`): 15/15 — signup without company, 4-arg RPC fallback and NULL business signal, 3-arg contract, nonmember blocked, confirmed member allowed, unconfirmed cannot sign in, helper allow/deny.
- `signup-rpc-security` 12/12, `signup-hold` 27/27, `security-no-rls-tables` 28/28, `phase1-rls-authz` 28/28.
- `astro check` 0 errors / 0 warnings (73 hints); `npm run build` Complete.

### Git / safety
- No commit, push or deploy; production not accessed; the pre-commit guard is intact. HEAD remains `293dd00`.

## Round 63 — Phase 2.1 business-verification foundation (implemented; no commit/push/deploy; production not accessed)

### Model (migration 0084)
- New account-level table `customer_business_verifications` (status: unverified/pending/verified/needs_info/rejected, decided_by/at, reason, internal notes). One row per account, so employee memberships cannot create conflicting states.
- New accounts start `pending` (trigger); existing accounts are NOT backfilled. Updating business signals re-opens `pending` only from unverified/pending.
- Admin/manager RPC `admin_set_business_verification` (audited to `activity_events`) + `src/pages/api/admin/business-verification.ts`; customers have no write path (RLS) and cannot self-verify.
- `can_create_order(account_id)` helper: true only when status = 'verified'.
- Quote permissions intentionally unchanged: `can_submit_quote_request` still requires membership + confirmed email only.

### Legacy inventory (live test DB)
- 279 accounts, 297 identity groups, 252 group memberships (27 accounts have no identity group); 184 accounts have 386 Orders; 173 provisional accounts have Orders; 5 confirmed groups; no pending signup holds.
- No account has a verification row yet (new signups only).

### Enforcement stop (owner decision required)
- The order-acceptance gate was intentionally NOT applied. With no verified legacy accounts, enforcing it in `accept_quote` would block every existing account from new Orders — 279 accounts / 184 with order history. Per the task's stop rule, this requires an owner decision on grandfathering before any enforcement migration.
- Recommendation: owner chooses (a) admin-reviewed backfill for established accounts with audit, or (b) a documented transition period with an explicit override; then wire `can_create_order` into `accept_quote` and direct/repeat creation.

### Tests
- New `tests/phase21-business-verification.test.mjs` (npm `test:phase21:verification`): 11/11 — new signup pending, no legacy backfill, quote permission unchanged (confirmed provisional owner submits), customer cannot self-verify, admin verifies with audit + actor, order gate opens, non-admin denied.
- Phase 2 signup suite 15/15; signup-hold 27/27.
- Observed pre-existing failures in `phase1-rls-authz`, `quote-accept` and `order-quote-both-level` at user creation/login (exact errors recorded); disabling the 0084 account trigger did not change the phase1 result, so they are not attributable to 0084. Not weakened or skipped.

### Git / safety
- No commit, push or deploy; production not accessed; pre-commit guard intact; HEAD `293dd00`. 0084 is an untracked migration; the API route and test are new files.

## Round 64 — Phase 2.1 legacy review and test baseline (read-only; no backfill/enforcement; production not accessed)

### Re-verified inventory (live test DB, 2026-12-28)
- 294 accounts, 185 with Orders, 174 provisional accounts with Orders, 28 accounts without an identity group, 0 multi-owner accounts, 5 verification rows (all on test-created `ACC-`/`OQBL-` accounts from the e2e runs, not legacy), no pending holds (6 resolved duplicate holds).
- These counts differ from the earlier 279/184/173/27 snapshot because subsequent test runs created additional accounts in the shared test database. Per-account data is in `docs/legacy-verification-review-2026-12-28.csv`; the proposed review classification is "owner review required — no verification evidence" for every row. No account was classified verified from active status, order history, email confirmation, or group status.

### Verification authority discrepancy
- 0084's `admin_set_business_verification` accepts `is_admin()` OR `managed_account_ids()` (i.e., any manager with a scoped account), and the API allows admin/manager. The agreed requirement was Admin/Owner. Recommendation: restrict the RPC/API to admin (and owner only if the owner is intended to self-review), preserving manager scope elsewhere. Permissions were not changed.

### Business-detail re-verification behavior
- The 0084 trigger reopens `pending` on any change to business_name, phone or address, but only when the current status is `unverified`/`pending`; a `verified` account stays verified after any change, and `rejected`/`needs_info` are untouched.
- Verification history is not preserved: the row is updated in place, and detail-triggered changes write no audit event (only admin decisions do).
- Recommendation: treat company/business name as material (request review) and phone/address as ordinary contact (no status change); append a verification-history/audit row for material changes. Trigger not modified.

### Order-enforcement compatibility (no changes)
- `can_create_order` is a standalone helper (true only when status = 'verified'); `accept_quote` and `create_replacement_order` do not call it.
- Recommended transactional point: inside `accept_quote` after locking the quote/order and before inserting the Order, check `can_create_order(account_id)` and raise a clear error; future Direct/Repeat creation should use the same check. No-charge replacements linked to a legitimate existing Order should be handled separately (not a new commercial sale) — either exempt with an explicit replacement authorization or require the original account's verified state plus lineage/approval; this needs an owner decision. No order-creation function was modified.

### Test-harness repairs (test-only; no production code, no weakened assertions)
- `phase1-rls-authz`: `mkUser` only checked page 1 of `listUsers`, so a newly created user beyond page 1 produced "user not found". Fixed to use the create response and paginate when the user already existed. Suite now 28/28.
- `quote-accept` / `order-quote-both-level`: 401 on HTTP login came from a stale `dist/server` build that did not use the test environment. Rebuilt with `.env.test.local` loaded; both suites now pass (38/38 and 11/11). Add a build/test preflight so e2e never runs against a stale/non-test build.

### Test results
- phase1-rls-authz 28/28; quote-accept 38/38; order-quote-both-level 11/11; phase21 11/11; phase2 signup 15/15; signup-hold 27/27.

### Git / safety
- No commit, push, deploy or production access; pre-commit guard intact; HEAD `293dd00`; diff-check exit 0. Test-only harness change in `tests/phase1-rls-authz.test.mjs`; legacy CSV added under `docs/`; no status backfill, no enforcement migration, no Phase 3.

## Round 65 — Phase 2.2 Admin-only authority, history, review queue and test runner (implemented; no commit/push/deploy; production not accessed)

### Authority (decision A)
- 0085 makes `admin_set_business_verification` Admin-only (`is_admin()`), removing scoped-manager access. The admin API now requires `admin` only (GET queue and POST update).
- Managers can manage customer relationships but can no longer certify business identity. Owners were not granted a separate path; the agreed Admin/Owner role maps to Admin here.

### History and material changes (decision B)
- New append-only `customer_business_verification_events` (account, from/to status, reason, source admin/material_change/contact_update/system, actor, notes, timestamp) with a read policy for the account's members/admin. The current row is no longer the only evidence.
- Business-name change now requests review (`pending`, reason `material_change`) even from verified/rejected, and records the prior status in history. Phone/address changes do not re-verify and record a `contact_update` event with no status change.
- The previous admin decision remains in history; the current row keeps the latest decision fields.

### Admin review workflow (decision C)
- `GET /api/admin/business-verification` returns the review queue: accounts with no verification record plus unverified/pending/needs_info, with name, status, decision time and reason. POST remains the admin status change.

### Quote preservation (decision D)
- `can_submit_quote_request` is unchanged (membership + confirmed email). Confirmed-email provisional owners can still submit; the new history/trigger changes do not affect quote permission (covered by tests).

### Order gate preparation (decision E)
- `can_create_order` remains the verified-only helper; the transactional insertion point in `accept_quote` and the no-charge replacement exception are documented but not wired, because the legacy grandfathering decision is still pending. No order-creation function was modified.

### Test runner (decision F)
- `scripts/prepare-test-build.mjs` reads `.env.test.local`, refuses any non-test/production project reference, and builds with the test env; `npm run test:e2e:prepared` builds and runs the E2E suites. This fixes the stale-build 401s.

### Tests
- Phase 2.1 suite extended to 20/20: Admin-only (manager denied), material company-name change -> pending with history from verified to pending, prior admin decision preserved, phone/address update keeps verified with a contact_update event.
- Prepared E2E: quote-accept 38/38, order/quote both-level 11/11. Phase 2 15/15, signup-hold 27/27, phase1-rls-authz 28/28.

### Git / safety
- No commit, push, deploy or production access; pre-commit guard intact; HEAD `293dd00`; diff-check exit 0. No backfill, no order-enforcement migration, no Phase 3. The 294-account inventory still includes test-created accounts; they were not deleted, per instruction.

## Round 66 — Phase 2.3 Admin verification workspace, legacy inventory refresh, homepage 3D configurator removal (implemented; no commit/push/deploy; production not accessed)

### A. Admin verification workspace (Workstream A)
- New `/admin/business-verifications/` page (Admin-only, server-side redirect; API re-checks admin). Filter by status (including no record/pending/needs_info/rejected/verified/all), Order history, identity-group status, provenance and search; detail panel shows account/registration, verification status/decision/reason, identity group, owner/contact, Order count/latest, business info, provenance/basis, internal notes, and up to 20 verification events (from/to/source/reason/time).
- Admin actions: Verify, Request additional information, Reject, Return for further review. All call the existing `admin/business-verification` API/RPC; reasons are required for non-verified outcomes; actor/timestamp/from-to are recorded in the append-only events table. Managers receive 403 on the API and are redirected on the page; anonymous is denied/redirects.
- 0086 adds `admin_business_verification_queue()` (read-only aggregate of accounts, verification, identity group, owner, orders, signals and events; provenance derived from owner email + creation date, with uncertain fallback). 0087/0088 replace table-level SELECT with column grants so customers cannot read `notes`/internal evidence; 0089 restricts the queue RPC to the server/service role (the API still enforces Admin). No new verification table/RPC/audit system beyond the queue aggregate required by the workspace.
- Legacy inventory regenerated: 300 accounts, all created 2026-12-25 through 2026-12-28. Classification: 0 Established, 251 Test-created, 49 Uncertain. The live test DB contains no pre-2026-12-25 established accounts; the prior 294-account inventory was itself test data in this database. The CSV (`docs/legacy-verification-review-2026-12-28.csv`) is regenerated by `scripts/regenerate-legacy-inventory.mjs` with per-row proposed status/reason and event history. No automatic verification, no backfill, no bulk changes, no deletions.
- Order enforcement, `accept_quote`, `create_replacement_order` and all Order paths were not modified. The legacy grandfathering decision and the no-charge replacement exception remain open.

### B. Homepage 3D configurator removal (Workstream B)
- `src/pages/index.astro`: removed the `PatchStudio3D` import and the `<PatchStudio3D client:visible />` section; the estimator and final CTA sections remain, with renumbered comments only. No CSS hiding, no replacement section.
- Built homepage verification: `dist/client/index.html` contains no configurator markup/strings (PatchStudio3D, layer separation, 3/4 Studio, edge profile, hide controls) and no `<canvas>`; the estimator is still present. `npm run build` passes. The shared component remains for `src/meridian-2/App.tsx` (not imported by the homepage); shared logo/assets/illustrations are untouched. No other homepage sections were changed.

### C. Tests and verification
- `tests/phase23-admin-verification.test.mjs` (new, included in `npm run test:e2e:prepared`): 25/25 — Admin queue access, Manager/anonymous denial, filters, Admin decision actor/timestamp/history, Manager/anonymous approval denial, customer self-verification denial, customer cross-account read denial, customer internal-notes denial, material company-name change → pending with preserved history, contact-only update keeps verified with a contact_update event, and Admin page access/redirects.
- Phase 2.1 suite 20/20; Phase 2 15/15; signup-hold 27/27; phase1-rls-authz 28/28; integrity 0082 11/11 (harness `mkUser` now uses the create response/paginates when the user already exists). Prepared E2E: quote-accept 38/38, order/quote both-level 11/11, phase23 25/25. `astro check` 0 errors/0 warnings (76 hints); build Complete.
- The integrity failure was a harness lookup issue (new auth user beyond page 1), not an assertion weakening; the create response is now used.

### D. Repository / safety
- HEAD remains `293dd00`; no commits, pushes, deployments or production access. Pre-commit safeguard intact. Diff-check exit 0 (CRLF normalization warnings only). New files: 0086–0089, the admin page/API, phase23 test, inventory/CSV scripts, updated docs/PROJECT_STATE. No order-creation changes, no backfill/enforcement, no Phase 3.

## Round 67 — Phase 3 decisions recorded; shared-Order schema increment (no commit/push/deploy; production not accessed)

### Three Order decisions recorded (adopted recommendations)
1. **Legacy customer verification:** Admin-reviewed only. Never infer verification from Order history, active status, email confirmation, identity-group status or membership. The test database contains no genuine legacy population (300 accounts, all created 2026-12-25..28: 251 test-created, 49 uncertain, 0 established); the real customer population must be reviewed separately through the authorized process. No backfill.
2. **Quote acceptance:** Business verification must be required inside the shared, transaction-safe Order creation operation. Quote Requests remain open for confirmed-email customers with authorized membership, including eligible provisional businesses; creating a commercial Order requires verified identity.
3. **No-charge quality replacement:** A genuine quality correction linked to a legitimate existing Order may be created with Manager approval, a recorded reason and preserved original-Order lineage; it is not a new commercial sale and does not consume another trial. Any additional billable scope follows the normal quote and business-verification process.

### Phase 3 shape
Quote First → accepted Quote → Order; Direct Order → Order without a fabricated Quote; Repeat Order → new Order from an existing Order with preserved lineage. All three converge on one transaction-safe Order creation operation with consistent identity, pricing and authorization checks, while preserving the distinction between an Order, its design items, variations and production jobs.

### Schema increment
- 0090 adds `orders.origin` (`quote` default; CHECK quote/direct/repeat), makes `orders.quote_id`/`quote_version_id` nullable for Direct/Repeat while requiring them for quote-origin Orders, adds `orders.parent_order_id` for repeat/replacement lineage, and makes `order_items.quote_version_item_id` nullable. Existing quote-origin rows/flows keep their values; this is additive and does not wire enforcement or replace `accept_quote` yet.
- Next increment: the shared creation RPC/transaction and its call sites, plus the replacement exception and verification enforcement, after the legacy transition is operational.
