# Meridian Stitchworks — Platform Specification (All Surfaces)

**Status:** Current product/business specification for review. It owns user-facing behavior and settled business decisions. [architecture.md](architecture.md) owns canonical data and technical design; [security.md](security.md) owns access enforcement. This document does not override either document's authority.
**Covers:** Quotation → Order → Production → Delivery across four workspaces: **Customer**, **Production** (with distinct **Leader** and **Designer** responsibilities), **Manager**, and **Admin**. Manager, Leader and Designer are distinct roles; Designer and Digitizer refer to the same individual production role/function.
**Companion docs:** [production-workflow.md](production-workflow.md) (how Designers work and how to make them efficient), [security.md](security.md) (enforcement rules), [implementation-plan.md](implementation-plan.md) (phases and gates).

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
| Manager workspace | `/manager/` | Managers (and Support/quote staff as a capability) | Run the assigned clients: quote, plan, assign, review, communicate |
| Admin workspace | `/admin/` | Admin / owner | Control people, access, client assignments and see everything |

**Production role and screenshot labels:** The individual doing production work is the **Designer**; “Digitizer” refers to that same production role/function, not a second employee role. Keep the screenshot’s individual assignee label **Designer**, its separate **Leader** field/filter, and the section heading **For Digitizer’s/Vector Team**. Do not combine the labels in the UI. The Manager owns client/order operations and workload, assigns jobs to Leaders, and retains operational oversight. The Leader supervises day-to-day production and assigns or coordinates the named Designer. Production skills remain `digitizing`, `vector_art` and `patch_prep`; one Designer may hold several.

**Patches are manufactured by an outside partner, not in-house.** Designers with `patch_prep` do the in-house part only: artwork clean-up, patch digitizing where the construction needs it, mockup/proof and the production-ready handoff material. The partner order, receiving, quality check and shipping are run by the Manager from the Manager workspace (see §7.5). Designers never see the partner's identity or cost.

**Support / Quote staff** is a permission capability granted to a Manager account by Admin. It is not a fifth surface. It is scoped exactly like a Manager.

### 4.1 Surface isolation rules (hard rules)

1. **One identity, one realm.** Every account has an `identity_kind` of `customer` or `staff`. It is set at creation and cannot be changed by the user. A staff member cannot also be a customer-company member under the same login. Staff who need to buy services use a separate customer account with a different email.
2. **Customer realm and production realm never overlap.** A customer cannot open `/production/`, `/manager/` or `/admin/`. A Designer cannot open `/portal/`, `/manager/` or `/admin/`. A Manager cannot open `/portal/`, `/production/` or `/admin/`. Each denial is enforced on the server and in the database, not only by hidden menus.
3. **Managers do not enter the Designer's screens.** A Manager sees job status and submissions from the Manager workspace. They do not use the Production workspace.
4. **Admin is the only cross-surface role.** Admin reads everything, but through Admin views. Admin does not impersonate a customer or a Designer. Admin changes to business records go through the same domain operations as everyone else and are audited.
5. **Roles come only from trusted server records.** Never from user-editable metadata. A public signup can create only a customer identity.

## 5. Access model

### 5.1 Who sees what

| Information | Customer | Designer | Leader | Manager | Admin |
|-------------|----------|----------|--------|---------|-------|
| Own company account | Own only | No | No general access | **Assigned clients only** | All |
| Quote requests, specs, uploaded artwork | Own only | Only fields/files required for an active assigned job | Only production context required to supervise assigned jobs | **Assigned clients only** | All |
| Quote drafts and prices | No (sent quote versions only) | **Never** | **Never** | **Assigned clients only**, with quote capability | All |
| Orders and order history | Own only (customer-safe progress) | Only context needed for own active job | Production context needed for jobs delegated to the Leader | **Assigned clients only** | All |
| Production jobs and queues | No | **Own active assigned jobs only** | Jobs delegated by the Manager, for supervision and Designer coordination | Jobs for assigned clients' orders and operational oversight | All, across all three categories |
| Designer workload and skills | No | Own only | Shared Designers' skills, work availability and workload for selecting available Designers, including their Active/Inactive login-state badges | Designer Active/Inactive login-state badges, Leader ownership and overall workload for assigned clients | All, plus performance reports |
| Working files and drafts | No | Assigned jobs only | Files required for supervised production jobs | Assigned clients only | All |
| Approved deliverables | Own only | No | Only where needed to supervise a job | Assigned clients only | All |
| Internal notes and contact logs | No | No | Internal production notes for supervised jobs only | Assigned clients only | All |
| Customer-visible messages | Own thread | No | No | Assigned clients only | All |
| Job comments and clarifications | No | Own jobs | Jobs delegated within Manager scope | Assigned clients' jobs | All |
| Manufacturing partner identity, partner orders and handoff packs | No (progress only) | **Never** | **Never** | Assigned clients only | All |
| Partner cost (PKR) | **Never** | **Never** | **Never** | **Never** | **Admin only** |
| Pricing mode on a quote line (Priced or Free trial) | Sent quote versions only | **Never** | **Never** | Assigned clients, with quote capability; only Manager or Admin can set it | All |
| Staff, roles, skills, client-to-Manager assignments | No | No | No (may see job-assignment records for jobs delegated to them only) | No (may see own client assignments only) | All; Admin-only to change |
| System configuration and audit trail | No | No | No | No | All |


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
- A Manager can see their own assignments (read-only). They cannot assign themselves or each other.

### 5.4 Enforcement layers

Every protected action must pass all four, as defined in security.md: verified server session, server-side authorization, PostgreSQL RLS, Storage policy. The Manager scope check is part of the second and third layers: the row's customer account must have an active assignment to that Manager.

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

**Turnaround is quoted per quote line/design.** There is no fixed turnaround table and no guaranteed standard duration. After reviewing the artwork, the Manager sets the turnaround for each quote line. Digitizing is typically completed in under 24 hours, but that is an operational observation—not a customer promise or guaranteed SLA. The exact accepted turnaround is copied to the corresponding order item; production-job due times default from it, and any Manager override is recorded with a reason. Patch-line turnaround includes in-house preparation, partner lead time, Meridian receiving/QC and dispatch planning.

**Business clock.** The business time zone is US Central time (`America/Chicago`). Quote expiry, turnaround and job due times are stored in UTC and shown in Central time by default, so staff in different locations read the same deadline. Turnaround and reminders count **business hours**, not clock hours, using the Admin-configured business days, hours and holiday calendar. A blocked job pauses its own business-hours clock only while the recorded blocking condition is active.

**Currency and pricing.** All customer-facing quote lines, totals and shipping lines are in USD. An authorized Manager sets and sends the price; the system then notifies the customer user to review and give final approval (accept, decline or ask for clarification) on that exact immutable quote version. There is no second internal approval step. The line-pricing dropdown offers **Priced** or **Free trial** only to a Manager with quote capability or Admin/Owner. Free trial is allowed only on Digitizing service lines—not Vector Artwork, Patches or shipping—and is always $0.00. Customers cannot request or choose a free trial on the form; Designers never see the pricing mode.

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
| M2 | P0 | Quote Inbox, review, contact log, missing-information requests | As architecture.md §3 |
| M3 | P0 | Quote editor with versioning, send, expiry, resend (requires quote capability) | Manager without quote capability cannot see or set prices |
| M4 | P0 | Order desk for assigned clients | Shows only assigned clients' orders |
| M5 | P0 | Production planner: create and split jobs, set priority, due time, dependencies, deliverable requirements | Jobs are created only from confirmed order items; creation is idempotent |
| M6 | P0 | Manager assigns each job to an enabled, authorized Leader within the Manager's assigned-client scope; the Leader assigns/reassigns the named Designer from the shared Designer list, with visible workload; do not require an Admin-mapped Leader-specific Designer roster | Record both assignments and preserve their history. Staff-account activation, role, skill and client/job scope determine basic eligibility. Show the Designer's Active/Inactive login-state badge to both Leaders and Managers in their authorized Designer views; Admin visibility remains open. The badge is informational only and must not gate assignment solely because someone is Inactive. Derive it from whether the Designer currently has a valid authenticated session; availability/capacity rules are specified by Q19 |
| M7 | P0 | Leader performs first completeness check; Manager review queue approves or returns work for revision with reason codes | Submitter cannot approve own work; approval publishes only approved deliverables to the customer |
| M8 | P0 | Leader coordinates production clarifications; Manager owns order/customer communication and relays approved instructions | Designer questions route through the Leader to the Manager; customer-visible messages stay separate from internal notes |
| M13 | P0 | Turnaround on each quote line; accepted turnaround sets the job due-time default | Given an accepted quote with a stated turnaround, when jobs are created, then each job's due time is prefilled from it; manual changes are logged with a reason |
| M14 | P0 | Partner order management for Patches (see §7.5) | Manager can create, send-record, track, receive, QC and dispatch one partner order for an assigned confirmed Patch order; that partner covers the order's approved design items |
| M15 | P0 | Handoff pack builder for the manufacturing partner | Pack contains only approved specs and artwork; no customer name, contact or price |
| M16 | P0 | **Free trial** pricing mode on Digitizing quote lines, selected in the same dropdown as the price. The first eligible design for a verified new customer identity receives the automatic welcome trial by default. An authorized Manager or Admin/Owner may also grant a discretionary free Digitizing line after discussing it with the client; the reason is mandatory and audited. If a request has multiple design items, the automatic welcome trial applies to one eligible design only. Every trial line is $0.00 and still follows quote send, exact customer approval, order and production. Vector, Patch and shipping lines can only be Priced/chargeable as appropriate. | Only a Manager with quote capability or Admin/Owner can set the mode. A trial service line totals exactly $0.00 and is labelled "Free trial" on the sent quote; attempts to apply it to Vector, Patch or shipping lines are rejected by the server and database. Customers cannot request a trial through the form. Designers never see pricing mode. The automatic welcome entitlement can be redeemed once per verified business identity; any discretionary grant requires an actor, reason and audit event. |
| M17 | P0 | Trial visibility for the Manager: show prior automatic or discretionary free-trial history and trial-to-paid conversion | Show an advisory warning before a new discretionary grant. The warning does not block an authorized Manager/Admin override after discussion with the client; a reason is mandatory and audited. Conversion reporting is derived from canonical quote/order records. |
| M18 | P0 | Quotes and orders are in USD; Manager prices each line in USD; sending notifies the client user for final approval | A quote cannot be sent in another currency; the customer notification is created after the version is saved |
| M19 | P0 | Trial eligibility and duplicate-account protection | The automatic welcome trial is one per verified canonical business identity, not one per login/email. Compare transparent business identity signals (business/legal name, verified work email/domain, verified phone and billing/shipping address); do not rely on one shared signal alone or hidden device fingerprinting. Potential duplicates are flagged for Admin review and linking/merging. Once accounts are confirmed as the same business identity, a second account cannot reset the automatic entitlement. Legitimate separate businesses can be kept separate after review. Manager/Admin discretionary grants remain possible only with the reason and audit described in M16–M17. |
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
| `quote_version_items.pricing_mode` | `priced` or `free_trial`; `free_trial` allowed only on Digitizing service lines (server check plus database constraint), amount must be 0 for a trial and above 0 for priced; copied onto `order_items`; discretionary grant actor/reason is audited |
| `quote_versions` shipping line | `shipping_mode` (`chargeable` or `on_us`) and the USD shipping amount on each immutable version. A check constraint requires $0.00 when `on_us`. Copied to the accepted order snapshot. It is a header line, not an item line, so it cannot double-count |
| `customer_identity_groups` / `customer_identity_signals` | Groups of accounts that represent one verified business identity, and the signals used to match them (business name, email domain, verified phone and address when collected). The match rule is Q16 |
| `trial_grants` | Immutable record of each automatic welcome grant or discretionary grant, linked to its quote line, identity group, actor and reason. The automatic welcome grant is unique per identity group |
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
| Q1 | **Resolved:** Leaders choose from the shared Designer list for work assignment; no Admin-mapped Leader-specific Designer roster is required. The shared Designer list shows an informational Active/Inactive badge to both Leaders and Managers, based on whether the Designer currently has a valid signed-in session; Admin visibility remains open in Q19. The badge never gates assignment. | Business | No |
| Q2 | ~~Who prices quotes?~~ **Resolved:** Managers set the price (USD) and the customer is notified to approve. Admin can still withhold the quote capability from a specific Manager. | Business | No |
| Q3 | Should Designers see the customer's company name? Default: customer code only. | Business | No |
| Q4 | Which services need a customer proof gate? Default: Patches on; Digitizing off. | Business | No |
| Q5 | Revision policy: how many free revisions, and who decides when a revision becomes billable? | Business | No (workflow supports either) |
| Q6 | ~~Service turnaround targets.~~ **Resolved:** turnaround is quoted separately per quote line after seeing the artwork; digitizing is typically under 24 hours as an operational observation, not a guarantee. No fixed table. Time zone is **US Central**. Turnaround counts **business hours**, not clock hours, using the Admin-configured calendar. | Business | No |
| Q7 | ~~In-house or partner factory?~~ **Resolved:** patches are outsourced to a manufacturing partner. Remaining detail in Q10–Q13 below. | Business | No |
| Q10 | ~~How many partners?~~ **Resolved:** one partner per patch order, and it can be a different partner on different orders. Partners are not paid through the platform. | Business | No |
| Q11 | ~~Where do finished patches ship: partner direct, or via Meridian for a quality check first?~~ **Resolved:** via Meridian — patches are received, quality checked at Meridian, then shipped with carrier/tracking. The shipping charge is shown to the customer as a separate line and can be set "On us" by Owner or Manager. | Business | No |
| Q12 | Does the partner ever send a physical or digital sample before production, and who approves it? Default: customer approves the digital proof; partner sample is optional. | Business | No |
| Q13 | ~~Who may see partner cost?~~ **Resolved:** Admin only. Managers see and set the USD order price only. | Business | No |
| Q14 | ~~Is Free trial available for Vector Artwork lines too?~~ **Resolved:** No. Free trial is Digitizing only; Vector Artwork lines are always Priced. | Business | No |
| Q15 | ~~Any limits on free trials (one per client, a size cap, a delivery restriction)?~~ **Resolved:** One automatic welcome trial for the first eligible Digitizing design per verified business identity; no size cap or delivery restriction. A Manager or Admin/Owner may make a separate discretionary free-trial grant after discussing it with the client, even when a prior trial exists; the Manager sees an advisory prior-trial warning, and every discretionary grant requires a reason and audit. Verified duplicate accounts share the same automatic welcome entitlement; possible duplicates are reviewed by Admin (M16, M17, M19). | Business | No |
| Q8 | ~~Currency.~~ **Resolved:** customers in USD, partner cost in PKR (internal only). Still open: quote terms, file size limits, who approves final delivery. | Business | No (already listed in implementation-plan Phase 0) |
| Q9 | Can one staff member hold multiple internal roles (Manager, Leader, Designer)? These remain distinct grants and responsibilities; Admin must grant each role explicitly. Customer and staff realms remain separate regardless. | Business / Admin | No (distinct-role enforcement is required; multi-role policy can be confirmed before staff provisioning) |
| Q16 | Duplicate-identity match rule: which signals count as a strong match (for example business name plus verified email domain, or verified phone or address), and does a match link accounts and share the welcome entitlement immediately, or only after Admin confirms it? M19 says Admin confirms first. | Business / Admin | **Yes**: settle before the automatic welcome trial is released |
| Q17 | Which client users receive notifications, and can customers turn off milestone emails? Proposed default (notifications.md §5): the submitting user and the company's account owner(s) receive customer notices. Milestone emails (#26, #42, #43, #50) can be turned off; Action, Security, quote-ready, files-ready and shipped notices cannot. | Business | No (proposed default applied) |
| Q18 | Is "Owner" a separate role from "Admin"? The documents use "Admin/Owner" for one role. Proposed default: they are the same role with the same permissions. | Business | No (proposed default applied) |
| Q19 | **Partly resolved. Settled:** The Active/Inactive badge is an informational login-state signal, not the staff-account activation state or work-availability status. *Active* means the Designer currently has a valid authenticated session (is logged in); *Inactive* means there is no valid authenticated session (logged out, expired or revoked). Derive the badge from authentication/session state; do not add `last_seen_at`, a heartbeat, a timer or a separate editable presence status. An Inactive badge alone does not prevent assignment when the person otherwise meets the approved account, role/skill, scope and work-availability requirements; deactivated or unqualified staff remain ineligible. **Still open before Phase 5 assignment-policy implementation:** (1) Admin visibility of the Designer login-state badge (both Leaders and Managers must see it in their authorized Designer views); (2) availability and capacity behavior, including whether leave/off-shift/unavailable and over-capacity block or warn/allow with a recorded reason; (3) whether Support is a separate role or a Manager capability, and whether its assignment authority is direct to Designers or limited to the Manager → Leader step. The voice-note summary says Support can assign names, while the current role chain assigns jobs to Leaders; resolve that authority before implementation. | Business / Admin | **Yes for Phase 5 assignment-picker/eligibility rules; not a blocker for other phases** |

## 11. Phasing

This work maps onto the existing implementation plan and adds to it. It does not replace it.

| Plan phase | Adds from this spec |
|------------|---------------------|
| 0 | Confirm exact columns for §8; record Q6 as per-quote-line business hours, Q10 as one partner per confirmed Patch order (partner may vary between orders), Q11 as receive-and-check with mandatory Meridian QC before dispatch, Q12 as optional partner sample, and Q14/Q15 as Digitizing-only welcome-trial entitlement plus audited discretionary grants with Admin-reviewed duplicate identity handling |
| 1 | `identity_kind`, realm routing and denials, `manager_client_assignments`, Admin client-assignment screen, Unassigned queue |
| 3–4 | Manager scoping on all quote and order queries |
| 5 | Planner and assignment board with scoped visibility; deliverable requirements; assignment history |
| 6 | Production workspace: My Queue, Job Packet, Submit Work, Ask a Question, revision loop, checklists |
| 7 | Proof gate, review queue, full Admin overview, audit viewer; outsourced patch flow (§7.5: partner orders, handoff pack, receiving QC, dispatch) |
| 8 | Full denial test suite (see security.md §9 and the additions in this spec) |
| Fast follow | D9–D13, M9–M11, A7–A9, C6–C8 |
