# Meridian Stitchworks — Platform Specification (All Surfaces)

**Status:** Current product/business specification for review. It owns user-facing behavior and settled business decisions. [architecture.md](architecture.md) owns canonical data and technical design; [security.md](security.md) owns access enforcement. This document does not override either document's authority.
**Covers:** Quotation → Order → Production → Delivery across four workspaces: **Customer**, **Production** (with distinct **Leader** and **Designer** responsibilities), **Manager**, and **Admin**. Manager, Leader and Designer are distinct roles; Designer and Digitizer refer to the same individual production role/function.
**Companion docs:** [production-workflow.md](production-workflow.md) (how Designers work and how to make them efficient), [security.md](security.md) (enforcement rules), [implementation-plan.md](implementation-plan.md) (phases and gates).

> **OWNER REVIEW REQUIRED — Some business details remain open.** Round 23/24 defaults for Support, approval/release, Manager → Leader → Designer assignment, email intake, verified identity, notifications, staff login, QT/OR/VO references, reporting and print sheets are recorded in §§10.1–10.3 and §12. Round 26 confirms Q5, Q9, Q12 and Q16; Round 27 clarifies Q5's original-OR versus replacement-OR treatment. **Q19 (staff availability/capacity) remains awaiting Owner approval; Q25 (online payments) remains outside the MVP pending clarification.** Customer-company membership, quote terms/file limits and patch-shipping details also require final business specification. Do not treat unresolved items as authority to expand implementation scope.

---

## 1. Problem statement

Meridian Stitchworks sells three kinds of work: **Digitizing**, **Vector Artwork** and **Patches**. Today the quote-to-delivery journey is spread across email, files and memory. That makes it slow to quote, easy to lose artwork or revisions, and hard to see who is working on what. As volume grows, three problems get worse:

1. Customers cannot see where their project stands without asking.
2. Designers lose time on missing information, unclear instructions, rework and waiting for assignments.
3. There is no safe way to share work between people. Customers, production staff, managers and the owner each need a different view, and nobody should see more than their job requires.

The platform is one application, one database and four workspaces. This spec defines each workspace, who can see what, and the workflow among Manager, Leader and Designer.

## 2. Goals

| # | Goal | How we will know |
|---|------|------------------|
| G1 | Every project follows one path: Quote Request → sent Quote version → accepted Order → Production Jobs → approved Delivery | No Order exists without an accepted quote version; no Job exists without a confirmed Order item |
| G2 | Four surfaces are strictly separated. A Customer never enters production areas. A Designer never sees customer-facing or commercial areas | Automated denial tests pass at UI, API, database (RLS) and Storage level |
| G3 | A Manager sees only the clients an Admin has manually assigned to them | A Manager querying an unassigned client's records gets nothing, by ID or by search |
| G4 | Only Admin can see everything: all clients, all orders, all Digitizing, Vector and Patch work, all staff | Admin overview matches canonical records exactly; every sensitive Admin action is audited |
| G5 | Designers spend their time producing, not chasing | Lower rework and idle time (see §9; baselines measured before targets are set) |
| G6 | Every screen is clear, predictable and usable for customers and staff—including people less comfortable with complex software—on desktop, tablet and mobile | First-time users can identify the next action and complete core tasks without training; apply architecture.md §11 and the implementation-plan usability gate |

## 3. Non-goals (this version)

- **Online payments.** Quotes are accepted in the platform; invoicing and payment stay outside it. Reason: unchanged from architecture.md; separate compliance work.
- **Automated pricing.** Official prices are always set manually by an authorized Manager. Any estimator is internal assistance only.
- **Multi-category requests.** One request covers one category. Reason: keeps specs, jobs and assignments clean.
- **Direct Designer-to-customer contact.** Designers route internal questions through their Leader to the Manager. Reason: protects customer identity and keeps one voice to the customer.
- **A phone-system integration or a separate CRM product.** The contact log is a record, not a dialer.
- **Auto-assigning clients to Managers.** Client-to-Manager assignment is a manual Admin decision (§5.3).
- **Embedded embroidery software.** Designers produce files in their own tools and upload them. The platform manages the job, not the stitch editor.
- **A partner/vendor login.** In this version the manufacturing partner does not sign in. Handoff and updates happen outside the platform and are recorded by the Manager. A vendor portal is a P2 consideration.
- **In-house patch manufacturing.** Patch making is outsourced; the platform tracks it, it does not schedule factory machines.
- **Paying partners.** Partners are not paid through the platform. Their cost is recorded in PKR as an internal record only. All customer quotes and orders are in USD.

## 4. Surfaces and who uses them

| Surface | Route | People | One-line purpose |
|---------|-------|--------|------------------|
| Customer portal | `/portal/` | Customer company members ("Users") | Request quotes, accept quotes, follow orders, download approved files |
| Production workspace | `/production/` | Leaders supervise production; Designers perform Digitizing, Vector Artwork and patch-preparation jobs in **For Digitizer’s/Vector Team** | Manager assigns jobs to Leaders; Leaders assign/coordinate the named Designer; Designers submit work |
| Manager workspace | `/manager/` | Managers and separately granted Support staff, with different permissions | Managers run assigned clients; Support handles explicitly assigned customer-service cases and approved-release tasks |
| Admin workspace | `/admin/` | Admin / owner | Control people, access, client assignments and see everything |

**Production role and screenshot labels:** The individual doing production work is the **Designer**; “Digitizer” refers to that same production role/function, not a second employee role. Keep the screenshot’s individual assignee label **Designer**, its separate **Leader** field/filter, and the section heading **For Digitizer’s/Vector Team**. Do not combine the labels in the UI. The Manager owns client/order operations and workload, assigns jobs to Leaders, and retains operational oversight. The Leader supervises day-to-day production and assigns or coordinates the named Designer. Production skills remain `digitizing`, `vector_art` and `patch_prep`; one Designer may hold several.

**Patches are manufactured by an outside partner, not in-house.** Designers with `patch_prep` do the in-house part only: artwork clean-up, patch digitizing where the construction needs it, mockup/proof and the production-ready handoff material. The partner order, receiving, quality check and shipping are run by the Manager from the Manager workspace (see §7.5). Designers never see the partner's identity or cost.

**Support is a distinct staff role, not a Manager capability.** Admin grants it explicitly. Support uses the existing Manager workspace with a limited Support view; it does not receive Manager permissions and does not create a fifth surface. Support access is case-scoped to requests and customer conversations explicitly assigned to that Support user. It does not inherit all client access from a Manager or gain access to unrelated quotes, orders or production jobs.

### 4.1 Surface isolation rules (hard rules)

1. **One identity, one realm.** Every account has an `identity_kind` of `customer` or `staff`. It is set at creation and cannot be changed by the user. A staff member cannot also be a customer-company member under the same login. Staff who need to buy services use a separate customer account with a different email.
2. **Customer realm and production realm never overlap.** A customer cannot open `/production/`, `/manager/` or `/admin/`. A Designer cannot open `/portal/`, `/manager/` or `/admin/`. A Manager cannot open `/portal/`, `/production/` or `/admin/`. Each denial is enforced on the server and in the database, not only by hidden menus.
3. **Managers do not enter the Designer's screens.** A Manager sees job status and submissions from the Manager workspace. They do not use the Production workspace.
4. **Admin is the only cross-surface role.** Admin reads everything, but through Admin views. Admin does not impersonate a customer or a Designer. Admin changes to business records go through the same domain operations as everyone else and are audited.
5. **Roles come only from trusted server records.** Never from user-editable metadata. A public signup can create only a customer identity.

## 5. Access model

### 5.1 Who sees what

| Information | Customer | Support | Designer | Leader | Manager | Admin |
|-------------|----------|---------|----------|--------|---------|-------|
| Own company account | Own only | No customer identity realm | No | No general access | **Assigned clients only** | All |
| Quote requests, specs, uploaded artwork | Own only | **Only explicitly assigned cases and customer-service context** | Only fields/files required for an active assigned job | Only production context required to supervise assigned jobs | **Assigned clients only** | All |
| Quote drafts and prices | No (sent quote versions only) | No draft/edit or price authority; customer follow-up only | **Never** | **Never** | **Assigned clients only**, with quote capability | All |
| Orders and order history | Own only (customer-safe progress) | Customer-service context for assigned cases only | Only context needed for own active job | Production context needed for delegated jobs | **Assigned clients only** | All |
| Production jobs and queues | No | **No production assignment or general job queue; approved-release queue only** | **Own active assigned jobs only** | Jobs delegated by the Manager, for supervision and Designer coordination | Jobs for assigned clients' orders and operational oversight | All, across all three categories |
| Designer workload and skills | No | No | Own only | Shared Designers' skills, work availability and workload for selecting available Designers, including their Active/Inactive login-state badges | Designer Active/Inactive login-state badges, Leader ownership and overall workload for assigned clients | All, plus performance reports |
| Working files and drafts | No | Intake files and approved versions only, for assigned cases | Assigned jobs only | Files required for supervised production jobs | Assigned clients only | All |
| Approved deliverables | Own only | **Approved version only, for authorized customer release** | No | Only where needed to supervise a job | Assigned clients only | All |
| Internal notes and contact logs | No | Support notes/contact records for assigned cases only | No | Internal production notes for supervised jobs only | Assigned clients only | All |
| Customer-visible messages | Own thread | Assigned customer cases only | No | No | Assigned clients only | All |
| Job comments and clarifications | No | No production-only comments; customer-service notes only | Own jobs | Jobs delegated within Manager scope | Assigned clients' jobs | All |
| Manufacturing partner identity, partner orders and handoff packs | No (progress only) | **Never** | **Never** | **Never** | Assigned clients only | All |
| Partner cost (PKR) | **Never** | **Never** | **Never** | **Never** | **Never** | **Admin only** |
| Pricing mode on a quote line (Priced or Free trial) | Sent quote versions only | **Never** | **Never** | **Never** | Assigned clients; only Manager or Admin can set it | All |
| Staff, roles, skills, client/job assignments | No | No | No | No (may see assignment records for delegated jobs only) | No (may see own client assignments only) | All; Admin-only to change |
| System configuration and audit trail | No | No | No | No | No | All |


### 5.2 Customer identity is minimized for Designers

By default a Designer sees a **customer code** (for example `C-0142`) and the job packet, not the customer's company name, contact details or commercial terms. Admin can switch this per policy if staff need the name (see Open Question Q3). Designers never see prices, quote totals, discounts, payment terms or other customers. A Leader sees only the production context required to supervise delegated jobs.

### 5.3 Manager-to-client assignment (new, Admin-only)

A Manager's client visibility is defined entirely by Admin-made assignments. This client-scope boundary is separate from the internal production reporting chain: Manager assigns jobs to Leaders; Leaders assign/coordinate the named Designers.

- Admin assigns one or more **customer accounts** to a Manager. Assignment is manual.
- A client can have **one primary Manager** and optional **cover Managers** (for leave and coverage). Cover assignments can have an end date.
- Everything under that customer account follows the assignment: requests, quotes, orders, jobs, files, messages, contact logs and notes. A Manager has no access to anything else.
- **Unassigned clients** are visible only to Admin. A new customer who signs up and submits a quote request appears in the Admin "Unassigned clients" queue. Admin gets a notification and assigns a Manager. Until then the request waits and the customer sees "Received — a team member will be in touch".
- **Reassigning or removing** a client takes effect immediately. The old Manager loses access at once. Open jobs stay in place. History, activity and past assignments are preserved.
- Each assignment records who made it, when, why, and when it ended. It is audited.
- A Manager can see their own assignments (read-only). They cannot assign themselves or each other. Support case access is separate from Manager client assignments: cases are explicitly assigned to Support, and the assignment grants only the request, customer communication context and approved-release action required for that case. It does not confer Manager client-wide visibility or production assignment authority.

### 5.4 Enforcement layers

Every protected action must pass all four, as defined in security.md: verified server session, server-side authorization, PostgreSQL RLS, Storage policy. Manager access requires an active Manager-to-client assignment. Support access requires an explicit Support case assignment and the specific Support permission for the requested action; neither scope may be inferred from the other.

## 6. Journey and status ownership

The commercial and status model in architecture.md (§5, §7) is unchanged. In brief:

1. Customer submits a category-specific Quote Request with files. Status `submitted`.
2. It lands in the assigned Manager's inbox (or the Admin Unassigned queue).
3. Manager reviews, contacts the customer, records the contact, asks for missing information.
4. Authorized Manager sets the price manually and sends a quote version. Sent versions are immutable.
5. Customer accepts, declines or asks for clarification on that exact version.
6. Acceptance atomically creates exactly one Order.
7. Manager plans production jobs per order item and assigns each job to a Leader.
8. The Leader assigns or coordinates the named Designer shown in the **Designer** field. Designers produce and submit work in **For Digitizer’s/Vector Team**. The Leader performs the first completeness check; the Manager retains final operational review/approval for assigned clients. For Patches, Designers prepare artwork and proof; after customer proof approval, the Manager handles partner fulfilment and QC (see §7.5).
9. Order completes. Admin sees all of it throughout.

**Turnaround is quoted per quote line/design.** There is no fixed turnaround table and no guaranteed standard duration. After reviewing the artwork, Support (or Owner/Admin when creating the quote) sets the turnaround for each quote line. Digitizing is typically completed in under 24 hours, but that is an operational observation—not a customer promise or guaranteed SLA. The exact accepted turnaround is copied to the corresponding order item; production-job due times default from it, and any Manager override is recorded with a reason. Patch-line turnaround includes in-house preparation, partner lead time, Meridian receiving/QC and dispatch planning.

**Business clock.** The business time zone is US Central time (`America/Chicago`). Quote expiry, turnaround and job due times are stored in UTC and shown in Central time by default, so staff in different locations read the same deadline. Turnaround and reminders count **business hours**, not clock hours, using the Admin-configured business days, hours and holiday calendar. A blocked job pauses its own business-hours clock only while the recorded blocking condition is active.

**Currency and pricing.** All customer-facing quote lines, totals and shipping lines are in USD. Support prepares, prices and sends the quote for its assigned request; Owner/Admin may create a quote when necessary. The customer is notified to review and accept, decline or request clarification on that exact immutable quote version. Manager review is used only for configured escalations. The line-pricing dropdown offers normal pricing and, for an eligible first Digitizing Order, Free Trial to Support only. Free Trial is Digitizing-only, one design line, $0.00, and unavailable to customers, Senior Sales, Managers and Owner-created quotes. See §57.4 for eligibility and consumption.

**Shipping rule:** Shipping is a separate USD line in the quote. The Manager or Admin/Owner may set it to a chargeable amount or choose **On us**. When covered, the customer-facing line is $0.00 and labelled “On us”; no duplicate shipping charge may be added later during partner fulfilment or dispatch. The partner's manufacturing cost remains a separate PKR record visible only to Admin/Owner.

## 7. Requirements

Priority: **P0** cannot ship without it. **P1** fast follow. **P2** design for it, do not build yet.

### 7.1 Customer surface (`/portal/`)

**User stories**
- As a shop owner, I want to request a quote for one category with all my artwork so that I get a price without email back-and-forth.
- As a customer, I want to see exactly which quote version I am accepting so that the price I accept is the price I get.
- As a customer, I want to approve or comment on a proof before production starts so that I do not receive the wrong product.
- As a customer, I want to download approved files and see simple progress so that I do not need to ask for updates.
- As a customer, I want to request a change to delivered work so that revisions are tracked against my order.

| Req | P | Requirement | Acceptance criteria |
|-----|---|-------------|---------------------|
| C1 | P0 | Quote Request journey for Digitizing, Vector Artwork, Patches as defined in architecture.md §4 | Given a signed-in customer, when they submit, then one request is saved with items and files, no price is shown, and no Order exists |
| C2 | P0 | Quote view with accept / decline / clarify on a specific sent version | Given a sent, unexpired version, when the customer accepts twice or concurrently, then exactly one Order exists |
| C3 | P0 | Order progress derived from order and job events; internal statuses hidden | Customer never sees job comments, assignees, Designer names or internal statuses |
| C4 | P0 | Approved deliverables download via short-lived signed links | A working file or unapproved submission cannot be downloaded by the customer by any path |
| C5 | P0 | Proof review for Patches: approve or request changes | Given a published proof, when the customer requests changes, then the Manager is notified and production does not proceed until a proof is approved |
| C6 | P1 | Proof review for Digitizing sew-out images (setting per service, off by default) | Admin can turn the gate on per category; when on, delivery waits for approval |
| C7 | P1 | Change request on delivered work, linked to the order item | Creates a tracked revision job request for the Manager to accept as free or billable |
| C8 | P1 | Reorder / "same design, new size or quantity" from a past approved design | New request prefilled from the earlier item and files; still goes through quote-first |
| C9 | P0 | Company profile and members within the same company only | Member of Company A never sees Company B data |

### 7.2 Production roles: Designer and Leader (`/production/`)

**User stories**
- As a Designer, I want one screen with everything needed to do the job so that I do not hunt through emails and files.
- As a Designer, I want to know what to work on next and when it is due so that I do not wait or guess.
- As a Designer, I want to ask a question without contacting the customer so that I can keep moving and stay out of customer contact.
- As a Designer, I want clear, structured revision feedback so that I fix the right thing the first time.
- As a Designer, I want to reuse earlier approved work for the same client so that repeat jobs are faster.

| Req | P | Requirement | Acceptance criteria |
|-----|---|-------------|---------------------|
| D1 | P0 | **My Queue**: only my active assigned jobs, ordered by due time and priority, rush flagged, with a clear "Next up" | Designer sees no unassigned or other people's jobs, by UI, API or database |
| D2 | P0 | **Job Packet**: one screen with specs, artwork, instructions, required output formats, due time and dependencies | All category-specific fields from the accepted order item appear; no price or customer contact data appears |
| D3 | P0 | Download job packet as one bundle (specs sheet plus input files) | Bundle contains only that job's permitted files |
| D4 | P0 | **Submit Work** with required deliverable slots by job type; submission is blocked until required slots and checklist are complete | Cannot submit with a missing required format, sew-out image or design sheet (Digitizing); missing output format (Vector); missing proof or production record (Patches) |
| D5 | P0 | Immutable file versions; a later upload never overwrites an earlier one | Re-submission creates version n+1; version n remains retrievable by authorized staff |
| D6 | P0 | Submission and revision loop: Designer cannot approve own work | Review requires a different authorized user |
| D7 | P0 | **Ask a question**: raises a clarification through the Leader to the Manager; job can be marked Blocked with a reason and the clock paused | Designer has no way to message the customer; Leader coordinates first and Manager sees order/customer-level questions in their queue |
| D8 | P0 | Structured revision requests with reason codes, notes and pointers to the earlier version | Revision returns to the same Designer by default and is visibly prioritized |
| D9 | P1 | Self-QA checklist per job type (see production-workflow.md) | Checklist results are stored with each submission version |
| D10 | P1 | Related approved work for the same client attached automatically to the packet | Only files from that client's own earlier approved work, only for assigned jobs |
| D11 | P1 | Time entries per job (start/stop or manual) feeding standard times | Manager and Admin can see estimated vs actual per job type |
| D12 | P1 | Availability and capacity (working hours, leave) | Assignment suggestions respect availability |
| D13 | P1 | Dependency auto-release: when an upstream job is approved, its approved outputs attach to the downstream job and the owner is notified | Downstream job moves from waiting to queued without manual steps |
| D14 | P2 | Batch operations (multi-format export checklist, multi-variant jobs) beyond the basics | — |

### 7.3 Manager surface (`/manager/`)

**User stories**
- As a Manager, I want to see only my assigned clients so that my queue is focused and other clients' data stays private.
- As a Manager, I want to turn a request into a priced quote and send it so that customers decide quickly.
- As a Manager, I want to split an order into jobs and assign each job to the right Leader so that the Leader can coordinate the named Designer without delay.
- As a Manager, I want to see workload and due times so that I can avoid overload and late work.
- As a Manager, I want to review submissions against a checklist so that quality is consistent.

| Req | P | Requirement | Acceptance criteria |
|-----|---|-------------|---------------------|
| M1 | P0 | Every Manager view and query is scoped to Admin-assigned clients | Manager A cannot read, search, count or download anything from a client not assigned to A, including by guessed IDs |
| M2 | P0 | Assigned-client oversight, quote escalation/review when required, contact history and missing-information visibility | Manager sees only assigned clients; Support remains the routine quote creator/sender |
| M3 | P0 | Manager quote escalation controls only; no routine quote-authoring workflow | Manager involvement follows configured escalation policy; formal quotes are created/sent by Support or Owner/Admin |
| M4 | P0 | Order desk for assigned clients | Shows only assigned clients' orders |
| M5 | P0 | Production planner: create and split jobs, set priority, due time, dependencies, deliverable requirements | Jobs are created only from confirmed order items; creation is idempotent |
| M6 | P0 | Manager assigns each job to an enabled, authorized Leader within the Manager's assigned-client scope; the Leader assigns/reassigns the named Designer from the shared Designer list, with visible workload; do not require an Admin-mapped Leader-specific Designer roster | Record both assignments and preserve their history. Staff-account activation, role, skill and client/job scope determine basic eligibility. Show the Designer's Active/Inactive login-state badge to both Leaders and Managers in their authorized Designer views; Admin visibility remains open. The badge is informational only and must not gate assignment solely because someone is Inactive. Derive it from whether the Designer currently has a valid authenticated session; availability/capacity rules are specified by Q19 |
| M7 | P0 | Leader performs first completeness check; Manager review queue approves or returns work for revision with reason codes | Submitter cannot approve own work; approval publishes only approved deliverables to the customer |
| M8 | P0 | Leader coordinates production clarifications; Manager owns order/customer communication and relays approved instructions | Designer questions route through the Leader to the Manager; customer-visible messages stay separate from internal notes |
| M13 | P0 | Turnaround on each quote line; accepted turnaround sets the job due-time default | Given an accepted quote with a stated turnaround, when jobs are created, then each job's due time is prefilled from it; manual changes are logged with a reason |
| M14 | P0 | Partner order management for Patches (see §7.5) | Manager can create, send-record, track, receive, QC and dispatch one partner order for an assigned confirmed Patch order; that partner covers the order's approved design items |
| M15 | P0 | Handoff pack builder for the manufacturing partner | Pack contains only approved specs and artwork; no customer name, contact or price |
| M16 | P0 | Free Trial is available only to Support for one Digitizing design on the customer's first Digitizing Order. Previous Patch/Vector orders do not disqualify; any prior Digitizing Order does. | Eligibility is checked automatically before the service form; Free Trial appears in Support's Price dropdown only when eligible and Digitizing is selected. Draft/sent/declined/expired quotes do not consume eligibility. First accepted Digitizing Order consumes the opportunity whether priced or free. Enforce atomically at acceptance; no customer, Senior Sales, Manager or Owner-created quote can select it. |
| M17 | P0 | Support sees read-only Free Trial eligibility before preparing a quote; Senior Sales can see customer-facing trial/order history for assigned accounts | Eligibility is based on verified business identity and prior Digitizing Orders, not prior Patch/Vector orders or draft quote creation. Trial-to-paid reporting is derived from canonical quote/order records. |
| M18 | P0 | Quotes and orders are in USD; Support prices each line and sends the immutable quote for customer approval | A quote cannot be sent in another currency; the customer notification is created after the version is saved. Owner/Admin may create quotes exceptionally. |
| M19 | P0 | Prevent duplicate customer accounts and enforce first-Digitizing-Order Free Trial eligibility across the verified business identity | Preserve one verified business/customer account and additional member profiles. Hold matching/ambiguous signups for Admin verification without disclosing or automatically joining an existing account. Prior Patch/Vector orders do not disqualify; any prior Digitizing Order does. A paid first Digitizing Order consumes eligibility; a quote draft or declined quote does not. |
| M20 | P0 | Shipping is a separate USD line on each quote version; a Manager with quote capability or Admin/Owner can set a chargeable amount or On us | Given chargeable shipping, the amount appears as its own line and is not part of item totals. Given On us, the customer line shows $0.00 labelled "On us", stores a $0.00 charge, and no shipping amount is added at fulfilment or dispatch. Any change creates a new quote version. Customers see the mode only on quote versions sent to them; Designers never see it |
| M9 | P1 | Designer assignment suggestions for Leaders (skills, workload, availability, familiarity with the client's designs) | Suggestion is advice only; Leader confirms within the Manager-delegated job/client scope |
| M10 | P1 | Late-work and at-risk alerts (due-time thresholds) | Manager is notified at configured points before a job is late |
| M11 | P1 | Throughput view for own clients: cycle time, revision rate, on-time rate | Counts are derived from canonical records, scoped to assigned clients |
| M12 | P2 | Admin-configured rules may auto-assign jobs to Leaders on a Manager's behalf; they never bypass the Leader-to-Designer assignment step | Each Manager-to-Leader assignment is recorded with the rule that made it; the Leader still assigns/coordinates the named Designer |

### 7.4 Admin surface (`/admin/`)

**User stories**
- As Admin, I want to assign each client to a Manager so that Managers see only their clients.
- As Admin, I want to see every client, order and job across Digitizing, Vector and Patches so that I know the true state of the business.
- As Admin, I want to create and deactivate staff and set skills so that access always matches who works here.
- As Admin, I want every sensitive action logged so that I can answer who did what and when.

| Req | P | Requirement | Acceptance criteria |
|-----|---|-------------|---------------------|
| A1 | P0 | **Client assignments**: assign, change and end Manager-to-client assignments; primary and cover; Unassigned clients queue | Assignment change takes effect immediately; audit event recorded; Manager access follows |
| A2 | P0 | Staff lifecycle: invite, set identity kind, distinct Manager/Leader/Designer roles, skills, capabilities, deactivate | Deactivation removes access and revokes sessions; Designer production skills remain separate from role grants |
| A3 | P0 | All-records overview: requests, quotes, orders, jobs, files across all clients and all three categories | Counts match canonical records; filters by client, Manager, category, Designer, status |
| A4 | P0 | Admin can read all, but cannot bypass domain rules | Admin edits to quotes, orders and jobs use the same operations and are audited |
| A5 | P0 | Audit and security event viewer | Role changes, assignments, price changes, acceptance, approval, deletion and visibility changes appear with actor and time |
| A6 | P0 | MFA required for Admin and Manager | Login without MFA is refused for these roles |
| A7 | P1 | Service form options and per-category gates (for example proof approval on or off) | Config changes versioned and audited |
| A8 | P1 | Capacity and performance reports across all Designers | Derived from canonical records |
| A9 | P1 | Designer customer-name visibility policy (§5.2) | Setting applies to the Production surface immediately |
| A10 | P2 | Assignment rules for Manager and job routing | See M12 |

### 7.5 Outsourced patch production (Manager-run)

Patches are manufactured by an outside partner. The platform's job is to prepare the order well, track it, and give the customer honest progress.

**Flow for each confirmed Patch order (one partner per order, covering its approved design items)**

1. **Prepare (Designers, `patch_prep`).** Artwork clean-up or vectorising, patch digitizing where the construction needs it, and a mockup/proof. This is a normal production job and follows production-workflow.md.
2. **Customer proof approval.** Manager publishes the proof; the customer approves or requests changes (C5). A change loops back to step 1.
3. **Handoff pack.** After all required design proofs are approved, the system assembles one order-level pack containing approved outputs and every design item's specs: construction, size, shape, quantity, backing, border, colours and Pantone references, and artwork. It contains no customer name, contact details or price.
4. **Partner order (Manager).** Manager records the partner, partner reference or PO number, agreed lead time, and when and how the pack was sent. Admin/Owner separately records the partner cost in PKR; Managers never see it. In this version the pack is sent outside the platform (for example by email) and recorded here. Exactly one partner is selected for a confirmed Patch order, covering all of its approved design items. A different partner may be selected for a different Patch order; no payment is made through the platform.
5. **Tracking.** Partner confirmation, in production, shipped, tracking details.
6. **Receiving and quality check (Manager).** Quantity count, quality result and photos. Outcomes: accepted, partially accepted, or rejected with a partner issue record and remake/refund decision handled by the Manager.
7. **Dispatch to customer.** Carrier, tracking and ship-to recorded. Customer sees tracking and "delivered".

**Partner order statuses:** `draft → ready_to_send → sent → partner_confirmed → in_production → shipped_by_partner → received → qc_passed → dispatched → delivered`. Also `on_hold`, `issue_open` and `cancelled`, each with a reason. Customer-visible progress is derived from these, in plain words.

**Honest disclosure (project rule).** AGENTS.md requires clearly distinguishing in-house services from partner-manufactured products. The customer portal labels patch items as "Made by our manufacturing partner" and does not imply in-house production. The partner's name is not shown to customers or Designers.

| Req | P | Requirement | Acceptance criteria |
|-----|---|-------------|---------------------|
| V1 | P0 | Partner directory (name, contact, capabilities, typical lead time, notes); Admin-managed, Manager-readable for assigned clients' work | Designers and customers cannot read it |
| V2 | P0 | One partner order per confirmed Patch order, with the statuses above | Cannot reach `sent` until every required design item has an approved prep job and customer proof; that order's design items use the same selected partner |
| V3 | P0 | Handoff pack generated from approved outputs; recorded when sent | Pack excludes customer identity and price; sending is logged with actor and time |
| V4 | P0 | Receiving and QC record with quantity, result and photos | Failed QC opens an issue and does not mark the order item delivered |
| V5 | P0 | Dispatch and tracking record visible to the customer in customer-safe wording | Customer sees carrier, tracking and status; never partner identity or cost |
| V6 | P0 | Partner cost recorded per partner order in PKR, entered and visible by Admin only. It is a tracking record; no payment happens in the platform | Managers, Designers and customers cannot read it by UI, API, export or database. Managers see the USD order price they set, never the partner cost |
| V7 | P1 | Late-partner alerts against the agreed lead time | Manager is alerted before and when a partner order is late |
| V8 | P1 | Partner performance view: on-time rate, QC pass rate, remake rate | Admin sees all partners; Manager sees only assigned clients' orders |
| V9 | P2 | Partner portal (partner sees only their own orders and handoff packs, uploads proofs and tracking) | Strictly scoped to that partner's orders |

## 8. Data model additions

These are additions to architecture.md §6. Exact columns are confirmed in Phase 0.

| Entity | Purpose |
|--------|---------|
| `profiles.identity_kind` | `customer` or `staff`; set at creation; never user-editable |
| `manager_client_assignments` | Manager ↔ customer account; primary/cover; status; assigned_by, assigned_at, ended_at, reason |
| `staff_availability` | Working hours, leave, daily capacity |
| `job_deliverable_requirements` | Required output slots per job (format, file type, purpose) |
| `job_checklists` / `job_checklist_results` | Checklist definition per job type and results stored with each submission |
| `job_assignments` | Manager-to-Leader job ownership plus Leader-to-Designer production assignment history; each relationship records actor/time and active state |
| `job_clarifications` | Designer → Leader → Manager questions and answers; separate from customer messages |
| `job_revision_requests` | Reviewer feedback with reason codes, linked to the submission version |
| `job_time_entries` | Start/stop or manual time per job |
| `proofs` / `proof_decisions` | Customer-visible proof versions and the customer's decision |
| `design_lineage` | Links related items across orders for the same customer account, for reuse |
| `assignment_rules` (P2) | Admin-defined routing rules |
| `partners` | Outsourced manufacturing partners; Admin-managed |
| `partner_orders` | One per confirmed Patch order: selected partner, reference/PO, agreed lead time, status and reason fields; Manager-visible by client assignment. Holds no cost. A different Patch order may use a different partner |
| `partner_order_costs` | Partner cost in PKR per partner order; entered and readable by **Admin/Owner only**, separate so Manager/Support policies never touch it; no partner payments |
| `quote_version_items.pricing_mode` | `priced` or `free_trial`; `free_trial` allowed only for the one-time Digitizing welcome trial on one design per verified business account (server check plus database constraint), amount must be 0 for a trial and above 0 for priced; copied onto `order_items`; no discretionary second-trial override |
| `quote_versions` shipping line | `shipping_mode` (`chargeable` or `on_us`) and the USD shipping amount on each immutable version. A check constraint requires $0.00 when `on_us`. Copied to the accepted order snapshot. It is a header line, not an item line, so it cannot double-count |
| `customer_identity_groups` / `customer_identity_signals` | Stable verified business-identity key and the disclosed, verified business/contact evidence used to prevent duplicate customer-account creation. One verified business identity maps to one canonical customer account; additional people are members of that account. Duplicate/ambiguous signup attempts are held for Admin verification, not automatically merged or granted access. |
| `trial_grants` | Immutable record of the single automatic Digitizing welcome Free trial for the verified business identity, linked to its quote line, identity key, actor and redemption event. A second/discretionary Free trial grant is prohibited. |
| `partner_handoffs` | The generated handoff pack (immutable snapshot of approved specs and files), when and how sent, by whom |
| `receiving_checks` | Quantity, QC result, photos, issue/remake notes |
| `shipments` | Carrier, tracking, ship-to, dispatched and delivered times; customer-visible subset |
| `order_items.turnaround` / job `due_at` | Accepted per-line turnaround (snapshot from the quote version) and the job due time derived from it using the US Central business calendar; timestamps remain UTC |

Row access for Manager-scoped tables uses an active `manager_client_assignments` row for the parent customer account. This check is applied to every child table (items, quote versions, orders, jobs, files, messages, interactions), not only the top-level request.

## 9. Success metrics

Baselines are measured first; the targets below are proposals to confirm after two to four weeks of real data.

**Leading (days to weeks)**
- Quote request completion rate: requests started vs submitted.
- Time from submission to first Manager contact or quote sent.
- Job packet completeness: share of jobs submitted without a clarification request (proposed: improve steadily; set target after baseline).
- Designer idle time between assigned jobs, with Leader and Manager workload context.

**Lagging (weeks to months)**
- First-pass approval rate (submitted work approved without revision).
- Revision rate per job type.
- On-time delivery rate against the job due time.
- Quote-to-order conversion rate.
- Free trial to paid conversion: share of clients with a free trial who place a priced order afterwards.
- Average cycle time per job type and per category.
- Partner on-time rate against the agreed lead time, QC pass rate and remake rate (Patches).

**Security and integrity (must be 100%)**
- Cross-surface and cross-client denial tests pass.
- Zero duplicate Orders or Jobs from retries.
- Zero Manager reads of unassigned clients in audit sampling.

## 10. Open questions

| # | Question | Owner | Blocking? |
|---|----------|-------|-----------|
| Q1 | **Resolved:** Leaders choose from the shared Designer list for work assignment; no Admin-mapped Leader-specific Designer roster is required. The shared Designer list shows an informational Active/Inactive badge to both Leaders and Managers, based on whether the Designer currently has a valid signed-in session; Admin visibility is proposed in Q19 for Owner review. The badge never gates assignment. | Business | No |
| Q2 | ~~Who prices quotes?~~ **Resolved:** Managers set the price (USD) and the customer is notified to approve. Admin can still withhold the quote capability from a specific Manager. | Business | No |
| Q3 | Should Designers see the customer's company name? Default: customer code only. | Business | No |
| Q4 | Which services need a customer proof gate? Default: Patches on; Digitizing off. | Business | No |
| Q5 | **Resolved — edits and full replacement:** A small post-delivery change stays on the original Order and OR reference through its linked Edit/revision workflow. A full replacement, only when necessary, creates a separate official replacement Order with a new OR reference linked to the original Order. Preserve both records and their history; a new OR is not automatically a new sale or charge. Out-of-scope work still requires a separately quoted and accepted change. | Business | No — no-charge replacement authorization must follow the canonical Order-creation rule |
| Q6 | ~~Service turnaround targets.~~ **Resolved:** turnaround is quoted separately per quote line after seeing the artwork; digitizing is typically under 24 hours as an operational observation, not a guarantee. No fixed table. Time zone is **US Central**. Turnaround counts **business hours**, not clock hours, using the Admin-configured calendar. | Business | No |
| Q7 | ~~In-house or partner factory?~~ **Resolved:** patches are outsourced to a manufacturing partner. Remaining detail in Q10–Q13 below. | Business | No |
| Q10 | ~~How many partners?~~ **Resolved:** one partner per patch order, and it can be a different partner on different orders. Partners are not paid through the platform. | Business | No |
| Q11 | ~~Where do finished patches ship: partner direct, or via Meridian for a quality check first?~~ **Resolved:** via Meridian — patches are received, quality checked at Meridian, then shipped with carrier/tracking. The shipping charge is shown to the customer as a separate line and can be set "On us" by Owner or Manager. | Business | No |
| Q12 | **Resolved — online sample approval:** When a patch sample is required, the normal customer review method is a high-resolution photograph of the actual physical sample, uploaded to the authenticated portal for online approval or change request. Do not routinely ship a sample to the customer. The Manager controls the sample step; disclose and obtain acceptance for any customer charge before incurring it. Meridian still receives the finished patch order and performs its own physical receiving/QC before customer dispatch. | Business | No |
| Q13 | ~~Who may see partner cost?~~ **Resolved:** Admin only. Managers see and set the USD order price only. | Business | No |
| Q14 | ~~Is Free trial available for Vector Artwork lines too?~~ **Resolved:** No. Free trial is Digitizing only; Vector Artwork lines are always Priced. | Business | No |
| Q15 | ~~Any limits on free trials (one per client, a size cap, a delivery restriction)?~~ **Resolved:** Exactly one automatic welcome Free trial for one eligible Digitizing design per verified business/customer account. No second or discretionary Free trial is allowed, including for another user/member of the same business. No size cap or delivery restriction. Vector Artwork and Patches never receive a Free trial. Manager sees the business-level entitlement/redeemed status as read-only; duplicate signup attempts are handled under Q16. | Business | No |
| Q8 | ~~Currency.~~ **Resolved:** customers in USD, partner cost in PKR (internal only). Still open: quote terms and file size limits. Final review/release authority is handled specifically by Q22 and Q27. | Business | No (already listed in implementation-plan Phase 0) |
| Q9 | **Resolved — separate staff roles:** Each staff identity has one primary operational role only: Manager, Leader or Designer. Do not combine roles or provide a role switcher. Admin manages each role's capability profile and may enable/withhold specific capabilities within that role (for example, quote authority for a Manager) without granting another role. Access is still limited by client/job assignment and enforced server-side. Support and Admin remain distinct roles. A person cannot approve their own submitted work. Customer and staff realms remain separate. | Business / Admin | No |
| Q16 | **Resolved — one account per business:** Each verified business has one customer account and exactly one Digitizing welcome Free trial entitlement. Individual employees/contacts join as members of that company's existing account; they do not create separate customer accounts or obtain separate trial eligibility. Detect possible duplicates before account creation using verified business registration details where available, otherwise multiple independent verified business/contact signals including a verified contact channel. Ambiguous matches go to Admin; no automatic account merge, membership grant or disclosure of an existing account. Admin verifies membership or a genuinely separate business and records the reason/audit. No hidden fingerprinting. Vector Artwork and Patches have no Free trial. | Business / Admin | No |
| Q17 | Which client users receive notifications, and can customers turn off milestone emails? Proposed default (notifications.md §5): the submitting user and the company's account owner(s) receive customer notices. Milestone emails (#26, #42, #43, #50) can be turned off; Action, Security, quote-ready, files-ready and shipped notices cannot. | Business | No (proposed default applied) |
| Q18 | Is "Owner" a separate role from "Admin"? The documents use "Admin/Owner" for one role. Proposed default: they are the same role with the same permissions. | Business | No (proposed default applied) |
| Q19 | **Partly resolved. Settled:** Active/Inactive is a session-derived informational badge, separate from staff-account activation and work availability; Inactive alone does not prevent assignment. **Proposed default — Owner confirmation required:** Admin also sees the same session badge in staff administration. Explicit approved leave/unavailable periods block new assignments; off-shift and over-capacity are warnings, not hard blocks, and a Leader/Manager may override with a recorded reason. Availability windows and estimated workload are separate from login presence. Do not add `last_seen_at`, a heartbeat or a timer. | Business / Admin | **Yes for Phase 5 assignment-picker/eligibility rules** |

### 10.1 Partner voice-note workflow additions — source interpretation

**Source reviewed:** All text files inside `WhatsApp Audio 2026-12-20 at 2.28.12 AM_summary.zip`, including Otter summaries and Roman Urdu transcripts. The ZIP contains exactly one image asset, `meridian-stitchworks-horizontal.webp` (the Meridian horizontal logo). It contains no numbered portal screenshots, Designer screenshots, video files or original playable audio. The transcripts are phonetic and sometimes distorted; the following is the cautious English interpretation, not a claim that unclear words were recovered exactly.

| Recording | What the partner appears to be saying | Platform meaning |
|---|---|---|
| Dec 20, 2:28:11 AM | Show examples of a portal/website with pictures or other media so the desired screens can be explained. | Obtain the referenced portal and Designer-screen visual examples before finalizing detailed screen layouts. |
| Dec 20, 2:28:12 AM (1) | Customer work/details arrive by email. Support records the email information and uploads/enters it into the website. The website generates a number and shows the details. Support assigns the work to someone; the assigned person's profile shows the work, instructions and comments. A Leader checks it; the submitted work returns to Support, which checks it and releases it. | Support-originated external intake, a generated request reference, visible assigned work/job packet, Leader check, and a Support review/release handoff. |
| Dec 20, 2:28:12 AM (short) | Designer creates and uploads the design/work. Support then releases it, apparently making it available on the website and sending it to the client's email. | Designer submission followed by Support-controlled release and customer delivery. The delivery method needs a security decision. |
| Dec 20, 2:28:12 AM (2) | The Manager should be shown numbered screenshots/video explaining what the Digitizer sees and how that screen works. | The Designer workspace must be reviewed against the partner's actual visual examples; none were included in this ZIP. |
| Dec 20, 2:28:13 AM (3) | Separate employee and Leader profiles are mentioned, along with a Support profile. Support appears able to change a name/assignee or assign work. PayPal/cards are also mentioned, but the transcript is unclear. | Clarify Support's role and exact assignment authority; treat payment processing as unconfirmed. |
| Dec 20, 2:28:13 AM (1) | Website errors, repeated testing/fixes, trust and funds/payment being held or delayed are discussed. | A general expectation for repeated end-to-end testing is apparent. No specific payment workflow can safely be inferred. |
| Dec 20, 2:28:13 AM (2) and short 2:28:13 AM recording | A meeting is suggested to explain details and structure. | No additional implementable feature is clear from these transcripts. |
| Oct 6–7 WhatsApp Ptt files | Apartment occupancy and apartment-logo design. | Unrelated to Meridian; excluded. |

**Candidate operational sequence described by the partner**

1. Customer sends work/details by email.
2. Support receives the email, records the details and uploads/enters the work and its files into the website.
3. The website generates a durable reference and displays the record.
4. Support records and routes the customer-service case to the responsible Manager; the Manager assigns the production job to a Leader, and the Leader assigns or coordinates the Designer. The employee's own profile displays the permitted job details, instructions, files and comments.
5. Designer creates the requested work and uploads a versioned submission.
6. Leader checks completeness; Manager performs final quality review and approval.
7. Support receives only the Manager-approved version in the case-scoped release queue and performs the separate customer-publication/notification action.
8. The approved version becomes available through the secure Customer Portal. Email remains a notice channel; attachment or signed-file-link delivery is not approved.

This is a **candidate operational workflow**, not an approved replacement for the commercial lifecycle. In Meridian, the initial record should remain a Quote Request/intake reference unless the Owner explicitly changes the rule. It must not become a confirmed Order merely because Support has entered it or a number has been generated. The official Order still requires acceptance of the exact sent quote version.

**What this means for the existing product design**

- Add Support-created inbound-email intake as a possible entry path into the same canonical Quote Request service, not as a parallel order system.
- Generate the existing canonical Quote Request reference on successful save and show it to Support; do not invent a separate reference/order-number namespace.
- Show assigned production work in the Designer's existing My Queue and Job Packet, including instructions and comments needed for that job.
- Support does not assign or reassign production jobs. Support routes customer-service cases to the responsible Manager; the existing Manager → Leader → Designer production chain remains intact.
- Add a **Submissions Awaiting Support Release** queue for exact versions that have passed Leader completeness check and Manager final quality approval. Support can publish and notify but cannot change the approval decision or release an unapproved or superseded version.
- Treat the short transcript's client-email wording as a delivery-channel question. Existing secure delivery remains portal-first; email attachment or signed-link delivery is not approved.
- Keep the existing no-online-payment MVP until the PayPal/card wording is clarified.

**Source limitations:** the original audio-transcript ZIP contained only the Meridian horizontal logo, not the referenced screenshots. A separate follow-up archive, `web.zip`, has now supplied nine USA Digitizers reference screenshots; their contents and implications are documented in §12. The screenshots do not include the original audio/video recordings.

The following questions remain open only for the specific matters stated in their rows. Round 23 records recommended defaults for Q21/Q22 and screenshot decisions Q29/Q31–Q33; those defaults guide the design unless the Owner changes them.

| # | Question | Current conflict / decision needed | Blocking? |
|---|---|---|---|
| Q20 | **Resolved - email-originated intake:** Support may enter customer work received by email as a canonical Quote Request, but only after the sender is matched to a verified customer account/member under Q24. The same Quote Request creation operation, validation, reference, audit and notifications are used as portal intake. No confirmed Order is created. | Business / Admin | No; Round 24 |
| Q21 | **Resolved — Support is a distinct least-privilege staff role** in the existing Manager workspace, not a Manager capability or fifth surface. Support works only on explicitly assigned customer-service cases, records customer communication, routes the case to its Manager and cannot assign/reassign Leaders or Designers, alter production ownership, set prices or grant roles. | No; Round 23 |
| Q22 | **Resolved — Support release is a post-approval publication/notification action, not quality approval.** Designer submits → Leader checks completeness → Manager performs final quality approval → Support publishes the exact approved version to the Customer Portal and triggers the customer notice. Support cannot approve, alter the approved version or release an unapproved version. | No; Round 23 |
| Q23 | **Resolved - email notice:** Release and file-ready emails contain a normal first-party Customer Portal link to the relevant record. The link is a navigation aid, not an access token; the customer must sign in and pass current account membership/RLS checks. No attachments, embedded files or signed Storage URLs. | Business / Security | No; Round 24 |
| Q24 | **Resolved - identity and consent:** Accept a sender-address match only when the inbound email passes the configured provider's message-authentication checks (for example, aligned SPF/DKIM/DMARC) and the exact address is already a verified email belonging to an existing customer account/member. Otherwise verify the sender through a previously verified account-owner/authorized-contact channel and record the confirmation. Email domain, display name, forwarded message or signature alone is insufficient. For a new/unmatched sender, keep the message in a restricted pending-verification intake queue (private/quarantined attachments; Support only); use the standard verified signup/invitation and company-membership flow. Do not create the canonical Quote Request, expose files or grant portal access until identity and membership are verified. Ambiguous identity goes to Admin review. | Business / Security | No; Round 24 defaults; pending-intake implementation must follow this boundary |
| Q25 | Does the PayPal/card mention request online payment processing? | Current first release explicitly has no online payment processing. The Roman Urdu sentence is too garbled to infer checkout, payment-method display or another meaning. | Yes before any payment scope is added |
| Q26 | **Resolved:** Are the visual references available? | Nine screenshots have been provided in the separate `web.zip` archive and are documented in §12. They are reference screens from USA Digitizers, not an approved pixel-for-pixel Meridian design or authority to copy its branding/sample data. Decisions about which behaviors and fields Meridian should adopt are listed in Q28–Q35. | No; reference set received |
| Q27 | **Resolved by Q22:** “Release” means Support's separate customer-facing publication/notification action after Manager approval. It does not mean quote sending, quality approval or direct email attachment delivery. | No; Round 23 |

### 10.2 Recorded defaults from the screenshot review (Round 23 — 2026-12-23)

These six defaults are recorded for planning and implementation unless the Owner changes them. They resolve the specific questions below; they do not resolve unrelated email, identity, reporting or print-sheet decisions.

- **Q21 — Support role (updated Round 57):** Support remains a distinct least-privilege staff role in the existing Manager workspace with explicit case scope. Support owns routine formal quote preparation, pricing, sending and authorized quote conversion for assigned Quote Request cases. It still cannot assign/reassign production jobs, perform Leader checks, give final production approval, or inherit a Manager's client-wide access. After Leader check and Manager approval, Support publishes only the exact approved version.
- **Q22/Q27 — Release:** Designer submission is checked by the Leader, then receives final quality approval from the Manager. Support can publish only the exact Manager-approved version to the Customer Portal and trigger a customer notification. Publication is not approval. No attachment or signed-file-link email delivery is authorized.
- **Q29 — Leader dashboard:** Leaders receive Today and All views of production work delegated to them within the Manager's client scope. “All” means all authorized delegated work, not all company quotes, customers or commercial order records. Any displayed quote/order context is limited to the job packet and excludes pricing and customer-service records.
- **Q31 — Work classifications:** New means first production work for a new design. Edit means a customer-requested alteration to an existing design/scope, not an internal QC correction. Revision means a tracked correction/rework cycle on an existing production job to meet accepted instructions or resolve a review issue. A customer change outside the agreed scope remains a separately reviewed change request and follows the quote-first rule where new billable scope is required. Free is a reporting classification derived from an accepted Digitizing line whose canonical pricing mode is Free trial; it is not a standalone job type or a way to bypass quote pricing rules. Today's Edit Orders is a filter over canonical Orders/Jobs, not a separate store.
- **Q32 — Output variants:** Option A/B/C represents repeatable named output variants for one production job (for example different sizes/formats), not revisions or unrelated alternate designs. Store zero or more variant child records, each with applicable requested and actual specifications (height, width, stitches, colors, trims, sewout, machine) and its own immutable deliverable-file versions. A materially different design is a distinct job; a correction is a new submission/revision version. Do not hard-code A/B/C columns or a maximum of three options.
- **Q33 — Production visibility:** Designers and Leaders see only a safe internal customer code plus the fields and files required for their authorized jobs. They do not see Customer Nick, raw customer/account identifiers, contact details, payment status, balances, prices, quote totals or payment terms. The same field restrictions apply to details, print sheets, reports, exports and downloads.

Round 24 resolves Q20, Q23, Q24, Q28, Q30, Q34 and Q35 with the defaults in §10.3. Q25 remains open: the unclear PayPal/card reference does not authorize payment processing, and the no-online-payment MVP remains in force. These defaults preserve verified customer identity, portal-only file access, quote-first order creation and role-scoped reporting.

Do not implement the conflicting parts until these decisions are recorded. The quote-first invariant, current assignment chain, current approval chain, secure portal file delivery and no-payment MVP remain authoritative in the meantime.

### 10.3 Recorded defaults from Round 24 (2026-12-23)

These defaults complete the intake, email-channel, authentication, reference, reporting and print-sheet decisions prompted by the voice notes and screenshots. They preserve the quote-first lifecycle and least-privilege access model.

- **Q20 — email-originated intake:** Support may enter work received by email as a canonical Quote Request after the sender has been verified and matched to a customer account/member under Q24. It must call the same validated Quote Request creation operation as portal intake, producing the same canonical QT reference, request items, private file metadata, audit events and internal notifications. Record intake_source=email, the Support actor and the verified contact used for the match. It never creates an Order directly.
- **Q24 — unmatched senders and consent:** An incoming email alone does not prove the sender's authority over a customer account. Accept an exact verified email already associated with an existing customer account/member only when the inbound message also passes the configured provider's message-authentication checks (for example, aligned SPF/DKIM/DMARC). Otherwise contact an existing account owner/authorized contact through a previously verified channel and record the confirmation before proceeding. A domain match, display name, signature, forwarded message or sender assertion alone is not enough. For a genuinely new or unmatched sender, place the email in a restricted pending-verification intake queue. Keep any attachments private and quarantined from customer/production access; only authorized Support may inspect them for verification. Use the normal verified signup/invitation and customer-company membership flow. Do not create the canonical Quote Request, expose the files or grant portal access until the identity and membership are verified. Send ambiguous identity cases to Admin review. Do not silently merge accounts.
- **Q23 — customer email links:** File-ready, quote and release notification emails may include a normal first-party HTTPS link to the relevant Customer Portal page. The link is navigation only, never a bearer credential; opening it requires sign-in and current company membership, record authorization and RLS/Storage checks. An expired session returns the customer to sign-in and then to the authorized page. Never attach work files, embed file contents, or put signed Storage URLs or secret access tokens in email. If authorization has been removed, the link displays a no-access state.
- **Q28 — staff login:** Keep verified email plus password as the canonical staff login identifier under the existing MFA, session and server-side authorization controls. The legacy screen's “Username” label does not justify a second login identifier or custom username lookup. A display name/short handle is allowed for the interface and reports, but is not an authentication credential. Never infer a role from a username.
- **Q30 — references:** QT identifies a canonical Quote Request and remains stable across its quote versions; show a sent version as the QT reference plus a version label, not a new QT record. OR identifies the official Order created only when the customer accepts the exact sent Quote Version. VO identifies a Vector Artwork production Job created from an accepted Order Item; it is a reference/read-model label for that Job, not a parallel Vector Order. All prefixes resolve to the canonical request/order/job IDs and their permissions. Other production jobs continue to use the canonical job reference strategy; do not invent duplicate records to reproduce the old screens.
- **Q34 — report rules and scopes:** Report date filters are interpreted in the business time zone (America/Chicago) and converted to UTC boundaries. Production output is credited when the relevant submission first receives Manager final approval, not when a form is opened or a file is uploaded. Count each New or Edit production Job once on its first final approval in the selected range. Count each Revision cycle once when its corrected submission is finally approved; do not count every upload or resubmission as another completed job. Free is a non-additive subset of eligible Digitizing Jobs tied to an accepted Free-trial quote line; it is not added again to the New/Edit total. “All Quotes” counts distinct Quote Requests with a sent quote version in range; “Edit Quotes” counts distinct requests for which a replacement/revised quote version was sent in range; “Quotes Converted to Order” counts distinct accepted Quote Versions that created an Order in range. These quote-funnel metrics belong to Manager/Admin commercial reporting, not Designer/Leader production reports. “Edits on Designer's Original Jobs” counts later Edit jobs linked to jobs originally completed by the selected Designer; show it as relationship/context only, not automatic blame or production credit. Designer sees own production; Leader sees delegated-team production; Manager sees assigned-client production plus authorized quote-funnel metrics; Admin sees all. Support has no general Designer report. Reports are derived read models, not editable counters or employee rankings.
- **Q35 — print-sheet actors and dates:** “Approved By” identifies the Manager who gave final quality approval to the exact submission version shown, with approval timestamp and version. “Sent By” in the legacy sheet is ambiguous; in Meridian label this **Assigned to Designer by** and derive it from the Leader assignment event (actor and timestamp). “Digitized By” identifies the Designer who submitted the approved output variant/version; if a sheet contains outputs from more than one Designer, show each variant's actual submitter rather than forcing a single name. **Customer Release Date** is the Support publication timestamp for that exact approved version in the Customer Portal. A customer download is a separate audit event and must not be inferred from publication. No typed signatures or independently editable actor names; derive actor/time/version from immutable workflow and audit events. Every print/export uses the same row/field authorization as the source screen and Q33.

### 10.4 Round 25–27 operational decisions

**Status:** Q5, Q9, Q12 and Q16 are Owner-confirmed requirements from Rounds 26–27. Round 27 settles Q5's reference treatment: small edits retain the original OR, while a last-resort full replacement creates a new, linked OR. Q19 remains partly resolved and its availability/capacity additions still require Owner approval. These decisions define the business rules; implementation and verification remain separate work.

- **Q5 — edits and full replacement:** For a small customer change after delivery, the Manager reopens the linked Edit/revision workflow against the original order item. It remains under the original Order and keeps the original OR reference. Preserve the delivered version, accepted quote/order snapshot and all activity. A full replacement is the last resort; when a separate replacement Order is genuinely necessary, create a new canonical official Order with a new OR reference explicitly linked to the original Order and record the reason. The original Order, delivered files and history remain intact. A new OR establishes a separate operational record; it does not by itself make the work a new sale or authorize an additional charge. A quality correction/replacement needed to satisfy the accepted brief is not automatically chargeable. An out-of-scope change still requires a separately quoted and accepted change before extra work starts. Every replacement Order must respect the canonical accepted-Quote-Version-to-Order rule; define the no-charge replacement authorization path before implementing it, without creating a manual Order bypass.
- **Q9 — separate staff roles:** Each staff identity has exactly one primary operational role: Manager, Leader, Designer, Support or Senior Sales (Admin remains distinct). Do not combine these roles or provide a role switcher. Admin provisions trusted role grants and capabilities. Support's assigned-case quote authority and Senior Sales' assigned-customer relationship scope are role-specific; do not combine roles or provide a role switcher. Access remains limited by client/job assignments and is enforced server-side. Support and Admin remain distinct roles. A person must never approve their own production submission; another authorized Manager completes final approval. Customer/staff realm separation remains absolute.
- **Q12 — high-resolution photo sample approval:** When a patch sample is required, the normal customer review is a high-resolution photograph of the actual physical sample, uploaded to the authenticated Customer Portal. The customer approves or requests changes online; do not routinely ship a physical sample to the customer. The Manager controls the sample step and records the exact photo/sample version and customer decision. Disclose and obtain acceptance for any customer charge before incurring it. The finished patch order still comes to Meridian for physical receiving and QC before customer dispatch.
- **Q16 — one customer account and one Digitizing trial per business:** Each verified business has one customer account. Individual employees/contacts join as members of that account; they do not create separate accounts or obtain separate trial eligibility. Check verified business registration details where available, otherwise multiple independent verified business/contact signals including a verified contact channel, before creating an account. Hold matching/ambiguous signup attempts for Admin verification; do not automatically disclose an existing account, merge accounts or grant membership. Admin verifies that the requester is an authorized member or that the business is genuinely separate, and records the decision/reason. No hidden fingerprinting. Exactly one welcome Free trial may be redeemed for one Digitizing design per verified business. No second/discretionary Free trial is allowed. Vector Artwork and Patches have no Free trial.
- **Q19 — availability and capacity (still awaiting Owner approval):** Keep Active/Inactive as the session-only informational badge. Proposed: show the same badge to Admin in staff administration. Model work availability separately using configured working windows and explicit approved leave/unavailable periods. Approved leave/unavailable blocks new assignments. Off-shift and estimated-capacity overload show a warning, not a hard block; a Leader or Manager may override with a required reason and audit event. Show workload estimates only to authorized Leaders/Managers and Admin, without exposing another Manager's clients or unrelated job details. Login presence alone never determines assignment eligibility.

**Remaining implementation gates:** Q19's proposed Admin visibility, leave/unavailable blocks, off-shift/capacity warnings and reasoned overrides remain unimplemented until the Owner approves them. Q5/Q9/Q12/Q16 are confirmed requirements and should be implemented according to these rules; their code, database and test alignment still needs verification. For Q5, the no-charge authorization mechanism for a replacement Order must be designed to preserve the canonical accepted-Quote-Version-to-Order invariant; do not bypass that invariant with a direct Order insert.

## 11. Phasing

This work maps onto the existing implementation plan and adds to it. It does not replace it.

| Plan phase | Adds from this spec |
|------------|---------------------|
| 0 | Confirm exact columns for §8; record Q5 as small edits under the original OR and full replacement under a new, linked OR (with a canonical no-charge authorization path); Q6 as per-quote-line business hours, Q10 as one partner per confirmed Patch order (partner may vary between orders), Q11 as receive-and-check with mandatory Meridian QC before dispatch, Q12 as optional Manager-controlled sample with high-resolution photo approval online, Q14/Q15 as one Digitizing welcome Free trial per verified business (no second trial), and Q16 as one customer account per verified business with additional people as members |
| 1 | `identity_kind`, realm routing and denials, `manager_client_assignments`, Admin client-assignment screen, Unassigned queue |
| 3–4 | Manager scoping on all quote and order queries |
| 5 | Planner and assignment board with scoped visibility; deliverable requirements; assignment history |
| 6 | Production workspace: My Queue, Job Packet, Submit Work, Ask a Question, revision loop, checklists |
| 7 | Proof gate, review queue, full Admin overview, audit viewer; outsourced patch flow (§7.5: partner orders, handoff pack, receiving QC, dispatch) |
| 8 | Full denial test suite (see security.md §9 and the additions in this spec) |
| Fast follow | D9–D13, M9–M11, A7–A9, C6–C8 |


## 12. Screenshot reference set — USA Digitizers legacy workflow

**Source:** The newly supplied `web.zip` contains nine screenshots from the existing USA Digitizers web application. They are visual/operational references for the workflows your partner is describing. They are not Meridian's current UI, do not override this specification, and do not authorize copying USA Digitizers branding, sample customer data or its current access permissions. The role displayed in the screenshots is **Leader**; the displayed account name is reference/sample data only. Apply the defaults recorded in §§10.2–10.3 and use remaining open questions only for unresolved matters such as Q25.

#### Screenshot-by-screenshot interpretation

| File | What is visibly shown | Meaning for Meridian |
|---|---|---|
| `1 LOGIN.JPG` | Branded sign-in panel with **Username**, **Password** and **Login**. | A straightforward staff login screen is expected. Meridian staff use verified email/password under Q28, with existing verified-session and MFA requirements; the Username label is not a second login credential. |
| `2 DASHBOARD.jpg` | A Leader identity panel and dashboard tiles: **Today's Orders**, **Today's Quotes**, **Today's Vectors**, **My Report**, **All Orders**, **All Quotes**, **All Vectors**, **Edit Report**. Sidebar includes Today's Quotes, All Quotes, Today's Orders, Today's Edit Orders, All Orders, Today's Vectors and All Vectors. | The partner expects an operational home with date-scoped queues, historical lists and reports. Meridian uses role-specific Today/All production views; for Leaders, All is limited to delegated jobs within the Manager's client scope (Q29). |
| `3 QUOTE PAGE.JPG` | A **Today's Quotes** table with Serial, QT #, Received Date, Sent Date, Design Name, Customer ID, Designer, Status and Details. Rows show a Processing status. | An at-a-glance quote/work register, searchable and pageable, with received/sent timestamps, customer reference, named Designer, status and a details action. Do not equate this QT record automatically with Meridian's customer-facing immutable priced Quote Version; QT # maps to the canonical Quote Request under Q30; quote versions remain versions of that request. |
| `4 ORDER page.JPG` | A **Today's Orders** table with OR reference, received date/time, design name, customer identifier, Designer, Processing status and Details action (some left-side columns are outside the captured scroll position). | A daily order/work register with a persistent order reference, assignee, status and drill-down. Meridian should derive it from canonical Orders/Jobs, not create a competing order list store. |
| `5 vector page.JPG` | A **Today's Vectors** table with VO #, Received Date, Sent Date, Design Name, Customer ID, Designer, Status and Details. | Vector Artwork has a dedicated working queue/list and a visible VO-style reference in this legacy system. Meridian should preserve Vector as a clear skill/category-specific queue while keeping its records linked to the same canonical request/order/job data (Q30: VO labels the canonical Vector Artwork Job). |
| `6 order detail.JPG` | An **Order Detail** page with Print and Process actions. It shows Order Number, Status, Release Date, Received Date, Design Name/PO, dimensions, format, fabric, colors, placement, stitches, Customer Nick, Files, Customer Instructions, Designer, Order Status, Admin Instructions and Option A/B. It also shows a **Payment Status** field. A separate **For Digitizer's/Vector Team** section shows machine/needle/thread/brand/backing/model/head information and comments. | A detailed order/job packet with customer requirements, internal instructions, assigned Designer, technical production setup and dedicated Print/Process actions. Meridian shows Production a safe customer code only and hides Customer Nick, raw customer identifiers and Payment Status (Q33). |
| `7 order process.JPG` | A **Process** page with machine/production setup; Job Information (number, date/time, customer ID, Design Name/PO, height, width, required format, placement, colors, fabric type, design type, Customer Instructions and Admin Instructions); Option A and Option B output fields for height, width and stitches; separate Upload Files buttons; Comments; Send and Reset. | A distinct production completion/submission form. Meridian's Designer workflow uses a clear read-only job packet with repeatable named size/format output variants, immutable per-variant file uploads and a submission action (Q32). |
| `8 order print.JPG` | A print preview of a one-page production worksheet. It includes order reference/status, customer ID, received/sent dates, Design Name/PO, required format, dimensions, placement, fabric type, colors, Super Urgent, Design Type, Customer Comments, Additional Comments and Designer's Note. Its design table shows **Option A, Option B and Option C**, each with Height, Width, No. of Stitches, No. of Colors, Height/No. of Trims, No. of Sewout and Machine, plus Comments and Approved By / Sent By / Digitized By fields. | Meridian uses a generated print-friendly production/job sheet based on canonical records and submission versions. Output variants are repeatable, not limited to A/B/C; approval/sent/digitized identities derive from audit/workflow events, not independently editable text (Q32, Q35). |
| `9 designer report.JPG` | A **Designers Report** with Start Date, End Date and Generate. Sections include New, Edit, Revision, Free, All Quotes, Edit Quotes, Quotes Converted to Order, Edits On Designer's Original Jobs and Summary. The summary displays counts, including edits on original jobs. | A date-filtered Designer/production activity report is expected. Meridian derives counts from canonical jobs, quote/order events and revision/edit records. New/Edit/Revision/Free meanings follow Q31; report counting rules and role visibility are defined under Q34 in §10.3. |

#### What this means for Meridian's existing product design

1. **Role-specific dashboard and queues:** provide clear Today and All views where appropriate, with a single next action and useful filters/search. A Designer sees only assigned jobs; a Leader sees only delegated production jobs and Designer coordination information within the Manager's client scope; a Manager sees only Admin-assigned clients; Admin sees all. Leader “All” never means global quote/customer/commercial access.
2. **Keep business records canonical:** QT, OR and VO may be useful human-readable reference prefixes, and Meridian's canonical meaning is set by Q30: QT = Quote Request, OR = accepted Order, VO = Vector Artwork production Job. A quote request, customer-facing quote version, confirmed order, vector service item and production job remain distinct concepts in Meridian. Do not create duplicate stores solely to reproduce those labels.
3. **List and details workflow:** daily quote/request, order and vector lists should offer reference, received/sent timing where meaningful, design name, safe customer code, assigned Designer, status and a Details action, subject to role scope. Search, paging and sort are useful; counts/statuses must derive from canonical data.
4. **Separate details from production processing:** an Order/Job Detail page should summarize customer-approved requirements and authorized instructions. A Process page should let the assigned Designer add actual output/production details, upload versioned deliverables and submit for review. A submission must not directly mark customer delivery complete.
5. **Richer embroidery production sheet:** the reference adds machine count/condition, needle count/brand/number, thread, backing type, brand/model, cap backing, number of heads and production comments. These are not all customer quote-form fields. Phase 0 must decide which are customer-provided constraints, which are Leader/Manager setup instructions, and which are actual values recorded by the Designer. Show only relevant fields for the job type.
6. **Output variants:** the screenshots show Option A/B in Process and A/B/C in Print, with dimensions and stitch/color/trim/sew-out/machine details. Q32 is resolved: model zero or more named size/format output variants, not fixed A/B/C database columns. Each variant links to its immutable file versions and applicable requested/actual measurements.
7. **Printable job sheet:** generate a print-friendly one-page PDF/print view from the same authorized job packet and approved/submitted records. Include customer/admin instructions separately, optional Designer note, output variants and actor/time records. Never maintain a second editable copy of the job.
8. **Designer reporting:** provide date-range filtering and agreed New/Edit/Revision/Free/order-conversion breakdowns using the Q31 classifications. Q34 defines exact counting rules and role visibility in §10.3. Reports are derived, scoped to the viewer and used to improve workload/process—not as unsupported employee rankings or surveillance.
9. **Status and timeline:** received date, sent date, processing status and release date appear in the references. Meridian must map them to explicit canonical events/timestamps. “Release” must not collapse quote sending, Manager quality approval, Support release and customer delivery into one ambiguous status.
10. **Brand and sample data:** retain Meridian Stitchworks identity and accessibility standards. Do not copy USA Digitizers logos, names, customer names, customer IDs, phone-like values, sample rows or payment records from the reference screenshots.

#### Visual-reference conflicts with the current Meridian rules

- The captured dashboard is logged in as a **Leader** yet offers Today's/All Quotes, Today's/All Orders and Today's/All Vectors. Under resolved Q29, Meridian Leaders receive Today/All views of delegated production jobs within the Manager's client scope, not unrestricted quote/commercial/client access.
- The order detail screen displays **Payment Status: Payable** while the surrounding account is labelled Leader. Resolved Q33 excludes payment status, balances, prices, payment terms and collection data from Production.
- The screenshots display **Customer ID** and a **Customer Nick** value. Resolved Q33 permits only a safe internal customer code plus job-required production context; raw IDs, nicknames and contact details remain hidden from Leaders and Designers.
- The screenshot includes **Today's Edit Orders**, **Free**, **Edit**, and **Revision**. Their Meridian definitions are recorded under Q31 in §10.2; Q34 defines report counting rules and visibility in §10.3.
- The process form has Option A/B while the print sheet has A/B/C. Resolved Q32 adopts repeatable named size/format variants rather than fixed slots or revisions.

#### Additional Owner decisions prompted by the screenshots

| # | Question | Decision needed | Blocking? |
|---|---|---|---|
| Q28 | **Resolved - staff login:** Keep verified email plus password as the canonical staff login identifier, with the existing MFA/session controls. The legacy screenshot's Username label is not sufficient reason to add a second identifier or custom username lookup. A staff display name/handle may be shown in the UI but is not an authentication credential. | Security / Business | No; Round 24 |
| Q29 | **Resolved — Leader dashboard scope:** Today/All registers show only production jobs delegated to that Leader within the Manager's client scope. “All” is never global company access; no general quote drafts, customer lists or commercial data. | No; Round 23 |
| Q30 | **Resolved - display references:** QT identifies the canonical Quote Request (not a sent quote version); OR identifies the official Order created by acceptance of an exact sent Quote Version; VO identifies a Vector Artwork production Job created from an accepted Order Item. Quote versions remain version labels under QT; they do not create another QT record. VO is a job reference/read-model label, not a parallel Vector order store. | Architecture / Business | No; Round 24 |
| Q31 | **Resolved — New / Edit / Revision / Free:** New = first production work for a new design; Edit = customer-requested alteration to an existing design/scope; Revision = tracked production correction/rework; Free = reporting classification derived from an accepted Digitizing Free trial quote line. Today's Edit Orders is a filter, not a separate record store. The quote-first rule still governs billable scope changes. | No; Round 23; report-counting details recorded in Q34 (Round 24) |
| Q32 | **Resolved — output options:** use zero or more repeatable named size/format variants belonging to one job, with applicable specifications and immutable per-variant files. Do not hard-code Option A/B/C columns or treat variants as revisions or unrelated designs. | No; Round 23 |
| Q33 | **Resolved — Production field visibility:** Leader and Designer see a safe customer code and job-required fields only. Hide Customer Nick, raw customer IDs, contact details and all payment/financial information, including from print/export/report surfaces. | No; Round 23 |
| Q34 | **Resolved - report rules:** Count production output from canonical jobs and approved submission events; count each New/Edit job once on its first Manager approval in the date range, each Revision once when its corrected submission is approved, and Free as a non-additive subset of eligible Free-trial Digitizing jobs. All Quotes, Edit Quotes and Quotes Converted to Order are Manager/Admin commercial funnel metrics, not Designer production counts. Edits on Designer's Original Jobs links later Edit jobs to the original Designer for context, not automatic blame or credit. Designer sees own work; Leader sees delegated-team production; Manager sees assigned-client production and permitted quote funnel; Admin sees all. See §10.3. | Business / Reporting | No; Round 24 |
| Q35 | **Resolved - print and release events:** Approved By is the Manager who approved the exact production submission version; Sent By is the Leader who assigned the job to the named Designer (display as Assigned to Designer by); Digitized By is the Designer credited on the exact submitted/approved output. Release Date is the timestamp Support published that exact approved version to the Customer Portal. A customer download is a separate event, not the Release Date. Actors/times are derived from immutable workflow/audit events. See §10.3. | Business / Architecture | No; Round 24 |

Q26 is resolved because screenshots were received. Q20–Q24, Q27–Q35 now have recorded defaults except Q25, which remains open solely because the PayPal/card wording is unclear. Use the screenshots as workflow references, while applying the settled intake, identity, authentication, reference, reporting, print and access rules in §§10.2–10.3.



## Round 57 — Support-led quote desk, two Sales functions and customer relationship ownership (2026-12-28)

**Authority:** Owner-confirmed workflow clarification. This section supersedes earlier conflicting wording that made Managers the routine quote creators/pricers, treated all Sales Reps as Meridian users, or treated the welcome Free Trial as consumed while a draft quote is prepared. Existing canonical records and the Leader → Manager → Support release controls remain in force.

### 57.1 Sales is two different functions

**Cold Sales — external, no Meridian login.** Junior/fresh cold-sales staff prospect, cold-call, email and find new customers. They may receive artwork and initial requirements, then forward customer details, artwork and conversation/agreed terms to Support. They do not receive Meridian accounts, CRM access, staff roles or dashboards. Keep any required source/referral attribution as business metadata, not a Cold Sales user record.

**Senior Sales — restricted Meridian role.** Experienced relationship staff maintain existing customer relationships, including current customers and customers who received a Free Digitizing Trial but have not responded. They obtain trial-quality feedback, identify future requirements, re-engage inactive customers, record calls/emails/notes and schedule follow-ups. They are not Support or Order Management.

Senior Sales receives a dedicated /sales/ workspace: My Clients, Follow-ups Due, Free Trial Follow-ups, Customer History/Activity and My Quote Requests. A Manager explicitly assigns each customer account to a Senior Sales employee, only within the Manager's own assigned-client scope. Assignment, reassignment and revocation are audited; access is removed immediately when an assignment ends. Recommended default: one primary Senior Sales owner per account at a time. Admin retains global oversight.

Senior Sales may view assigned-account contact details, customer-facing quote/price history, order progress, customer-visible files and published proofs. They may not browse/search unassigned customers, see internal Designer submissions, internal Leader/Manager notes, partner identity/cost, production margins or unrelated customer records. They cannot create/send formal quotes, set prices, convert orders, approve production or publish proofs. They may log relationship activity and submit a Request Quote to Support for an assigned customer.

### 57.2 Two primary intake routes; one canonical Quote Request

**Sales-assisted / email route:** Cold Sales or another external contact forwards artwork and customer information to Support. Support resolves the verified customer account, enters service, design name/description, artwork, size/dimensions and units, quantity, requested file/output formats, placement/material/colour details where relevant, customer instructions, special requirements, deadline/rush preference, contact details and any price/timeline already agreed. Support creates the canonical Quote Request and its design items, attaches files to that request, and prepares the formal quote. No separate email-order or Sales-order database is introduced. If customer/account identity is unknown or ambiguous, use the existing verified-business review process; do not attach artwork or create a customer-visible record against a guessed account.

**Customer portal route:** Customer signs in, selects Place an Order, chooses Digitizing, Patches or Vector, completes that service's conditional form and uploads artwork. Submission creates a canonical Quote Request only—not a formal quote and not an Order. Support reviews it, obtains missing details and creates the formal quote. Customers can submit requests and approve/decline quotes; they cannot create formal quotes or bypass acceptance to create Orders.

The three service forms remain distinct conditional branches of the existing shared category/form contract. Do not create three quote engines, three request tables or service-specific Order stores. Preserve one category per request and the existing per-design item structure.

### 57.3 Quote ownership and conversion

Support is the normal formal quote creator and sender. Owner/Admin may create a quote when necessary. Support records complete service details, attachments, line descriptions, size/quantity, USD price, turnaround per line, terms, expiry and shipping where applicable. Notify the customer and assigned Support; notify the Manager only when a configured escalation or exception requires Manager involvement. Managers may oversee/escalate but are not the routine quote creator under this workflow. Support's quote authority is an intentional change from the older Support read-only/pricing-restricted rule.

Customer approval may occur online or be received by Support through an external conversation. Either route must accept the exact sent immutable Quote Version through the existing canonical acceptance operation. When Support records approval obtained by phone/email, record the approving customer/member, channel, time, acting Support profile and supporting interaction/evidence before calling that same acceptance path. Do not create an Order directly, invent customer approval, or add a second Order-creation operation. Direct conversion means recording verified customer authorization and invoking the existing quote acceptance path—not bypassing it.

Senior Sales' Request Quote from Support action is an internal handoff on the assigned customer. It routes requirements/artwork to Support for creation of the same canonical Quote Request/Quote Version; it does not create a formal quote or Order itself.

### 57.4 Free Digitizing Trial — corrected eligibility and consumption

The free offer is one first Digitizing design/sample on the customer's **first Digitizing Order**. Eligibility is not based on the customer's first Meridian order overall: previous Patches or Vector orders do not disqualify; any previous Digitizing Order does. Preserve verified business identity grouping so duplicate accounts cannot obtain duplicate offers.

Eligibility is calculated automatically for the selected customer before the service-specific quote form. If eligible and Digitizing is selected, Support sees Free Trial in the Price dropdown alongside normal pricing. If ineligible, the dropdown offers normal pricing only. Patches and Vector never show Free Trial. Only Support-created quotes may select this offer; Owner-created exceptional quotes do not gain the Free Trial option unless the Owner explicitly changes this rule later. Customers and Senior Sales cannot select or grant it.

Only one eligible Digitizing design line is free in that first Digitizing Order; additional designs/lines are normally priced. The free line is USD $0.00 and must be enforced server-side and in the database. Creating, editing, sending, declining or abandoning a draft quote does not consume eligibility. The first accepted Digitizing Order consumes the first-Digitizing-order opportunity whether Support chose normal pricing or Free Trial; therefore a later Digitizing Order cannot receive the offer. Recheck atomically during acceptance to handle concurrent quotes. Preserve the trial grant/audit record for a redeemed Free Trial, but do not redeem it during draft preparation. A priced first Digitizing Order must also make later Free Trial eligibility false through canonical order history.

### 57.5 Existing production and proof rules remain

After acceptance, the existing canonical Order and service-specific production workflow takes over. Designers work in their own local digitizing/vector software and upload finished files, previews and notes through the existing job-submission/versioning flow. Leader performs the first completeness check; Manager gives final production approval; Support then checks release completeness and publishes the exact Manager-approved version to the customer. Support's review/publication is not technical quality approval and cannot bypass or replace Leader/Manager approval. Customer revisions return through the existing linked revision/job process. Patches retain the existing outsourced partner, proof/sample and Meridian receiving/QC workflow; Vector retains its existing service-specific job path. The existing proof-sample-flow-scope.md remains a supporting scope document, not a second proof system.

### 57.6 Locked initial operating policies (reconciled 2026-12-28)

1. **Support pricing & Manager escalation:** Support prepares and sends routine quotes within Owner-approved pricing limits. Manager approval is required (and recorded before sending) for discounts exceeding approved limits, below-floor pricing/margin, unapproved payment/contract terms, exceptional turnaround commitments, unusual production/shipping/commercial risks, or pricing outside an approved customer pricing arrangement. Do not hardcode numeric thresholds—make them Owner-configurable.
2. **Support triage (narrowly scoped exception to Q21):** New verified Quote Requests enter a shared claimable Support queue. Authorized active Support users can see and atomically claim unassigned Quote Requests (preventing double ownership). This does NOT grant general customer-account access, unrestricted order history or unassigned production-job access. Manager/Admin can assign, reassign and override ownership; every ownership change is recorded.
3. **Free Trial (strict initial policy):** Only Support-created Digitizing quotations can select Free Trial. Owner/Admin exceptional quotes cannot select it, and there is NO manual override mechanism initially. One Digitizing design/sample at USD $0.00. Draft/sent/declined/expired quotes do not consume eligibility; consumed atomically only by the first accepted/placed Digitizing Order (paid or free, Quote-based or Direct) across the verified business identity group.
4. **Direct Order eligibility (two-entry-path model):** Direct Orders bypass Quote Requests, Quotes and Quote Versions (no fake quotes) and feed the same shared transaction-safe Order creation operation into `orders`/`order_items`. Allowed ONLY when all six conditions hold: (1) active, verified customer account (business verification status, not merely email verification); (2) explicit Direct Ordering activation by Manager or Admin; (3) approved, currently valid pricing arrangement (customer-specific pricing, approved reusable price list/quantity tiers, or a previous approved quote marked reusable within its validity); (4) requested items/variations fall within that arrangement; (5) applicable commercial/payment terms are established (credit terms are not mandatory for advance payment; validate credit separately for on-account purchases); (6) customer confirms exact items, quantities, price and terms before order creation. When any condition fails, route into Quote First.
5. **Relationship notes:** Private internal relationship notes are strictly separated from customer-facing communications and never visible to customers. Senior Sales does not automatically see internal Designer or production-quality notes. One primary Senior Sales owner per account with optional Manager-authorized temporary cover, both audited.
6. **External intake & signup safeguards (Q16, Q24, Q28):** Unmatched/unverified prospects remain in restricted pending-verification intake with quarantined attachments—no canonical Quote Request until identity and membership are verified. Simplified signup allows initial registration with name, email and password (removing the 4-character-class composition rule while preserving auth protections) and collects company details progressively; email verification and business identity verification remain separate. Staff login remains verified email + password (Q28).

### 57.7 Role model, provisioning and verified gaps (2026-12-28)

**Status (Round 60, 2026-12-28): implemented.** The six staff roles exist in `system_roles`, `AppRole` includes `senior_sales`, `assign-role.ts` provisions Leader and Senior Sales, middleware protects `/sales/` and correct wrong-realm redirects, and the Senior Sales assignment relation plus Support claim/assign/release RPCs are live (migration 0081). Verified gaps listed below are now closed or recorded as residual data/scope items.

The role model is one trusted operational role per staff identity, with capabilities and record scopes administered separately. The eight roles and their boundaries are:

| Role | Nature | Core authority | Hard limits |
|---|---|---|---|
| Customer | Customer realm | Own company's permitted records, quote acceptance, proof decisions, delivery | No internal staff, pricing-setting or production authority |
| Cold Sales | External, no Meridian identity | Outbound sales activity outside the application | No account, login, role, API permission or customer-record access |
| Senior Sales | Authenticated, restricted relationship role | Assigned-account follow-ups, relationship interactions, feedback/quality concerns, repeat-business prompts, Support handoffs | Cannot create formal Quotes, set/approve prices, authorize Orders, approve production, publish proofs, or see unassigned accounts and internal Designer/production QA notes |
| Support | Authenticated, least-privilege operations | Claim/work assigned or claimable Quote Requests; prepare/price/send routine quotes within Owner limits; record verified external approval; publish the exact Manager-approved version | Cannot assign production staff, approve production quality, or inherit Manager client-wide scope |
| Designer / production staff | Existing production role | Submit versioned work for assigned jobs | No prices, customer contact details, partner data, or other staff's jobs |
| Leader | Existing production supervision | Delegate/assign Designers within the Manager's client scope; first completeness check | No final quality approval, no commercial data beyond the Job Packet |
| Manager | Assigned-client operations | Orders/workload, quote exceptions/escalations, job creation and Leader assignment, final quality approval | Only Admin-assigned clients; cannot self-grant roles or widen scope |
| Admin / Owner | Combined administrative authority (no duplicate Owner identity) | Staff/role provisioning, client assignment, partner costs, settings, global oversight | Must remain one identity; capabilities cannot confer another role |

**Preserved principles.** Leader and production remain distinct; Cold Sales and Senior Sales are not interchangeable; one primary operational role per staff identity with no role switcher or multiple primary production roles; Admin/Owner stays a single combined identity; Customer-company membership never grants internal system privileges.

**Verified gaps (live 2026-12-28).**
- `src/lib/auth/session.ts` `AppRole` has no `senior_sales`.
- `src/pages/api/admin/assign-role.ts` allows only `admin`, `manager`, `support`, `production` — both `leader` and `senior_sales` are omitted.
- `src/middleware.ts` has no `/sales/` protection, and its wrong-realm redirect handles only admin/support/manager/production (falls through to `/portal/` for `leader` and `senior_sales`).
- Live `system_roles`: five rows — admin, leader, manager, production, support. `senior_sales` does not exist.

**Required alignment.** Database roles, session typing/resolution, provisioning allowlists, middleware, redirects and server-side authorization must all gain `senior_sales`; the `leader` provisioning omission must be corrected without changing Leader's established identity. Provisioning is Admin-only, rejects invalid roles, cannot self-grant, and revocation takes effect immediately. Frontend/middleware visibility is never sufficient; every page/API/RPC re-checks trusted role, capability and record scope. No unrestricted role switching or multiple primary production roles.

Still intentionally unresolved outside implementation scope: Q19 remaining availability/capacity/leave/Admin-badge details and Q25 online payment processing. Keep `docs/proof-sample-flow-scope.md` separate and intact.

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

---

## Round 72 — Signup E2E closure: duplicate stub fix and controlled test mailbox

**Problem**: the test project's mail sender is rate-limited (429 `over_email_send_rate_limit`). The old signup E2E retried the same address up to 6 times and never confirmed mail or logged in, so the lifecycle (registration, confirmation, provisioning, login, session, RLS, duplicates, failure/recovery) was not verified.

**Controlled test mailbox** (`tests/lib/test-mailbox.mjs`): create users through the Admin API without sending mail (`email_confirm: false`), then confirm by completing the real confirmation-link flow (`generateLink` -> GET action link -> 303 -> session token exchange). This verifies Supabase token verification and session issuance without delivered email. The public signup endpoint is still called directly; no production project is accessed and no auth configuration is weakened.

**Defect found and fixed** (`src/lib/customer-signup.ts`): for an already-registered address Supabase returns an identity-less stub (new id, empty `identities`, no session) under enumeration protection. The route treated it as a new user, called `create_customer_account_at_signup` with that id (`auth user not found`) and returned 500. The route now rejects an identity-less stub or an email mismatch with 400 before provisioning; a missing `identities` field (mocks/older responses) is not treated as a stub. Regression covered by the E2E duplicate-email assertion.

**E2E** (`tests/signup-e2e.test.mjs`, 49 assertions): validation; registration via the public route when the rate limit allows, otherwise the same provisioning RPC; provisioning records; real confirmation plus an unconfirmed control; login/session and authorization (`/portal/` 200, `/admin/` redirect, anonymous redirect, wrong password 401); RLS isolation in both directions; duplicate email (400, no duplicate user/account); duplicate business-name hold (202 when possible, 429 note otherwise); failure/recovery (invalid email, deleted unconfirmed user cleanup); role assignment. At most one public attempt per case, no 429 retry loop, per-run cleanup (verified 0 leftover TAG accounts).

**Results**: signup E2E 49/49; phase2-signup 15/15; signup-rpc-security 12/12; signup-hold 27/27; signup-recovery unit 0 failures; production-journey 120/120; `astro check` 0 errors/0 warnings; `npm run test` build + verify-dist pass. `test:e2e:api` remains 64/8 — pre-existing and unrelated (verified with the guard stashed): notifications 500 and business-verification 403 from test-DB fixture state.

**Outstanding**: the public route happy path runs when the mail rate limit allows; otherwise the same RPC is used and recorded. Product decisions (grandfathering, Direct/Repeat entry point, admin inventory) are recommendations only; no business rules were implemented.
