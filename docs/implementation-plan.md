# Meridian Stitchworks — Implementation Plan

**Objective:** Deliver one integrated, secure platform inside the existing app, with a reliable quote → customer acceptance → order → production → delivery journey and complete role-specific workspaces.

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
- Confirm business decisions: whether customers can have multiple company members; who counts as Support/Quote Staff; quote terms (currency is settled: USD for customers); file limits; patch shipping fields; who may approve delivery.
- Confirm the Supabase project/environment and credentials owner. Do not change production.
- Settled: turnaround is quoted separately on each quote line after artwork review; digitizing is typically under 24 hours but this is not a promise, and all turnaround/reminder calculations use **business hours** on the Admin-configured US Central (`America/Chicago`) calendar with UTC storage; customer quote/order/shipping amounts are USD; patches are outsourced with one partner per confirmed Patch order (partner may vary between orders), partner payments remain outside the platform, partner cost is PKR and Admin/Owner-only; mandatory receiving and QC at Meridian precede customer dispatch; shipping is a separate USD quote line that Manager or Admin/Owner may mark **On us** ($0.00 customer charge, never charged again); Manager sends the immutable quote version directly to the client for final approval with no second internal approval; Free trial is Digitizing-only, the first eligible design gets one automatic welcome trial per verified business identity, and Manager/Admin may issue a separately audited discretionary free Digitizing line after discussing it with the client. Duplicate accounts do not reset the automatic welcome entitlement; potential duplicates receive transparent, Admin-reviewed identity resolution. Q11/Q14/Q15/Q6 are settled; Q12 (optional partner sample) remains optional. Q16 (duplicate-identity match rule) must be settled before the welcome-trial entitlement is released. Q17 and Q18 have proposed defaults in platform-spec.md §10.

**Exit gate:** Existing code map, agreed scope and unresolved commercial decisions listed explicitly; every business concept has one named source of truth; duplicate/legacy paths have an explicit consolidation plan without blocking safe foundation work.

## Phase 1 — Shared foundation and security

- Integrate Supabase SSR/auth into the existing Astro Node app; keep public website rendering/SEO intact.
- Create local/staging configuration, environment validation and migration process.
- Implement profiles, trusted system roles, customer accounts/memberships, staff profiles and skills.
- Implement signup, email confirmation, login/logout, password reset and server-side route protection.
- Implement transparent customer-identity grouping for welcome-trial eligibility. Use verified business/contact signals (business/legal name, work email/domain, phone, billing/shipping address), avoid relying on a single shared value or hidden device fingerprinting, and route uncertain duplicate matches to Admin review. A confirmed identity group shares one automatic welcome-trial entitlement across accounts. Q16 decides the exact match rule and whether a match links accounts immediately or only after Admin confirms it; settle it before release. Keep discretionary Manager/Admin grants separate, reasoned and audited.
- Establish RLS baseline, private Storage policy design and controlled initial Admin provisioning.
- Any SECURITY DEFINER helper must meet security.md §5: placed in a non-exposed schema, safe `search_path`, `auth.uid()` validated, default PUBLIC execution revoked, narrow grants and tests.
- Build shared authenticated app layout, navigation and authorization helpers.
- Add `identity_kind` (`customer` or `staff`) and realm routing so each surface (`/portal/`, `/production/`, `/manager/`, `/admin/`) accepts only its own role and identity kind.
- Implement `manager_client_assignments` (primary/cover, status, audit fields), the Admin client-assignment screen and the Admin Unassigned clients queue. Manager RLS checks an active assignment on every customer-owned table.

**Exit gate:** Auth works; public signup cannot create internal roles; customer/company isolation and staff access tests pass; cross-realm denials pass; a Manager cannot see any client not assigned to them, and ending an assignment removes access immediately.

## Phase 2 — Category-specific Quote Request journey

- Connect public service CTAs to one quote entry route; use “Request a Quote” as the primary label. Any existing “Place an Order” CTA must route to this same flow and must not create an Order directly.
- Build the three-way category selector: Digitizing, Vector Artwork, Patches. Printing/DTF/DTG artwork tasks remain options within Vector Artwork, not a fourth top-level category in MVP.
- Require signup/sign-in before final submission; preserve the selected category, entered answers and pending uploads across the authentication step. Derive customer/account identity from the verified server session.
- Implement the conditional category-specific forms and shared contact/artwork/deadline fields defined in architecture.md. Support one or more design items within a single category request, with each design's specifications and attachments kept distinct; do not mix categories in one request.
- Keep forms progressive: show only relevant fields, support “Not sure”, preserve compatible answers/files when switching categories, validate inline and on server.
- Implement private multi-file upload and versioned metadata.
- Persist quote requests, specifications and activity events. Do not create orders at this stage.
- Provide request reference and clear submitted confirmation.
- Make existing QuoteForm and homepage estimator submit through the same backend; retire competing in-memory/email-only data paths after migration.
- Send internal notification after durable save; notification failure must not lose the request.

**Exit gate:** Real customer can submit all three categories; details/files persist and reappear; no final price is displayed or invented; request appears in Manager/Support inbox.

## Phase 3 — Customer and Support/Manager quote surfaces

- Customer Portal: overview, quote requests, request details, additional information/files, received quote, accept/decline/clarification, notifications and account profile.
- Manager/Support: quote inbox, filtering, request details, missing-information workflow, call/email contact log and follow-up, all scoped to Admin-assigned clients.
- Add quote-management capability and enforce it for staff who set/send commercial prices.
- Build the manual USD quote editor with immutable line items/versions, per-line turnaround, terms and expiry. The price dropdown offers Priced or Free trial only on Digitizing service lines and only to a Manager with quote capability or Admin/Owner. The first eligible Digitizing design receives the automatic welcome trial; other designs are priced unless an authorized Manager/Admin explicitly grants a discretionary trial after discussion and records the reason. Vector, Patch and shipping lines cannot be Free trial.
- Add a separate USD shipping line. Manager or Admin/Owner can select a charge or **On us**; On us persists a $0.00 customer charge in the quote version and accepted order snapshot, with no duplicate fulfilment charge.
- Show Managers prior welcome/discretionary trial history and an advisory warning; the warning does not block a Manager/Admin discretionary override after discussion, but every override requires a reason and audit record. Track free-trial-to-paid conversion from canonical quote/order records.
- Support sends a versioned quote; sent versions are immutable; updates create new versions.
- Customer receives notification and can accept/decline/request clarification on the exact version.

**Exit gate:** Customer request → support review/contact → manually priced quote → customer action works end-to-end with exact ownership and immutable versions.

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
- Show each Designer's Active/Inactive login-state badge to both Leaders and Managers in their authorized Designer views as an informational signal only; it must not gate assignment. Active means the Designer has a valid authenticated session; Inactive means no valid authenticated session. Derive it from authentication/session state without `last_seen_at`, heartbeat or timer. Implement only the settled account, role, skill and client/job-scope checks initially; apply availability/capacity rules and decide Admin visibility only after the remaining Q19 items are confirmed. Before this phase, reconcile the trusted role model and add a forward-only migration for the `leader` grant/role if the final model requires it; migration 0002 does not seed `leader`.
- Add the Manager production board and overdue/review queues, scoped to assigned clients, plus Leader queues for jobs delegated to them.
- Define required deliverable slots per job (pre-filled from the order item's requested formats), job due time, priority and estimated effort.
- Route Designer questions through the Leader to the Manager; keep Manager customer communication distinct from internal production clarifications.
- Show Leaders the skills, work availability and workload needed to coordinate Designers from the shared pool. Show Managers the Designer Active/Inactive login-state badges, Leader assignments and operational workload in their authorized views; neither role may see other Managers’ clients.
- Carry each accepted quote line's turnaround onto its matching order item and prefill linked job due times using the US Central business calendar; store timestamps in UTC and log all manual overrides with a reason.

**Exit gate:** Manager can plan multi-job orders and assign each job to a qualified Leader; each Leader can select from the shared Designer list and assign or coordinate a qualified Designer without losing either assignment history or exposing quotes. The login-state badge is visible to both Leaders and Managers, is informational only, and adds no assignment gate (platform-spec.md Q19); Admin visibility remains open. Do not claim the remaining availability/capacity and Support-authority rules are settled.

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

**Exit gate:** Each specialist can complete and submit only authorized assigned jobs with versioned files and correct permissions.

## Phase 7 — Manager review, delivery and full Admin surface

- Leader performs first completeness check. Manager retains final review/approval for assigned clients and may approve or request a revision with instructions.
- Only approved customer deliverables become downloadable in the Customer Portal.
- Add separate customer messages and internal job comments.
- Add customer-safe order progress, completion history and customer notifications for every meaningful customer-visible lifecycle milestone and every action required from the customer. Keep purely internal production steps internal; notify the assigned Manager and Admin/Owner when their queues, approvals, exceptions or oversight require action.
- Complete Admin workspace: staff/user lifecycle, roles/capabilities, skills, service form options, approved configuration, business oversight, reports and audit.
- Admin can view all operational records but sensitive actions are logged.
- Admin overview across all clients, Managers, Designers and the three categories; assignment history; audit and security event viewer.
- Duplicate-identity review: link or keep separate, with a reason and an audit event.
- Customer proof gate for Patches (approve or request changes before production); optional gate for Digitizing sew-out, off by default and controlled by Admin.
- Customer change request on delivered work, linked to the order item.
- Outsourced patch flow in the Manager workspace (platform-spec.md §7.5): partner directory (Admin-managed), one partner order per confirmed Patch order, consolidated handoff pack generator, send/confirm/ship tracking, receiving and quality check, dispatch with customer-safe tracking, partner cost in PKR in an Admin-only table, and "partner-manufactured" labelling in the portal.

**Exit gate:** Full customer-to-production delivery works; every role has its dedicated surface; Admin can manage people/access without bypassing audit.

## Phase 8 — Integration, security and release verification

- Run public-site SEO, route, accessibility and build checks.
- Test all quote form categories, file uploads and persistence.
- Test immutable quote versioning, USD service/shipping lines, `On us` shipping, Digitizing-only Free trial rules (automatic entitlement, duplicate identity handling and audited discretionary override), business-hours turnaround and reminders, acceptance, idempotent order conversion and job creation.
- Test assignments, dependencies, production submissions, revisions, review and delivery.
- Run database RLS, API authorization and Storage tests, including cross-customer and cross-role denials, cross-surface denials, and Manager client-scope denials (security.md §9).
- Run the production-workflow tests in production-workflow.md §11.
- Test duplicate submissions and identity groups, concurrent actions, notification/email failures and retries, customer milestone coverage, removed assignments, disabled users, partner cost isolation, Manager client scoping, no duplicate shipping charge and file-version preservation.
- Confirm backup/restore, environment separation, secret handling and logs.
- Produce a factual report of verified functionality, failed tests and remaining blockers.

**Exit gate:** End-to-end acceptance path and security denial tests pass in staging. Production deployment/migrations require separate approval.

## Single-source-of-truth acceptance checks

- Submit the same request twice through retries and confirm one canonical request per idempotency key.
- Confirm the public quote form, authenticated portal and any existing estimator all create requests through the same server/domain operation.
- Confirm category fields, allowed options and validation rules come from the shared contract and are revalidated by the server.
- Confirm one sent quote version is the only commercial offer presented for that version; revisions create a new immutable version.
- Confirm each confirmed Patch order has exactly one selected partner order covering all its approved design items, with a consolidated handoff pack that excludes customer identity and price; another Patch order may select a different partner.
- Confirm concurrent acceptance/retry creates one order linked to exactly one accepted quote version.
- Confirm every workspace displays status and counts from the same canonical records; no local-only status change survives refresh or disagrees with another workspace.
- Confirm assignments, file versions and activity are recorded once and shared across authorized workspaces.
- Confirm notifications can be retried without duplicating or altering the request, quote, order or job.
- Search the codebase for duplicate status enums, quote submission handlers, price calculations and order-creation paths; document why any intentional adapter exists and prove it delegates to the canonical service.

**Exit gate:** There is one authoritative business record and one validated write path for each action. All workspaces show consistent data, including after refresh, retry, failure and concurrent actions.

## End-to-end acceptance path

1. Customer clicks a service CTA, signs up/signs in and returns to the selected category.
2. Customer completes the Digitizing, Vector or Patches form and uploads artwork.
3. A persistent Quote Request is created, with no customer-set price and no premature Order.
4. Admin assigns the client to a Manager if none is assigned yet; the assigned Support/Manager reviews the request, records a call/clarification and requests missing information if needed.
5. Authorized support enters a manual price and sends a quote version with terms and turnaround.
6. Customer views and accepts the exact version.
7. One official Order is created.
8. Manager creates production jobs and assigns each job to a Leader; the Leader assigns or coordinates the named Designer with the appropriate `digitizing`, `vector_art` or `patch_prep` skill. The Leader checks completeness, and the Manager retains final operational review/approval. The Manager separately runs outsourced patch procurement and fulfilment.
9. Designers submit versioned work; the Leader performs the first completeness check and the Manager retains final review/approval for assigned clients.
10. Customer sees accurate progress and securely downloads approved deliverables.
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
