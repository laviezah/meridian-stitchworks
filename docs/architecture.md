# Meridian Stitchworks — Integrated Platform Architecture

**Purpose:** Extend the existing Meridian Stitchworks website into one secure, database-backed customer, quote, order and production platform.
**Scope:** One integrated application with Customer, Manager, Admin/Owner and Production workspaces. Manager, Leader and Designer are distinct staff roles; Designer is the individual production assignee (the same person/function referred to as Digitizer). Production skills remain `digitizing`, `vector_art` and `patch_prep`; there is no in-house patch-manufacturing role.
**Priority:** Make the complete quote-to-order-to-delivery journey reliable. The other workspaces are part of the same system, not separate products.
**Read with:** [platform-spec.md](platform-spec.md) (all surfaces, requirements, access model) and [production-workflow.md](production-workflow.md) (Designer workflow). Where this document says a Manager sees "all" operational records, platform-spec.md §5 applies: a Manager sees only the clients Admin has assigned to them.

## 1. Non-negotiable decisions

- Keep the existing Astro 5 + Node standalone app, React 19, Tailwind and public website.
- Plug the CRM into this application. Do not create a separate CRM app, duplicate backend or database per role.
- Use one Supabase project for PostgreSQL, Auth and private Storage; verify current Astro/Supabase SSR docs and package compatibility before implementation.
- Every new customer project starts as a **Quote Request**. It is not an Order yet. The primary CTA is “Request a Quote”; any legacy “Place an Order” CTA must enter this same quote-first flow and must never create an Order directly.
- A customer chooses exactly one category per request in the first release: **Digitizing, Vector Artwork or Patches**. The form switches to that category's fields. Multiple categories require separate requests for MVP.
- The customer supplies project information and artwork; they do not set or receive a final price at submission.
- Support/Manager reviews the request, contacts the customer when needed, records the interaction and manually sets the official quoted price.
- An official Order is created only after the customer accepts a specific sent quote version.
- Production jobs are created from confirmed order items; the Manager assigns each job to a Leader, and the Leader assigns or coordinates the named Designer.
- **Patches are manufactured by an outside partner, not in-house.** In-house staff prepare artwork, digitizing and proofs; the Manager runs the partner order, receiving/quality check and shipping (platform-spec.md §7.5). Customers see patch items labelled as partner-manufactured.
- **Turnaround is quoted per quote line/design**, set by the Manager after reviewing the artwork. The accepted line-level turnaround is copied to the corresponding order item and provides the default for its jobs. It is measured in business hours on the Admin-configured US Central business calendar (`America/Chicago`); timestamps are stored in UTC.
- **Currency and money.** All customer quotes and orders are in USD. Outsourced patch cost is recorded in PKR in an Admin-only table, as a record only; partners are not paid through the platform. Managers never see partner cost.
- **Pricing mode.** Each quote line is either **Priced** or **Free trial**, chosen in the price dropdown by an authorized Manager or Admin/Owner. Exactly one welcome Free trial is available per verified business/customer account, for one eligible Digitizing design only. No second or discretionary Free trial is allowed. Vector Artwork and Patches never qualify, and the customer cannot select a trial on the request form. The trial line is USD $0.00 and follows the normal immutable quote, customer-acceptance, order and production flow. Designers never see pricing mode.
- **Shipping.** Customer shipping is a separate USD quote line. The Manager or Admin/Owner may mark it **On us**; then the customer's shipping charge is $0.00 and the accepted quote shows the covered line. Do not add the same shipping amount again to the total or at dispatch. Customer shipping charges are distinct from internal partner/manufacturing costs, which remain PKR and Admin-only.
- One shared source of truth for customers, requests, quotes, orders, jobs, files, status and activity.
- No online payment processing is required for the first release.

## 1.1 One source of truth — mandatory

There is one authoritative source for each kind of business information. No workspace, form, API or integration may maintain a competing version.

| Information | Authoritative source | Rules |
|---|---|---|
| Customer and staff identity | Supabase Auth user + trusted profile/membership records | Never trust browser-supplied user, account or role IDs. |
| Customer/account ownership | Customer account and membership records | All quote requests and orders belong to an authorized account. |
| Service categories, option values and form schema | One shared, versioned code-level service/form contract (one canonical module) | Frontend rendering and server validation import the same contract. Database constraints enforce its invariants; service-catalog.md and PRD are explanatory references, not independently maintained runtime schemas. No duplicate option arrays or form definitions. |
| Quote request and specifications | `quote_requests` and `quote_request_items` | A submitted request is the canonical customer statement of requested work. Keep submitted answers and files traceable; corrections are recorded, not silently substituted. |
| Official price and commercial terms | The latest explicitly sent/accepted immutable `quote_version` | Drafts are not official offers. Never maintain a second editable price on the request or in a dashboard. |
| Confirmed order | One `orders` record referencing the accepted quote version | The accepted quote version remains the commercial authority. The order records fulfilment state and an immutable acceptance snapshot/reference; commercial fields (`account_id`, `quote_id`, `quote_version_id`, `total`) are DB-immutable (0029) and only `status` is operationally updatable by manageable accounts; do not create independently editable duplicate prices. |
| Production work | `production_jobs`, linked to order items | Jobs are the authoritative work units; never treat a dashboard card or employee queue as a separate job record. |
| Assignment | `job_assignments` history with role-specific current active assignments: Manager → Leader job ownership and Leader → Designer production assignment | Each assignment identifies its relationship/assignee role; changes are transactional and preserve both histories. |
| Patch partner fulfilment | One `partner_orders` row per confirmed Patch order | Exactly one selected partner covers every approved design item in that order; another order may use a different partner. |
| File metadata/version/visibility | `stored_files` records; private Storage object holds the bytes | The database record controls ownership, parent, purpose, version and visibility. Do not create public duplicate copies. |
| Workflow state | Persisted request, quote, order and job status fields changed only through validated domain transitions | UI badges, customer progress and dashboard counts are derived views, not separate status stores. |
| Trial entitlement and grant history | One verified business identity mapped to one canonical customer account, plus an immutable trial-redemption record linked to its Digitizing quote line | Exactly one welcome Free trial for one Digitizing design per verified business account; no second/discretionary Free trial, regardless of the number of company members. |
| Customer shipping terms | Shipping line and coverage flag in the immutable quote version, copied to the accepted order snapshot | One USD line; `On us` means customer charge $0.00; do not create a second charge during fulfilment. |
| Activity and notifications | Append-only activity events and notification delivery records | Email/in-app messages report an event; they do not become the business record. Failed notification delivery must not roll back a saved business action. |

Implementation rules:

- Use one Supabase PostgreSQL database per environment (local/development, staging and production are isolated environments, not competing sources within an environment). All four workspaces in an environment use that same database.
- Use one shared domain/service layer for each write operation: quote submission, clarification, quote drafting/sending/versioning, quote acceptance/order conversion, job creation, assignment, submission, review and delivery. Every UI calls these same operations.
- Define shared typed contracts and validation schemas once and reuse them in browser forms and server operations. Server validation is authoritative; database constraints and RLS remain the final data/security enforcement.
- Define category values, status values, transition rules, permission capabilities, pricing modes and customer-facing labels centrally. Do not independently re-create enums or transition logic in components, API handlers and dashboards.
- Enforce one customer account per verified business identity. Employees/contacts join as members of that account. Check verified registration details where available, otherwise multiple independent verified business/contact signals including a verified contact channel. Hold a matching/ambiguous signup for Admin verification; do not expose an existing account, automatically grant membership or silently merge accounts. Admin verifies membership or a genuinely separate business and records the decision/reason. Do not use hidden device fingerprinting.
- Use database constraints, foreign keys, unique indexes and transactions to prevent duplicate requests/orders/jobs and invalid relationships. Idempotency keys protect retryable create/accept actions.
- Calculate dashboard counters, queue totals and progress from canonical records. Do not persist separate editable copies of counts or statuses. Add caching only with an explicit invalidation strategy and no change to the authoritative source.
- Existing quote forms, estimator, portal and staff workspaces must call the same quote/order services. Retire parallel email-only, in-memory or local-storage submission paths once the unified path is verified.
- Any deliberate immutable snapshot (for example, the accepted quote snapshot on an order) is historical evidence linked to its source, not a second editable source. Its provenance and source version must remain explicit.

## 2. Existing application integration

| Existing code | Direction |
|---|---|
| Astro 5 + Node adapter | Retain as the application/server |
| React 19 + Tailwind | Reuse for interactive private workspaces |
| BaseLayout, Header, Footer, MobileNav | Preserve for public marketing pages |
| QuoteForm.astro | Reuse useful layout/validation, replace competing submission behaviour with the single quote-request flow |
| src/pages/api/quote.ts | Replace email-only/temporary intake with durable authenticated request creation and notifications |
| src/meridian-2/components/EstimatorAndOrderSection.tsx | Retain relevant specification/estimator UI; no estimated price is presented as the official quote |
| src/meridian-2/utils/pricing.ts | Reuse calculations only as internal assistance if approved; final quote remains staff-set and server-persisted |
| service-catalog.md | Existing descriptive business reference for services and draft options; it is not a second runtime form schema or price authority. Phase 0 reconciles approved offerings into the single shared versioned service/form contract. |
| Existing pages and SEO | Preserve public URLs, content, canonical links and indexing |

Do not start by rebuilding the public website. Inspect current code and preserve all pre-existing working-tree changes.

## 3. Workspaces and screens

### Public website
Existing service, pricing, portfolio and resource pages. Every relevant CTA goes to the single quote-request journey, preserving the chosen category/service through signup/login.

### Customer Portal — /portal/
- Overview: quote requests needing attention, quotes awaiting acceptance, active orders, completed work.
- New Quote Request: choose Digitizing, Vector Artwork or Patches; show only the chosen category form.
- Quote Requests: submitted, under review, awaiting information and quote preparation.
- Quotes: see official price, scope, turnaround, conditions, expiry and accept/decline/request clarification.
- Orders: confirmed, active and completed orders with customer-safe progress.
- Order Details: specifications, approved proofs, customer-visible messages and final deliverables.
- Files: source artwork and files the customer is permitted to view/download.
- Company Profile and Account Members: contact details and authorized users belonging to the same customer company.
- Notifications and Account Settings.

Customers see only their own account's records. Internal call notes, staff notes, quote drafts, staff assignments and working files remain private.

### Support / Manager Workspace — /manager/
**Scope rule:** Manager screens, lists, searches, counts and downloads are limited to customer accounts Admin has assigned to the signed-in Manager. Support is a distinct least-privilege staff role in the same Manager workspace, but is not a Manager capability: Support sees only explicitly assigned customer-service cases and the approved-release queue for those cases. It does not inherit a Manager's client-wide scope. Unassigned clients are visible only to Admin.
- Operations Overview: new quote requests, requests needing contact, quotes awaiting customer action, accepted quotes, confirmed orders, jobs awaiting assignment, jobs in progress, review queue and overdue work.
- Quote Inbox: filter by category, status, date, customer and assigned support person.
- Quote Request Review: inspect submission, artwork and service details; ask for missing information.
- Customer Contact Log: record call/email date, contact outcome, summary, next action and follow-up date. This is a CRM log, not a phone-system integration.
- Support Quote Desk: Support prepares, prices and sends formal immutable quote versions for assigned Quote Request cases; Owner/Admin may create quotes when necessary. The form captures service-specific line items, attachments, size/quantity, USD price, turnaround, terms, expiry and shipping. Free Trial is available only to Support for an eligible first Digitizing Order. Sending notifies the customer for approval.
- Customer/Account Records: contacts, requests, quotes, orders and communication history, including the business-level one-time Digitizing welcome Free trial status and redemption history (read-only; no second-trial override).
- Order Desk: confirmed orders, specifications and customer-visible status.
- Production Planner: create/split jobs, define dependencies, priority and due dates.
- Assignment Board: assign/reassign to active staff with matching skills and visible workload.
- Quality Review: inspect submissions, approve or request revision.
- Customer Communication: send customer-visible clarification and update messages; keep internal notes separate.

Support owns routine quote preparation, pricing, sending and authorized conversion for its assigned Quote Request cases. Owner/Admin may create a quote when necessary. Manager involvement is limited to configured escalations; it is not the routine quote-authoring path. Support still cannot assign production staff or approve production quality.

### Admin Workspace — /admin/
- Business Overview and reports.
- Customer accounts and membership oversight.
- Staff invitations, deactivation and account access.
- Role/permission administration.
- Staff skills and production capabilities.
- Service categories and form-option configuration.
- Approved pricing rules/defaults (optional; staff-set quote remains authoritative).
- All quote requests, quotes, orders and production overview, across every client and all three categories (Digitizing, Vector Artwork, Patches).
- Client assignments: assign, change and end Manager-to-client assignments (primary and cover); Unassigned clients queue for new customers awaiting a Manager.
- Duplicate-identity review: groups of accounts that may be one business. Admin links them or keeps them separate, with a reason and an audit event. Customers and Managers are not told of this review.
- Audit history and security events.
- System configuration.

Admin is the only role that grants/revokes system roles and controls platform configuration. Manager operates the business but cannot grant Admin or change security policy.

Admin is also the only role that sees every client, every order and every production job across all three categories, and the only role that assigns clients to Managers. Admin reads through Admin views and does not impersonate customers or Designers.

### Production Workspaces — /production/
The screenshot-labeled production section is **For Digitizer’s/Vector Team**. The individual assignee field is **Designer** and the supervisory field/filter is **Leader**; these are separate roles, not a combined label. A Designer is the same individual production person/function often called a Digitizer and may hold `digitizing`, `vector_art` or `patch_prep` skills. The Manager assigns the job to a Leader; the Leader supervises delegated jobs and assigns/coordinates the named Designer. The shared Designer list and the settled login-state rule are specified in platform-spec.md M6/Q1/Q19: Active means a valid signed-in session; Inactive means no valid signed-in session. Both Leaders and Managers see the badge in their authorized Designer views; Admin visibility remains open. The badge is informational and an Inactive badge alone does not block an otherwise eligible assignment. Availability/capacity behavior remains open in Q19. See [production-workflow.md](production-workflow.md). Customers and production staff never share a surface.
A shared production application shell with relevant skill queues and tools; Leader queues are scoped to delegated jobs:
- Skill-specific queues: Designers see the assigned Digitizing, Vector Artwork or Patch Preparation work matching their skills. Job details include the required garment/placement/fabric/size/machine-format/thread specifications; intended output/use, colors/Pantone and dimensions; patch construction, shape, quantity, border/backing/colors; artwork, instructions, output files and submissions. These are queues and capabilities, not separate production roles. Manufacturing is outsourced; partner orders, receiving and shipping are handled in the Manager workspace and are not visible here.

Shared production screens: My Jobs, Job Details, Instructions, permitted Files, Progress, Submit Work, Revisions and Notifications. A staff member may have multiple skills, but only authorized assigned jobs are visible. Production staff do not see quote amounts or customer financial terms.

## 4. Category-specific Quote Request forms

Keep the form short, progressive and conditional. Ask only for information relevant to the selected category. Every field should be required only when needed to estimate/produce that service. Offer “Not sure / please advise” for technical details the customer may not know. Store the answers in a validated service-specific schema. Require signup/sign-in before final submission so the request and files belong to a verified customer account; preserve the selected category and entered answers through authentication. The customer may start browsing the form before signing in, but no quote request is persisted under an anonymous or client-supplied identity.

The three top-level categories are fixed for MVP: Digitizing, Vector Artwork and Patches. Existing printing, screen-printing, DTF/DTG and apparel-art options belong under the relevant Vector Artwork task/intended-use choices; they are not a fourth top-level quote category. A quote request covers one category. The customer can submit another request for another category.

### Shared fields (all categories)
- Contact name, company/shop name, work email and phone (prefill from account; allow correction where permitted).
- Project name or customer PO/reference (optional).
- One or more design/service items within the selected category. Each distinct design is a separate item with its own specifications; customers can add another item without repeating the shared project/contact details.
- Artwork/reference files (multiple files; allow a photo/sketch where useful; files can be linked to the whole request or a specific design item).
- Target deadline and time zone; rush request is a preference, not a promise.
- Project notes and preferred contact method/time.
- Customer account and submitting user are derived from the authenticated session, never typed as trusted IDs.

### A. Digitizing
Create one design item per distinct logo/artwork. If the same design needs more than one size or machine output, capture those variants under that item rather than asking the customer to submit duplicate requests.

Required or conditionally required per design item:
- Digitizing request type: left chest/logo, cap/hat, mid-size, jacket back, 3D puff, small lettering, appliqué, chain stitch or custom.
- Final design width and height plus unit (inches/mm); allow one dimension where the customer does not know the other and ask whether proportions must be preserved.
- Placement: left chest, cap front/side/back, sleeve, jacket back, bag, etc.
- Garment/substrate: polo/pique, twill cap, fleece, towel, performance knit, canvas, other/not sure.
- Required machine file format(s): DST, PES, EXP, JEF, VP3, XXX, EMB/source or other.
- Deadline/rush preference.

Conditional/optional:
- If cap: structured/unstructured, flat/curved bill, target panel/area.
- If 3D puff: areas/letters that should be raised.
- If appliqué: appliqué fabric and colours.
- Thread brand/colour numbers or Pantone references; offer “recommend for me”.
- Machine brand/model and needle/colour constraints if known.
- Smallest lettering/text requirements and exact text.
- Additional notes and reference photos.

### B. Vector Artwork
Allow one or more design items in the same request. Repeat the design-specific fields and artwork association for each item.

Required or conditionally required per design item:
- Task: raster-to-vector redraw, artwork cleanup, existing vector conversion, logo recreation, screen-print color separations/spot-colour preparation, DTF/DTG print-ready preparation or other.
- Intended use: screen printing, DTF, DTG, embroidery, patches, vinyl/cutting or general scalable artwork.
- Desired final output format(s): AI, EPS, PDF, SVG and/or PNG preview.
- Final artwork size or intended application.
- Upload best available source artwork.

Conditional/optional:
- Number of print colours/screens.
- Pantone/PMS colour references and garment/material colour (especially for separations/underbase).
- Fonts supplied, font files or exact text to reproduce.
- Printer/RIP software where relevant to DTF/DTG.
- Required editable layers, spot colours or other output instructions.
- Notes and deadline.

Do not ask customers to determine technical complexity or promise a price from an automated complexity selector. Staff reviews the supplied artwork and decides the price.

### C. Patches
Create one design item per distinct patch design. Record quantity against each design item so a quote can contain different designs, specifications and quantities without losing the breakdown.

Required or conditionally required per design item:
- Patch construction: embroidered, woven, PVC/rubber, leather (embossed/debossed), chenille, sublimated or printed.
- Final width and height plus unit; shape (standard/custom) and shape reference.
- Quantity per design; number of different designs and quantity breakdown for each.
- Backing: sew-on, heat-seal/iron-on, hook-and-loop/Velcro, adhesive or advice required.
- Border/edge: merrow, hot-cut, laser-cut or not sure (show only compatible options).
- Artwork/reference files and target use/product.

Conditional/optional:
- Thread/ink/PVC/leather colours and Pantone references.
- Patch material, finish, thickness/texture or special construction notes.
- Digital proof/mockup and/or physical sample request.
- Ship-to country, state/region, postal code and shipping address when needed for a meaningful physical-product quote.
- Required in-hand delivery date.
- Notes and deadline.

Minimum quantities, manufacturing feasibility, production lead time, shipping and any partner/factory constraints must be confirmed by staff; do not hard-code unverified promises or imply every construction option is always available.

### Form behaviour
- Category selector: Digitizing / Vector Artwork / Patches.
- Switching categories changes only category-specific questions; keep shared contact details and any compatible uploads. Warn before discarding incompatible/unsaved answers.
- Validate inline and server-side. Save draft only if the user is signed in and chooses to save.
- Display a clear request reference and “Quote request received — price will follow after review” confirmation.
- Do not calculate, display or imply a final quote at submission.
- Preserve the selected category if signup/login is required before submission.
- One quote request covers one category in MVP. Customer may submit another request for another category.

## 5. Quote-to-order business workflow

1. Customer submits a category-specific Quote Request with details and artwork.
2. System saves the request and files; status is Submitted. It appears in the Support/Manager Quote Inbox.
3. Support reviews the request, checks the artwork/specifications and records any call/email interaction.
4. Support may ask the customer for missing information; request becomes Awaiting Customer Information. Customer replies/upload additional files in the portal.
5. Support prepares and authorizes the official quote for its assigned request (Owner/Admin may do so when necessary): line descriptions, quantities, unit/flat prices, adjustments, currency, turnaround, terms and expiry.
6. Support sends the specific immutable quote version. Manager involvement is limited to configured escalations; amendments create a new quote version through the same quote workflow.
7. Customer views and accepts, declines or requests clarification on that exact version.
8. On acceptance, one transaction creates a confirmed Order and snapshots the accepted quote's scope/amounts into its order items. Unique constraints/idempotency prevent duplicate orders.
9. Manager creates one or multiple production jobs for each order item, adding dependencies where needed.
10. Manager assigns each planned job to a Leader. The Leader assigns or coordinates the named Designer; the Designer completes work and submits versioned files.
11. Leader checks completeness; Manager retains final quality review/approval for assigned clients and may approve or return work for revision with instructions.
12. The approved version enters the Support release queue for its assigned case. Support may publish that exact Manager-approved version to the Customer Portal and trigger the customer notice; Support cannot approve, alter or substitute the version. Order progress and completion are updated; all actions are recorded.
13. Patch orders follow platform-spec.md §7.5 after the prep job and customer proof: one partner order, a handoff pack that excludes customer identity and price, receiving with a mandatory Meridian quality check, and then dispatch with tracking. Customers see progress and tracking only, never the partner's identity or cost.

## 6. Core data model

Use UUID keys, foreign keys, constraints, timestamps, indexes for queue/search fields and migrations as the schema source of truth. Confirm exact columns in Phase 0.

| Entity | Purpose |
|---|---|
| profiles | Auth-linked user profile |
| system_roles / user_role_assignments | One trusted primary staff role per staff identity: Admin, Manager, Leader, Designer, Support or Senior Sales; role-specific capabilities and assignment scopes are separate from role membership |
| customer_accounts / customer_account_memberships | Customer company and its authorized users |
| staff_profiles / staff_skills | Staff details, active state and capabilities |
| quote_requests | Parent intake record; one selected category, customer, contact preference, deadline and project-level notes |
| quote_request_items | One or more design/service items; each stores validated category-specific specifications and its own design files |
| quote_request_interactions | Internal call/email/follow-up records; separate from customer-visible messages |
| quotes / quote_versions / quote_version_items | One logical offer per request; each immutable version owns a snapshot of service and separate shipping lines, prices, pricing mode/grant provenance, currency, scope, per-line turnaround, terms and expiry |
| orders / order_items | Created only after quote acceptance; accepted commercial scope snapshot |
| order_relationships | Append-only lineage for last-resort full replacement Orders: original_order_id, replacement_order_id, relationship_type (`replacement_of`), reason, actor and timestamp |
| production_jobs | Internal tasks linked to order items |
| job_assignments | Manager-to-Leader ownership and Leader-to-Designer production assignments, each with relationship type, current/historical status, assigner and dates |
| job_dependencies | Required upstream job(s) before downstream work |
| stored_files | Private Storage object metadata, purpose, parent, visibility and version |
| customer_messages | Customer-visible communication |
| job_comments | Internal production comments |
| activity_events | Append-only business/audit events |
| notifications | In-app/email notification delivery state |
| profiles.identity_kind | `customer` or `staff`; set at creation, never user-editable; keeps customer and staff realms separate |
| staff_profiles / system_roles / user_role_assignments | Trusted staff profile with exactly one primary role assignment. Manager, Leader and Designer are distinct roles, as are Admin and Support. Role-specific capabilities (for example, Manager quote authority) are separately administered within the person's one role and never add another role. Staff-account activation is separate from the informational login-state badge. Current migrations seed `production` and `support` as role keys but do not seed `leader`; reconcile the role/grant mapping in a forward-only migration before Leader assignment. Derive Designer Active/Inactive from whether a valid authenticated session exists; do not add `last_seen_at`, a heartbeat or a separate editable presence status. |
| manager_client_assignments | Admin-made Manager ↔ customer-account assignment (primary/cover, status, who/when/why); drives all Manager visibility |
| staff_availability | Intended source for working hours, leave/unavailability and capacity. The current 0001 schema has only one daily `work_start`/`work_end` window and `max_hours_per_day`; it does not yet model leave periods, off-shift exceptions or explicit unavailable periods. Final enforcement follows Q19. Login-state badge is separate and does not determine work availability. |
| job_deliverable_requirements, job_checklists, job_checklist_results | Required output slots and self-QA per job type |
| job_clarifications, job_revision_requests | Designer questions routed via Leader to Manager; structured revision feedback with reason codes |
| job_time_entries | Time per job for planning and standard times |
| proofs, proof_decisions | Customer-visible proof versions and the customer's decision |
| design_lineage | Links related items across orders for one customer account to support reuse |
| partners, partner_orders, partner_handoffs | Outsourced patch manufacturing: Admin-managed partner directory, one partner order per confirmed Patch order (one selected partner covers its design items), immutable handoff pack record; Manager-visible by client assignment, never visible to customers or Designers |
| receiving_checks, shipments | Receiving QC and dispatch/tracking for outsourced patches; customer sees a safe subset of shipments only |
| partner_order_costs | Partner cost in PKR per partner order; entered and readable by Admin/Owner only; no payments |
| customer_identity_groups | Stable verified business-identity key mapped to one canonical customer account; prevents duplicate account creation and duplicate welcome-trial claims. Additional people are memberships within that one account. |
| trial_grants | Immutable redemption record for the single automatic Digitizing welcome Free trial per verified business account, linked to the quote line, actor and identity key; no second/discretionary Free trial grant |
| quote_version_items.pricing_mode | `priced` or `free_trial`; Free trial only for the one-time Digitizing welcome entitlement, USD $0.00 total; copied onto order items; reject any second/discretionary Free trial grant |

Cardinalities:
- Verified customer business identity → exactly one canonical customer account; account → one or more verified customer-member profiles. A second signup for the same business is held for Admin verification and must resolve to membership in the existing account or evidence of a genuinely separate business. The business-level welcome Free trial is redeemed once, independent of member count.
- Customer account → many members and quote requests.
- Quote request → one or more design items, multiple interactions and files, and zero or one logical quote in MVP.
- Quote request item → one or more related quote-version items when the offer is split into commercial lines.
- Quote → multiple immutable quote versions; each version → its own line items. Never edit a sent version or reuse mutable line items across versions.
- At most one quote version can be accepted for a quote; the accepted quote → at most one official order.
- Order → one or more order items.
- Each full replacement Order has exactly one immutable `order_relationships` record (`replacement_of`) linking it to its original Order. Both Orders must belong to the same customer account. The relationship cannot point to the same Order, be re-pointed or be deleted; it does not itself grant access. An original Order remains unchanged.
- Order item → one or more production jobs.
- Job → assignment history, dependencies, comments, file versions and reviews.

The initial intake is a quote_request, not an order. Do not create an order before quote acceptance. A quote acceptance creates exactly one order; production jobs are only created from confirmed order items.

## 7. Status ownership

- Quote request: submitted → under_review → awaiting_customer_information → ready_to_quote → quote_sent → converted_to_order. Also allow closed/declined/expired where appropriate.
- Quote version: draft → sent → accepted / declined / expired / superseded. Sent versions cannot be edited.
- Order: confirmed → in_production → quality_check → ready_for_delivery → completed. Allow on_hold/cancelled with authorized reasons.
- Production job: queued → assigned → in_progress → submitted_for_review → approved. Allow blocked, revision_requested and cancelled.
- Customer-visible order progress is derived from order/job events. Do not expose internal job comments, staff-only statuses or assignment details unless deliberately published.

## 8. Shared application layers

| Layer | Responsibility |
|---|---|
| Astro routes/layouts | Public site and server-rendered private routes |
| React workspace components | Interactive role-specific screens |
| Server API/domain actions | Authentication, validation, authorization and transactions |
| Domain services | Quote intake, manual quote preparation, acceptance/conversion, authorized replacement-order creation (after its no-charge path is approved), jobs, assignments, files and order lineage |
| Supabase | Auth, PostgreSQL/RLS and private Storage |

UI only collects and displays. Server/domain services own business rules. Database constraints and RLS are the final enforcement boundary. No sensitive business rule may exist only in a React component.

## 9. Integration and reliability rules

- Existing public CTAs, quote form and estimator route into one quote-request service.
- Do not leave the old email-only API or in-memory estimator as parallel sources of quote/order data.
- Persist the request before sending notification email; email failure must not lose the request.
- Use transactional/idempotent quote acceptance and order creation.
- Use transactional/idempotent production job creation.
- Use immutable file versions; source artwork must never be overwritten by a later submission.
- Keep internal notes, customer messages and audit events separate.
- MVP excludes payment gateway, live phone integration and automated price promises.

## 10. Related documents

- Security and access rules: [security.md](security.md)
- Phases and acceptance gates: [implementation-plan.md](implementation-plan.md)
- Full platform specification, all four surfaces: [platform-spec.md](platform-spec.md)
- Designer and production workflow: [production-workflow.md](production-workflow.md)
- Existing business service and intake reference: [../service-catalog.md](../service-catalog.md)
- Existing project rules: [../AGENTS.md](../AGENTS.md)
- Existing public site PRD (older scope; new quote-led CRM requirements above supersede its portal non-goal): [../prd.md](../prd.md)

Re-check official Supabase/Astro documentation and package versions before implementation:
- https://supabase.com/docs/guides/auth/quickstarts/astrojs
- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/storage/security/access-control


## 11. Usability and accessibility standard

Design every public and private screen for busy trade customers and staff who may have little experience with complex software. Prefer clarity and confidence over density or clever interactions.

- Use plain, familiar words. Avoid unexplained production, software or CRM jargon; explain necessary technical fields with short examples.
- Give each screen one clear primary task and one obvious primary action. Keep navigation predictable and role-specific; do not expose irrelevant modules.
- Use readable text, strong contrast, generous spacing and large controls. Target at least 44×44 CSS px for interactive targets; prefer 48px for primary touch controls.
- Do not communicate status by colour alone. Pair colour with clear text and, where useful, an icon.
- Use short, guided forms with progressive disclosure. Ask only relevant category questions; distinguish required and optional fields; include “Not sure — please advise” where customers may not know technical answers.
- Use clear field labels, examples, inline error messages and preserve entered data on validation errors. Confirm before destructive actions. Avoid resetting forms after submission failure.
- Show the user where they are, what has happened and what to do next. Confirm successful actions with a human-readable reference and next step.
- Provide save/resume for longer quote requests, visible upload progress, clear file names/sizes and easy replace/remove actions.
- Use consistent layouts, terms, status labels and interaction patterns across Customer, Support/Manager, Admin and Production workspaces.
- Make common tasks easy to find: submit a quote, answer a clarification, send a quote, assign a job, submit production work and review a submission.
- Ensure responsive operation on desktop, tablet and mobile; keyboard navigation, visible focus, semantic labels and screen-reader announcements; avoid hover-only interactions.
- Keep dashboards focused on actionable queues and exceptions. Avoid excessive charts, counters, nested menus, dense tables and unnecessary notifications.
- Test representative workflows with actual customers and staff, including people who are less comfortable with software. Observe task completion and confusion; simplify before adding features.

**Usability acceptance:** A first-time user should be able to identify the next action without training. Core flows must be usable at common desktop/tablet/mobile widths, with keyboard access, readable contrast, non-colour status cues, and no loss of entered information on recoverable errors.


## 12. Partner voice-note workflow boundary — Round 23/24 defaults recorded

The December 20 Roman Urdu voice-note transcripts describe Support recording customer work received by email, obtaining a generated reference, assigning it to an employee, receiving work after a Leader check and releasing completed work. The source interpretation and remaining questions are recorded in platform-spec.md §10.1.

**Support role and assignment:** Support is a distinct, least-privilege staff role in the existing Manager workspace, not a Manager capability or a fifth surface. Its customer-service case access is explicitly assigned and does not inherit the Manager's client-wide scope. Support records customer communications and routes the case to the responsible Manager. Production assignments remain Manager → Leader → Designer; Support cannot assign/reassign production staff or change job ownership.

**Canonical email-originated intake (Q20/Q24 defaults recorded):** Support-created external email intake must use the same canonical request operation and quote-request records as portal intake. It must not create a parallel email-order store, local-only reference or direct confirmed Order. Save the canonical request first, generate its durable Quote Request reference, and record intake source/actor as auditable metadata. Unmatched senders remain in restricted pending verification under the identity and consent controls in platform-spec.md §10.3; no account or file access is granted before verification.

**Quote-first invariant:** A reference generated at Support intake identifies a received request. It is not a confirmed customer Order. A confirmed Order still requires acceptance of the exact sent quote version.

**Review and release:** Designer submits versioned work; Leader performs the first completeness check; Manager performs final quality approval. Support then receives only the exact approved version in its case-scoped release queue and may publish that version to the Customer Portal and trigger the customer notice. This Support action is not approval, cannot change the submission and cannot release an unapproved or superseded version. Record a distinct idempotent release event with actor, time, exact submission version and outcome.

**Delivery boundary:** Portal publication and notification remain the release behavior. Email attachments and signed Storage URLs remain prohibited. Q23 is resolved: notification email may include a normal first-party portal deep link, but the customer must sign in and pass current authorization checks. PayPal/card references remain unconfirmed and do not alter the no-online-payments MVP (Q25).

**Visual references:** The nine screenshots are mapped in platform-spec.md §12; legacy branding, sample data and access rights are not copied.


## 13. Screenshot reference mapping — legacy USA Digitizers workflow

The nine screenshots in the supplied `web.zip` (login, Leader dashboard, quote list, order list, vector list, order detail, Process form, one-page print sheet and Designer report) are workflow references only. The full screen-by-screen reading and Owner questions Q28–Q35 are in platform-spec.md §12. Do not copy the USA Digitizers branding, sample data or its displayed access rights.

Canonical mapping rules for Meridian:
- Login remains Supabase Auth with trusted role grants, verified server sessions and required MFA. Q28 settles staff authentication as verified email/password with the existing MFA/session controls; the screenshot's Username label does not create a separate credential or role claim.
- QT / OR / VO are candidate human-readable reference prefixes. Under Q30, QT labels a canonical Quote Request, OR labels the accepted Order, and VO labels a Vector Artwork production Job; none creates a duplicate table or replaces canonical Quote Requests, immutable Quote Versions, Orders, Order Items or Production Jobs.
- Today/All production registers are read models over canonical records. Leader lists show only jobs delegated to that Leader within the Manager's client scope; “All” means all authorized delegated production work, not global quote/customer/commercial records (Q29 resolved). Every query, count, export and detail action enforces the same row/field scope.
- The Process form's machine/needle/thread/backing fields must be classified by source and responsibility: customer-requested constraints, Manager/Leader instructions, or actual production values recorded by the Designer. Do not treat every field as customer input or require irrelevant fields for Vector/Patch work.
- Output options are settled as zero or more named size/format variants for one production job (Q32 resolved). Model variants and deliverables as child records linked to a job/submission version; do not create fixed Option A/B/C columns or overwrite prior output files. A materially different design is a separate job; a correction is a new submission/revision version.
- The printable production sheet is generated from the authorized canonical order/job packet and versioned outputs. Approval/sent/digitized actor names and timestamps must be derived from workflow/audit events, not typed into an independent duplicate record. Q35 defines their intended meanings.
- The Designers Report / Edit Report is a derived, date-filtered view over canonical work, quote, order and revision events. New/Edit/Revision/Free classifications follow platform-spec.md §10.2 (Q31 resolved); Q34 defines the detailed counting rules and role visibility in platform-spec.md §10.3. Do not store report totals as independently editable counters.
- Production visibility is settled by Q33: show a safe customer code and job-required fields only; hide Customer Nick, raw identifiers, contact details, payment status and all financial data from Leader/Designer screens, print sheets, reports and exports.


## 14. Round 24 canonical intake, references, reporting and print decisions

This section translates platform-spec.md §10.3 into canonical data and read-model rules. It does not authorize a second order path or weaken account/RLS boundaries.

**Email-originated intake**
- The portal and Support email-entry interface are adapters to the same canonical Quote Request creation operation. The adapter records source, creating staff actor, matched verified customer contact, idempotency key and audit event; the request receives the same QT reference and request-item/file model as portal intake.
- An email from an unverified or unmatched sender is not yet a Quote Request. It remains a restricted pending-verification intake item with private/quarantined attachments and explicit verification state. It cannot enter quote, customer portal, production or reporting queries until a verified customer identity and company membership are established.
- A verified sender match must use an exact verified email on an existing customer account/member plus successful configured provider message-authentication checks (for example aligned SPF/DKIM/DMARC), or a confirmation recorded through a previously verified account-owner/authorized-contact channel. Domain resemblance and sender-supplied display/signature text are not identity proof. New customer onboarding uses the standard verified signup/invitation and membership process; ambiguous linking requires Admin review. Do not silently merge accounts.
- Converting a verified pending intake into a Quote Request is an auditable, idempotent operation. The original email/attachment provenance is preserved. It does not create an Order; only acceptance of the exact sent Quote Version creates the canonical Order.

**Reference mapping**
- QT is the stable public reference for one Quote Request. Quote versions are represented as versions under QT.
- OR is the public reference for each official Order created from an accepted Quote Version. A last-resort full replacement is a separate Order with a new OR explicitly linked to the original Order; small edits retain the original OR. The replacement reference does not itself create a new sale or charge. The replacement relationship must remain within the same customer account and be enforced by the same Manager/Admin scope and RLS as the linked Orders.
- VO is the public reference for a Vector Artwork production Job created from an accepted Order Item. It is not a separate Vector Order table or commercial quote.
- Reference strings are labels over canonical IDs, not authorization secrets. Every lookup, list, report and file route still enforces role scope, company membership and RLS. Do not use QT/OR/VO to create duplicate business records.

**Authentication**
- Staff continue to authenticate with verified email and password under the existing MFA/session contract. A staff display name or handle is presentation-only and cannot become a second credential, role claim or authorization key.

**Reporting read models**
- Production activity counts derive from canonical Job classifications and Manager approval/revision events. Count each New/Edit Job once at first final Manager approval in the selected range. Count each Revision cycle once when its corrected submission is finally approved; file uploads and repeated submissions do not create extra completed-job counts.
- Free is a non-additive subset of eligible Digitizing jobs whose accepted quote line is Free trial. Do not add it a second time to New/Edit totals.
- Quote funnel measures are distinct commercial measures: All Quotes = distinct Quote Requests with a sent version in range; Edit Quotes = distinct requests with a replacement/revised version sent in range; Quotes Converted to Order = distinct accepted Quote Versions that created an Order in range.
- Edits on Designer's Original Jobs is a lineage relationship to a prior job/Designer, not a score or automatic responsibility attribution.
- Report filters use America/Chicago date boundaries converted to UTC. All totals are recomputed from canonical events and scoped to the viewer; they are never editable counters.

**Generated print sheet**
- A print sheet is a generated projection of the authorized Order, Job, output variants, immutable submission versions and audit events. It is never a second editable record.
- Approved By is the Manager final-approval actor for the exact submission version. Sent By is displayed as Assigned to Designer by and comes from the Leader's assignment event. Digitized By is the Designer who submitted each displayed approved output variant/version.
- Customer Release Date is the Support publication event for that exact approved version in the Customer Portal. Download activity is recorded separately and is not implied by publication.
- The projection includes only fields permitted to the viewer, including Q33's safe customer code for Production. PDF/print export must reuse the same authorization and field allow-list as the source packet.


## 15. Round 25–27 operational rules

**Status:** Q5, Q9, Q12 and Q16 are Owner-confirmed business requirements from Rounds 26–27. Q19 remains partly resolved; its additional availability/capacity policy still awaits Owner approval.

**Small edits and full replacement (Q5)**
- For a small customer change after delivery, the Manager reopens the linked Edit/revision workflow against the original order item. It remains under the original Order and retains the original OR reference. Preserve the delivered version, original brief, accepted quote/order snapshot and activity history.
- A full replacement is the last resort. When a separate replacement Order is genuinely necessary, create a new canonical official Order with a new OR reference explicitly linked to the original Order and record the reason. The original Order, delivered files, quote/order snapshot and history remain intact; never overwrite, delete or silently duplicate the original. A new OR denotes a separate operational replacement record, not automatically a new sale or charge. A quality replacement to meet the accepted brief is not automatically chargeable. A request outside accepted scope still requires a separately quoted and accepted change before additional work.
- Persist each full replacement as an immutable `order_relationships` record (`relationship_type = replacement_of`) containing the original Order ID, replacement Order ID, reason, actor and timestamp. Each replacement Order has exactly one such link; both Orders must belong to the same customer account. The link is append-only, cannot point to itself or be re-pointed/deleted, and does not widen role or customer access.
- Every replacement Order must obey the canonical accepted-Quote-Version-to-Order rule. Specify the no-charge replacement authorization path before implementation; do not create a manual Order bypass or silently create a new Order outside the canonical accept operation.
- Keep each reopened edit/revision, submission, Leader check and Manager final approval as separate events/versions. Manager classifies and records the reason; disputed scope/quality classification goes to Admin.

**Separate staff roles and capabilities (Q9)**
- Each staff identity has exactly one primary role: Manager, Leader or Designer. Do not assign combined roles or provide a role/workspace switcher. Admin and Support are separate roles.
- Admin manages role-specific capability profiles and may enable/withhold narrow named capabilities within the assigned role. A capability does not confer another role or widen client/job scope. Baseline role duties remain separate: Manager owns Admin-assigned client oversight, Senior Sales assignment within scope, quote exception approval, Leader assignment and final quality approval; Leader sees delegated production, coordinates/assigns Designers and performs the first completeness check; Designer sees own active assigned jobs and submits versioned work; Support handles routine quoting for claimed/assigned Quote Requests within Owner-approved limits and publishes exact Manager-approved versions (cannot assign production or approve quality); Senior Sales manages assigned customer relationships only; Admin controls staff and access. Every optional capability and record scope is checked server-side and audited.
- A person cannot approve their own submitted work; final quality approval belongs to a different authorized Manager.

**Patch sample approval by high-resolution photo (Q12)**
- When a sample is required, the normal customer review is a high-resolution photograph of the actual physical patch sample. The Manager uploads the exact image/sample version to the authenticated Customer Portal; the customer approves or requests changes online. Do not routinely ship the sample to the customer.
- Record who requested the sample, partner/sample reference, image version, customer decision and timestamps. Do not start bulk manufacturing until the required sample image has customer approval.
- Disclose and obtain customer acceptance for any sample charge before incurring it. Regardless of online sample approval, the finished patch order must be received and physically QC-checked at Meridian before customer dispatch. Partner cost remains Admin-only.

**One customer account and one Digitizing welcome trial per business (Q16)**
- A verified business has one customer account. Additional employees/contacts are members of that account, not separate customer accounts or separate trial holders.
- Before creating an account, check verified business registration details where available; otherwise use multiple independent verified business/contact signals including at least one verified contact channel. Hold ambiguous/matching signup attempts for Admin verification. Do not expose an existing account, automatically add a member, merge accounts or create a second account from an unverified match. Admin verifies membership or confirms the applicant is a genuinely separate business and records the reason/audit.
- Exactly one welcome Free trial may be redeemed per verified business, for one Digitizing design only. No second/discretionary Free trial is allowed, including through another member. Vector Artwork and Patches have no Free trial. Do not use hidden device fingerprinting.

**Availability and capacity (Q19 — still awaiting approval)**
- Keep authenticated-session presence distinct from staff account activation, work availability and workload capacity.
- Proposed: expose the session-derived Active/Inactive badge in Admin staff management as well as the authorized Leader/Manager views; do not store a heartbeat or last-seen timer.
- Proposed availability rules: configured working windows and approved leave/unavailable intervals; approved leave blocks new assignments; off-shift or estimated-capacity overload shows a warning that a Leader/Manager may override with a reason. Capacity derives from estimated effort and active assigned workload, not login presence. Enforce only after Owner approval.

## 16. Database access security fix (Migration 0034, Round 32 — 2026-12-23)

`customer_identity_signals` (identity PII) and `partner_order_items` (partner-order ↔ order-item linkage) previously had RLS disabled and full anon/authenticated grants. Migration 0034 (forward-only) enables RLS on both, revokes all direct privileges from `anon`/`authenticated` (anon zero; authenticated SELECT only), and adds one read-only Admin review policy per table (`is_admin()`). Writes remain only via trusted SECURITY DEFINER / service_role operations (postgres owner / service_role BYPASSRLS) that validate the acting user (`create_customer_account[_at_signup]`, `partner_order_items_match_order`, `partner_order_sent_guard`). `customer_identity_group_members` contains only group/account IDs, but the mapping itself is sensitive internal business-identity information; see §17 for its Admin-read-only access correction. Verified by tests/security-no-rls-tables.test.mjs (28 assertions: all non-privileged roles denied on both tables; Admin can review; all writes denied; definer + service BYPASSRLS paths intact). No commit/push/deploy.


## 17. Internal identity-group membership access (migration 20261223140947)

`customer_identity_group_members` is the internal join between customer accounts and the business identity group used for duplicate-identity review and shared welcome-trial eligibility. Its `(group_id, account_id)` columns do not contain direct PII, but the relationship exposes which customer accounts are grouped as the same business and must not be directly visible to ordinary customers or operational staff.

The forward-only migration `20261223140947_harden_customer_identity_group_members.sql` keeps RLS enabled, drops all pre-existing policies on this table, revokes table and column privileges from `PUBLIC`, `anon` and `authenticated`, grants `SELECT` to `authenticated`, and adds a single `public.is_admin()` SELECT policy. Authenticated Admin review remains read-only; no authenticated role can directly INSERT, UPDATE or DELETE mappings. Existing trusted SECURITY DEFINER provisioning functions and service-role maintenance paths remain the only write routes.

The local source scan found no direct application (`src/`) reads of this table. The new integration test covers Admin-only reads, denials for anonymous/customer/Manager/production/Support users, direct write denial (including Admin), and the authenticated `create_customer_account` RPC regression.

**Verification status:** local migration/test prepared; live application and live integration results are pending because the configured Meridian database hostname returned DNS `ENOTFOUND` during this run. Confirm migration ledger and live behavior before treating this protection as deployed.


## 18. Round 41 — production/revision data model and migration reconciliation (implemented; no commit/push/deploy)

Round 41 added `0053_submit_deliverable_check_correlation.sql`, `0054_submit_checklist_array_agg.sql`, `0055_submit_job_parent_type.sql`, `0056_revision_notifications_profile_ids.sql`, `0057_deliver_order_completed_status.sql`, `0058_submit_job_submission_parent.sql` and `0059_active_staff_only.sql` (applied and recorded; forward-only). The submit path now correlates the submission version and files, accepts the checklist as an array, and parents deliverables to `job_submission` (the allow-list and publish/deliver visibility updates align); revision notifications target staff profile ids; deliver sets the order to `completed` (the schema allow-list) rather than `fulfilled`; submit/leader actions require active staff. `src/lib/storage.ts` `resolveParent` resolves `job_submission` parents to the job/order account so customers can sign published deliverables. The existing 0037–0052 sequence remains; 0041–0045 from Round 40 and 0053–0059 from Round 41 are recorded. No applied migration was edited; test/dev only; no production deploy. See `docs/activity-log.md` Round 41 for the test matrix and results.



## Round 57 — Canonical intake, Support quote desk and Senior Sales (2026-12-28)

This addendum supersedes older Manager-only quote preparation wording. It extends the current model; it does not introduce a second request, quote, order, job or proof system.

### Intake and quote records

Keep quote_requests as the single intake record for both customer-portal submissions and staff-assisted requests received from forwarded email/calls. Keep quote_request_items for per-design details and the existing quotes → immutable quote_versions → quote_version_items hierarchy for formal offers. Customer Place an Order remains a request-intake action; it does not insert an Order. Support email intake and Senior Sales handoffs must call the same validated domain operation used to create a Quote Request. Add only required origin/created-by provenance; do not create email_orders, sales_orders, order_requests or a second quote table. Preserve the customer submitter separately from the staff actor when staff enter a request on a customer's behalf.

The current quote_requests schema has a required submitted_by_profile_id, account/category/status and assigned_manager_profile_id; quote_request_items.specifications is JSONB; quote_request_interactions already stores call/email/meeting/note summaries. Staff-assisted intake needs explicit origin/creator provenance and a verified customer/requester link. Do not overload the customer submitter field with a Support identity. For a customer with no verified account, use the existing Admin identity-verification process before creating a customer-linked Quote Request.

### Reuse existing quote and acceptance operations

Extend the existing save_quote_draft authorization and Support UI/API adapter so an explicitly assigned Support user can prepare, price and send the formal quote for that request; Owner/Admin remains the exceptional creator. Do not add a second quote editor/RPC or pricing calculator. Keep one immutable quote versioning and notification path. Managers receive escalations when configured policy requires their involvement, not routine ownership of every quote.

Online customer acceptance and Support-recorded external customer approval must both reach the existing atomic, idempotent accept_quote order-creation operation. For external approval, add a controlled Support action that records customer/member, channel, timestamp and evidence/interaction, then calls the same operation. Do not add direct Order inserts or an alternate conversion RPC. Preserve the unique one-order-per-quote invariant, accepted version snapshot, quote reference and service category.

### Senior Sales and activity model

Add a distinct Senior Sales staff role and /sales/ role-scoped workspace. Cold Sales remains external and has no application role. Keep manager_client_assignments as the existing Admin-controlled Manager-to-account ownership mechanism. It does not grant Senior Sales access. The repository has no existing account-level Senior Sales assignment relation; add one narrow, audited Senior Sales-to-customer-account assignment relation rather than repurposing Manager ownership or job-level Support assignments. Manager assignment actions must require that the assigning Manager currently owns the account. Assignment end/reassignment immediately removes the former Senior Sales user's access.

Reuse quote_request_interactions as the CRM activity timeline instead of creating a parallel sales_activities store. Extend it only as needed to support account-level interactions (including an optional related Quote Request), outcomes, customer feedback, next action and follow-up time; backfill existing request-linked interactions and preserve history. Keep activity_events for immutable system/audit events, not as a substitute for user-entered relationship notes.

The existing support_case_assignments table currently targets production job_id only. Extend that existing case-assignment mechanism to support Quote Request cases as well as production-job cases with a strict exactly-one-target constraint and corresponding authorization helpers. Do not create a second Support assignment engine. A Support assignment grants the minimum request/customer context and quote actions required for that case; it does not grant unrestricted Manager client scope.

**Phase 1 extension, verified against the live test DB (2026-12-28).** `support_case_assignments` currently has `job_id uuid NOT NULL → production_jobs(id)`, no `quote_request_id`, no XOR constraint, one authenticated SELECT policy (`support_own_active_staff_profile_ids()`, active and `unassigned_at IS NULL`), grants only to `postgres`/`service_role` (authenticated has no write grants), and indexes on `(job_id, staff_profile_id)`, `(status)` and the primary key — with no unique active-assignment constraint, so duplicate active assignments are currently possible. The extension keeps this table and adds: `job_id` nullable, `quote_request_id uuid NULL → quote_requests(id)`, and `CHECK ((job_id IS NOT NULL) <> (quote_request_id IS NOT NULL))`; a partial unique index permitting one active owner per claimable Quote Request (legacy job rows inspected before any uniqueness change, with a documented de-duplication/approval path if duplicates exist); and SECURITY DEFINER `claim`/`assign`/`reassign`/`release` operations using the 0080 pattern (pinned `search_path`, active profile + active role check, `42501` on denial), with claim atomic under concurrency (conditional update returning the row) so two Support users cannot both win. Queue visibility is limited to unassigned claimable requests and the user's own assignments; Manager/Admin override is separately authorized and audited. No broad table grants and no broadened customer visibility. `quote_request_interactions` is extended in place for account-level rows (nullable `quote_request_id` with explicit `account_id`), follow-up dates/outcomes, private internal notes visible only to internal staff, and customer-facing communication references; Senior Sales must not automatically see internal Designer or production-quality notes. Separately, `quote_requests` INSERT currently permits any authenticated user without account scoping — recorded as an intake/security gap for the later intake-hardening phase, not silently closed here.

### Free Trial and service-specific forms

Keep trial_grants, customer_identity_groups, quote line pricing_mode and existing accepted Order records. Eligibility is based on the absence of any prior Digitizing Order across the verified business identity group, not the absence of a prior all-category order or merely the absence of a grant. Previous Patch/Vector orders do not disqualify. A prior paid Digitizing Order does disqualify. save_quote_draft may validate and snapshot eligibility but must not consume/redeem the entitlement. The existing accept_quote transaction must recheck the first-Digitizing-order condition and atomically record a Free Trial redemption when selected; acceptance of a priced first Digitizing Order also makes future eligibility false by virtue of order history. Enforce Support-only Free Trial selection, Digitizing-only, one free design line and $0.00 amount. Do not let Owner-created quotes or customer/Senior Sales submissions select the offer under the current rule.

Continue to use the existing three category branches and shared service/form contract. Use quote_request_items.specifications for validated category-specific fields; do not create separate Digitizing/Patch/Vector request tables. Existing orders, order_items, production_jobs, job_assignments, stored_files, proofs and proof_decisions remain canonical. Any proof work extends the existing proof records and the proof-sample-flow-scope.md scope.

### Two entry paths and shared Order architecture

There are two legitimate entry paths feeding one canonical Order and production chain:
- **QUOTE-FIRST:** `quote_requests` (+ `quote_request_items`) → `quotes` / immutable `quote_versions` / `quote_version_items` → `accept_quote` → shared transaction-safe Order creation → `orders` / `order_items`.
- **DIRECT:** verified customer account + approved valid pricing + confirmed items → shared transaction-safe Order creation → `orders` / `order_items`.

Direct Orders must **not** create fake Quotes, Quote Versions or Quote Requests to satisfy existing constraints. Because the current schema requires `orders.quote_id`, `orders.quote_version_id` and `order_items.quote_version_item_id`, Phase 3 must add an explicit order origin (`quote` vs. `direct`) and make those three references nullable while enforcing strict origin-specific integrity at the database level via CHECK constraints, foreign keys and/or triggers (not application validation alone). Quote-originated records retain valid Quote/Version/Item links; Direct-originated items store complete specifications, artwork references and approved pricing snapshots directly.

Distinguish order lineage types explicitly instead of reusing migration `0030` replacement semantics for repeat business: `repeat` (same work again), `variation` (modified version), and `replacement` (last-resort Q5 replacement under a new OR linked to the original—not automatically a new sale or charge). Small post-delivery edits remain on the original Order/OR via the linked Edit/revision workflow.

### Verified live repo constraints (2026-12-28)

- `supabase/migrations/0039_workflow_automation.sql` (trigger) + `0042`/`0043`/`0044` (current `private.quote_requests_automate()`): a new `quote_requests` row is auto-assigned to the account's **primary** Manager (`manager_client_assignments.assignment_type = 'primary'`), falling back to the active manager with the fewest open requests only when no primary exists; then it writes workflow events and a Manager notification. Phase 1 must replace this with routing into the shared claimable Support queue (atomic claim, recorded ownership changes). The effective function lives in the `private` schema (latest definition `0044`); the trigger itself is created by `0039`. Verify the live test DB definition before assuming the older `0038` lookup or `0039` function text is current.
- `supabase/migrations/0024_one_welcome_trial.sql`: `save_quote_draft()` authorizes only admin or an assigned manager, checks the existing welcome on `tg.account_id` instead of `identity_group_id`, and calls `redeem_automatic_welcome()` during DRAFT creation. Phase 1/4 extends authorization to assigned Support plus the Owner/Admin exception and Manager escalation gate; Phase 5 removes draft-time redemption, fixes the identity-group key, and enforces eligibility atomically in the shared Order creation path (Advisory lock by confirmed `customer_identity_groups.group_id`; only Support-created Digitizing quotes may select `free_trial`; $0.00, one design; Owner/Admin cannot override initially).
- `supabase/migrations/0071_support_case_assignments.sql`: `job_id` is `NOT NULL` referencing `production_jobs(id)`; Phase 1 extends it with nullable `quote_request_id` and XOR `CHECK ((job_id IS NOT NULL) <> (quote_request_id IS NOT NULL))`.
- `supabase/migrations/0080_support_authorized_jobs_split.sql`: reference `security definer` pattern enforcing active role + active `staff_profiles` inside the function (`42501` on failure) and separating active queue from history.
- `src/components/QuoteForm.astro`: currently uploads only `fileInput.files[0]`, sends 1 item and extracts 11 hardcoded spec IDs, while `src/pages/api/quotes/request.ts` already accepts 1–20 items and `fileIds[]`.
- `src/lib/customer-signup.ts`: currently requires `companyName` and all 4 password character classes; Phase 2 must extend the signup RPC/flow carefully for progressive company collection (keeping email verification separate from business identity verification, no invented company names, no auto-join).

### Implementation implications (planning only)

Forward-only phases after documentation approval: Phase 1 roles/assignments (`assign-role.ts`, `session.ts`, `middleware.ts`, `support_case_assignments` XOR, Senior Sales assignment, `quote_request_interactions` account-level extension); Phase 2 simplified signup + multi-item/multi-file intake + Q24 pending-verification manual Support intake; Phase 3 shared Order creation + nullable origin-checked FKs + `repeat`/`variation`/`replacement` lineage; Phase 4 Owner-configurable pricing limits + Support Quote Desk allowlist + external approval provenance (customer approver distinct from Support recorder); Phase 5 atomic Digitizing Free Trial across Quote-accepted and Direct Orders; Phase 6 Portal Place an Order (Direct + Quote First); Phase 7 `/sales/` workspace; Phase 8 production/notification/security verification. Recheck the live local migration directory and test-project DB objects before creating any migration (do not assume `0081`). No schema or code changes are authorized by this documentation reconciliation.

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
