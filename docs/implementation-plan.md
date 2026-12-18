# Meridian Stitchworks — Implementation Plan

**Objective:** Deliver one integrated, secure platform inside the existing app, with a reliable quote → customer acceptance → order → production → delivery journey and complete role-specific workspaces.

**Delivery rule:** Build end-to-end vertical slices. No mock dashboards, disconnected frontend, duplicate workflows or unnecessary documentation.
**Specs for this plan:** [platform-spec.md](platform-spec.md) (surfaces, access model, requirements) and [production-workflow.md](production-workflow.md) (Digitizer workflow). Their requirements are folded into the phases below.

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
- Settled: turnaround is quoted per request (digitizing typically under 24 hours) in **business hours**; business time zone is US Central; customer quotes and orders are in USD; patches are outsourced to a manufacturing partner (one per order, can vary, not paid through the platform, cost recorded in PKR and visible to Admin only); Managers price quotes in USD and the client user is notified for final approval; patches receive mandatory Meridian QC before dispatch with a separate shipping line that can be set "On us" by Owner or Manager; free trial is a Digitizing-only pricing mode — the first design of a new account is free by default, a Manager or Admin may also mark a Digitizing line free after talking with the client user, and there is one free trial per account with account deduplication to prevent extra-account claims. Q11/Q14/Q15/Q6 are settled; Q12 (optional partner sample) stays at its default.

**Exit gate:** Existing code map, agreed scope and unresolved commercial decisions listed explicitly; every business concept has one named source of truth; duplicate/legacy paths have an explicit consolidation plan without blocking safe foundation work.

## Phase 1 — Shared foundation and security

- Integrate Supabase SSR/auth into the existing Astro Node app; keep public website rendering/SEO intact.
- Create local/staging configuration, environment validation and migration process.
- Implement profiles, trusted system roles, customer accounts/memberships, staff profiles and skills.
- Implement signup, email confirmation, login/logout, password reset and server-side route protection.
- Implement account deduplication and one-free-trial-per-account enforcement: detect duplicate company/contact signups, flag or reject attempts to unlock a second trial, and store a trial-used marker on the customer account.
- Establish RLS baseline, private Storage policy design and controlled initial Admin provisioning.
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
- Build manual quote editor: line items or a flat project price in USD, a per-line pricing mode dropdown (Priced, or Free trial for Digitizing lines only; settable only by Manager or Admin), optional discount/fees/shipping/tax, turnaround, terms and expiry. Free trial is allowed only when the account has not used its one trial, and the first design of a new account defaults to free for Digitizing lines.
- Show the Manager whether the client has had a free trial before (advisory), and track free-trial-to-paid conversion. The Manager sees a warning when a client has already used a trial and cannot grant a second trial.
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
- Support job types for digitizing, vector artwork and patch work.
- Add dependencies where work must occur in sequence (e.g. vector preparation before patch proof/production); avoid unnecessary dependencies when work can run in parallel.
- Add priority, deadline, instructions, required input/output files and status.
- Match active staff skills and workload; assign/reassign and preserve history.
- Add Manager production board and overdue/review queues, scoped to assigned clients.
- Define required deliverable slots per job (pre-filled from the order item's requested formats), job due time, priority and estimated effort.
- Manager clarification inbox for Digitizer questions.
- Show Digitizer name, skills, availability and workload to Managers for assignment, without exposing other clients' work.
- Carry the accepted quote line turnaround onto order items and prefill job due times from it, with logged manual overrides.

**Exit gate:** Manager can plan and assign multi-job orders to qualified specialists without losing job/assignment history or exposing quotes.

## Phase 6 — Production role surfaces

- Build shared Production shell and dedicated Digitizer, Vector Artist and Patch Production views.
- Each employee sees My Jobs, job details, required specs, permitted input files, instructions, due dates and revision requests.
- Implement assigned → in progress → submitted for review transitions.
- Upload immutable work-file versions, proofs and completion submissions.
- Staff cannot change customer quote/order financial data, assign jobs or approve their own final work.
- My Queue (due-time ordered, rush and revisions flagged, "Next up"), Job Packet (one screen with specs, files, instructions, deliverables and dependencies) and downloadable packet bundle.
- Submit Work with required deliverable slots, server-side file-type validation, auto-naming and a blocking self-QA checklist.
- Ask a question (internal clarification to the Manager; Blocked state pauses the due-time clock). No Digitizer-to-customer channel.
- Structured revision requests with reason codes; returns go to the same Digitizer.
- Patch proof gate data model (proofs, proof decisions) ready for Phase 7.
- Patch prep jobs only for Digitizers (`patch_prep` skill); no partner information in any Production view.

**Exit gate:** Each specialist can complete and submit only authorized assigned jobs with versioned files and correct permissions.

## Phase 7 — Manager review, delivery and full Admin surface

- Manager reviews submissions, approves or requests a revision with instructions.
- Only approved customer deliverables become downloadable in the Customer Portal.
- Add separate customer messages and internal job comments.
- Add customer-safe order progress and completion history.
- Complete Admin workspace: staff/user lifecycle, roles/capabilities, skills, service form options, approved configuration, business oversight, reports and audit.
- Admin can view all operational records but sensitive actions are logged.
- Admin overview across all clients, Managers, Digitizers and the three categories; assignment history; audit and security event viewer.
- Customer proof gate for Patches (approve or request changes before production); optional gate for Digitizing sew-out, off by default and controlled by Admin.
- Customer change request on delivered work, linked to the order item.
- Outsourced patch flow in the Manager workspace (platform-spec.md §7.5): partner directory (Admin-managed), partner order per patch item, handoff pack generator, send/confirm/ship tracking, receiving and quality check, dispatch with customer-safe tracking, partner cost in PKR in an Admin-only table, and "partner-manufactured" labelling in the portal.

**Exit gate:** Full customer-to-production delivery works; every role has its dedicated surface; Admin can manage people/access without bypassing audit.

## Phase 8 — Integration, security and release verification

- Run public-site SEO, route, accessibility and build checks.
- Test all quote form categories, file uploads and persistence.
- Test quote versioning, manual pricing, acceptance, idempotent order conversion and job creation.
- Test assignments, dependencies, production submissions, revisions, review and delivery.
- Run database RLS, API authorization and Storage tests, including cross-customer and cross-role denials, cross-surface denials, and Manager client-scope denials (security.md §9).
- Run the production-workflow tests in production-workflow.md §11.
- Test duplicate submissions, concurrent actions, email failures, removed assignments, disabled users and file version preservation.
- Confirm backup/restore, environment separation, secret handling and logs.
- Produce a factual report of verified functionality, failed tests and remaining blockers.

**Exit gate:** End-to-end acceptance path and security denial tests pass in staging. Production deployment/migrations require separate approval.

## Single-source-of-truth acceptance checks

- Submit the same request twice through retries and confirm one canonical request per idempotency key.
- Confirm the public quote form, authenticated portal and any existing estimator all create requests through the same server/domain operation.
- Confirm category fields, allowed options and validation rules come from the shared contract and are revalidated by the server.
- Confirm one sent quote version is the only commercial offer presented for that version; revisions create a new immutable version.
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
8. Manager creates production jobs and assigns qualified Digitizer, Vector Artist or Patch Production staff.
9. Employees submit versioned work; Manager reviews, approves or requests revisions.
10. Customer sees accurate progress and securely downloads approved deliverables.
11. Admin manages users, permissions and platform oversight.
12. Automated tests prove every role can perform allowed actions and is denied unauthorized records/files/actions.

## Local-agent rules

- Read AGENTS.md and all planning docs (architecture.md, security.md, this plan, platform-spec.md and production-workflow.md) before implementation.
- Inspect current code and working tree before every phase; preserve unrelated changes.
- Do not invent business prices, turnaround promises, patch MOQs or unsupported service options.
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
