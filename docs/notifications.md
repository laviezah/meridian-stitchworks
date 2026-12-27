# Meridian Stitchworks — Notifications

**Purpose:** Define who is told what, when, and how at every step from signup to delivery, so customers always know the next action and staff see only the work that needs them.
**Read with:** [platform-spec.md](platform-spec.md), [security.md](security.md), [production-workflow.md](production-workflow.md).

Recipients: **Customer** = client user(s) of the customer company. **Manager** = the Manager(s) Admin assigned to that client. **Leader** = the production supervisor responsible for jobs delegated to them. **Designer** = the named individual assignee shown in the UI; Designer is the production role sometimes called Digitizer. **Admin** = the Owner. Use the screenshot labels **Designer**, **Leader** and **For Digitizer’s/Vector Team**; do not merge Designer and Leader.

## 1. Principles

1. **A notification reports an event; it is never the record.** The business action is saved first. Then a notification is queued. If sending fails, the business action stays saved (architecture.md §9).
2. **Every notification says three things:** what happened, the reference (request, quote, order or job), and the single next action, if there is one.
3. **Customers are updated at every meaningful customer-visible step.** Every step that waits on the customer sends a message that names what is needed. Every outward-facing progress milestone sends an in-app update (and email where marked in the catalog). Purely internal production transitions are not exposed as noisy status changes, but the customer must never be left without a confirmation when a request, quote, order, proof, file or shipment moves into a customer-relevant state.
4. **Staff see only their own side.** A Manager is notified only for assigned clients; a Leader only for jobs delegated to them within that scope; a Designer only for their own assigned jobs. Admin gets exceptions and oversight, not a copy of everything.
5. **Quiet by default.** Staff and customers need action items, not noise. FYI-level items are in-app milestones, not emails. Admin gets a daily digest rather than a stream.
6. **Notifications never leak.** Content is limited to what that recipient is allowed to see (§4).

## 2. Channels and urgency

| Level | Meaning | Channel |
|-------|---------|---------|
| **Action** | The recipient must do something | In-app (shown in "Needs action") **and** email |
| **Milestone** | Useful progress, nothing to do | In-app; email only for customer milestones marked in the catalog |
| **Info** | Receipt or confirmation | In-app only |
| **Security** | Account or access safety | Email **and** in-app; cannot be turned off |

- Email always links to the platform and asks the recipient to sign in. Emails never carry attachments, files or signed file links, and do not show prices. The portal shows amounts after sign-in.
- Transactional notices (confirmation, quote ready, approval needed, files ready, shipped, security) send immediately at any hour.
- **Reminders and escalations count business hours** on the Admin-configured business calendar in US Central time, so nobody is reminded at midnight.

## 3. Event catalog

Legend: **A** Action, **M** Milestone, **I** Info, **S** Security. "—" means no notification to that role.

### 3.1 Account and access

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 1 | Signup: confirm email | A (email) | — | — | — | — |
| 2 | Password reset requested or changed | S | S (if their account) | — | S (if their account) | S (if their account) |
| 3 | Staff account invited | — | A (email) if a Manager | A (email) if a Leader | I (invite sent) | A (email) if a Designer |
| 4 | Role, skill, capability or client assignment changed | — | I (own changes) | I (own changes) | — (audit trail only) | I (own changes) |
| 5 | Staff deactivated | — | A: "Designer deactivated, jobs need reassignment" (if they had open jobs under this Manager's clients) | A if Designer jobs delegated to them need reassignment | I (audit trail) | — (access ends) |
| 6 | Security event: repeated failed logins, MFA reset or disabled, sign-in from unusual place | S (own account) | S (own account) | — | S, plus alert for any staff account | S (own account) |

### 3.2 Quote request

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 7 | Quote request submitted | **A→I** email + in-app: "Request received, reference, price will follow after review" | A: new request in inbox | — | If no Manager is assigned: A (see #8) | — |
| 8 | New client or request with no Manager assigned | — | — | — | **A**: "Client awaiting Manager assignment" | — |
| 9 | Admin assigns or changes Manager | **M**: "Your request is with our team for review" (no staff name) | New Manager: A (client and open items). Previous Manager: I ("no longer assigned") | — | I (assignment recorded) | — |
| 10 | Manager asks the customer for more information | **A** email + in-app: the question and where to reply or upload | — | — | — | — |
| 11 | Customer replies or uploads | I (receipt) | A (batched: several uploads in a short window become one notice) | — | — | — |
| 12 | Customer has not replied after the reminder interval | A: reminder email + in-app | M: "Still waiting on customer" | — | — | — |
| 13 | Request closed or declined by Manager | A→I email + in-app with the Manager's reason | — | — | — | — |
| 14 | Customer or Manager sends a message | New message: A (email says "new message", sign-in to read) | Customer message: A | — | — | — |

### 3.3 Quote

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 15 | Quote version sent (price in USD set by Manager) | **A** email + in-app: "Your quote is ready. Review and approve." Shows each line's USD price or a "Free trial" label, the separate shipping line (or "On us"), turnaround and expiry after sign-in | I (sent confirmation) | — | — | — |
| 16 | Updated quote version sent | **A**: "Updated quote (version n). The earlier version is replaced." | I | — | — | — |
| 17 | Quote near expiry with no decision (default: 24 business hours before) | A: reminder | M: "Expiring soon, no response" | — | — | — |
| 18 | Quote expired | A: email + in-app, explains how to ask for a new one | A: follow up or resend | — | — | — |
| 19 | Customer asks a question about the quote | I (receipt) | **A**: high priority | — | — | — |
| 20 | Manager answers | **A**: answer and the quote still open | — | — | — | — |
| 21 | Customer accepts the quote | **A→I** email + in-app: "Order confirmed, reference, what happens next" | **A**: "Accepted. Plan production jobs" | — | D (in digest) | — |
| 22 | Customer declines | I (receipt) | **A**: with the customer's reason | — | D (in digest) | — |

### 3.4 Order and planning

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 23 | Jobs created and work scheduled | **M**: "Your order is scheduled for production"; show only customer-safe order progress | I (planning saved) | I (job handed off to the assigned Leader) | D (in digest) | — |
| 23a | Jobs exist but none assigned after the threshold (business hours) | — | A: assign each job to a Leader | A: assign a Designer and report blockers | A if still unassigned after a second threshold | — |
| 24 | Designer assigned to job | — | — | **A**: job details to coordinate the assigned Designer | — | **A**: job reference, type, due time, customer code; no price |
| 25 | Designer reassigned or unassigned | — | — | I (Designer assignment changed) | — | Previous Designer: I ("removed from this job"). New Designer: as #24 |
| 26 | First job on the order starts | **M** in-app (email optional in preferences): "Work has started" | — | — | — | — |
| 27 | Job due soon (default: at 80% of the business-hours window) | — | M (at-risk only, if unsubmitted) | M (delegated job at risk) | — | **M**: due soon |
| 28 | Job overdue | — | **A**: overdue | **A**: overdue delegated job | A if overdue beyond the Admin threshold | A: overdue |
| 29 | Upstream job approved, downstream job unlocked | — | I (if downstream unassigned) | I if a downstream Designer needs assignment | — | **A**: "Your job is now ready" |

### 3.5 Production loop (internal)

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 30 | Designer asks a question | — | **A**; blocked jobs also by email | **A**: receive Designer question and route/coordinate with Manager | — | I (sent) |
| 31 | Manager answers | — | — | I (answer relayed to Designer) | — | **A**: answer, job resumes |
| 32 | Work submitted for review | — | **A**: review queue | **A**: first completeness check | — | I (submitted) |
| 33 | Revision requested | — | — | I (revision returned for Designer coordination) | — | **A** email + in-app: reason codes and notes; job returns to queue |
| 34 | Work approved internally | — | — | I (approved submission) | — | I |

### 3.6 Proofs and delivery

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 35 | Proof published (always for Patches; for Digitizing only if the proof gate is on) | **A** email + in-app: "Your proof is ready. Approve or ask for changes." | I | — | — | — |
| 36 | Customer approves the proof | I (receipt) | **A**: proceed to the next step | I (proof decision received) | — | — |
| 37 | Customer asks for proof changes | I (receipt) | **A**: with the customer's notes | A: coordinate any resulting revision job | — | Revision job: as #24 (instructions only, no customer identity) |
| 38 | No proof decision after the reminder interval | A: reminder | M: "Still waiting on proof approval" | — | — | — |
| 39 | Approved files published (Digitizing, Vector) | **A** email + in-app: "Your files are ready. Sign in to download." | I | — | — | — |
| 40 | Customer asks for a change to delivered work | I (receipt) | **A** | — | — | — |
| 41 | Manager decides on the change request (free or billable) | **A**: outcome; if billable, a new quote follows (#15) | — | — | — | — |
| 42 | Order completed | **M** email + in-app: "Order complete" | I | — | D (in digest) | — |

### 3.7 Patches (outsourced production)

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 43 | Handoff pack sent to partner (production starts) | **M** email + in-app: "In production with our manufacturing partner" (no partner name) | I | — | — | — |
| 44 | Partner late (approaching or past the agreed lead time) | — | **A** with a one-click "Send delay notice to customer?" | — | A if late beyond the Admin threshold | — |
| 45 | Patches received at Meridian | **M** in-app: "Arrived for quality check" | **A**: quality check due | — | — | — |
| 46 | Quality check passed | **M** in-app: "Passed quality check, shipping soon" | I | — | — | — |
| 47 | Quality check failed or partial | — (the Manager decides what to tell the customer, with a one-click prompt) | **A** | — | **A** | — |
| 48 | Shipped | **A→M** email + in-app: carrier and tracking; reference the already accepted shipping line and show "On us" when covered—never add or imply a second charge | I | — | — | — |
| 49 | Shipment exception or stuck in transit | — (Manager decides) | A | — | — | — |
| 50 | Delivered | **M** email + in-app | I | — | D (in digest) | — |
| 51 | Received or shipped with no partner cost (PKR) recorded | — | — | — | **M**: cost reminder | — |

### 3.8 Oversight and failures

| # | Event | Customer | Manager | Leader | Admin | Designer |
|---|-------|----------|---------|--------|-------|----------|
| 52 | New request with no Manager action after the threshold (business hours) | — | First: A reminder | — | Then: A escalation | — |
| 53 | Customer email bounced or failed after retries | — | **A**: "Contact the customer another way" | — | M (aggregated) | — |
| 54 | Daily digest (business hours, once) | — | — | — | **M**: unassigned clients, accepted quotes, completed orders, overdue jobs, QC issues, failed deliveries, duplicate/ambiguous business signup attempts awaiting review, one-time Digitizing welcome Free trial redemptions | — |
| 55 | Duplicate or ambiguous business signup attempt held for verification | — | — | — | **A**: verify whether the applicant is an authorized member of an existing customer account or a genuinely separate business. Do not disclose an existing account or add membership automatically. Not sent to the customer or the Manager | — |
| 56 | One-time welcome Digitizing Free trial applied to a quote | — (sees the "Free trial" line in #15) | I (information for the assigned Manager) | — | D (in digest) | — |

**D** = included only in the Admin daily digest, not sent as its own notification.

## 4. Content rules by recipient

| Recipient | May include | Must never include |
|-----------|-------------|--------------------|
| **Customer** | Own references, status in plain words, requested actions, USD totals and turnaround (only after sign-in), tracking, "partner-manufactured" wording | Internal notes, Manager or Designer names, job statuses, partner name or cost, drafts, other clients |
| **Leader** | Job reference, job type, due time, Designer assignment/status for delegated jobs, production instructions, revision needs for jobs within the Manager’s client scope | Prices, quote totals, partner cost, customer contact details unless separately authorized, other Managers’ clients |
| **Designer** | Job reference, job type, customer code, due time, Leader/Manager instructions, revision reasons; only active assigned jobs | Prices, pricing mode (Priced / Free trial), shipping, customer company or contact details, partner details, other people’s jobs |
| **Manager** | Assigned clients only: references, customer names, quotes, orders, jobs, partner orders | Other clients' records; partner cost (PKR) |
| **Admin** | Everything above plus partner cost reminders, security events, audit-level alerts | Passwords, tokens, signed URLs, file contents |

- Links always open the record inside the platform and **re-check access on click**. If a Manager's assignment has ended, the link shows "no access", not the record.
- When an assignment ends, unread notifications about that client are removed from the former Manager's list.
- Email subjects never contain prices or file names.

## 5. Who counts as "the client user"

By default, **customer-facing action and milestone notices go to the user who submitted the request and to the company's account owner(s)**. A company member who is neither sees only in-app items for work they created. Customers can choose whether milestone emails (#26, #42, #43, #50) are sent, but cannot turn off Action, Security or the quote-ready, files-ready and shipped notices. See platform-spec.md Q17.

## 6. Timing and reminders

| Item | Default | Who can change |
|------|---------|----------------|
| Business calendar (days, hours, holidays) in US Central | Set by Admin | Admin |
| Customer information reminder | After 1 business day, then every 2 business days, max 3 | Admin |
| Quote expiry reminder | 24 business hours before expiry | Admin |
| Proof decision reminder | After 1 business day, then every 2 business days, max 3 | Admin |
| Job due-soon alert | At 80% of the job's business-hours window | Admin |
| Overdue escalation to Admin | After the Admin-set threshold | Admin |
| Manager response escalation (#52) | After the Admin-set threshold | Admin |
| Batching window for customer uploads | A few minutes, one notice per batch | Admin |

The values above are starting suggestions. Admin sets the real ones; none of them are promises to customers.

## 7. Reliability and audit

- **Outbox:** the notification is written to the database in the same transaction as the business event, then delivered by a worker. A crash cannot lose it or create a half-saved action.
- **Idempotency:** each notification has a dedupe key (event, recipient, channel). Retries never send a second copy.
- **Delivery states:** queued, sent, failed, bounced. Failed email retries with backoff. After the final failure the Manager is told (#53).
- **Failure never changes business data.** A failed email does not undo a quote, order or job.
- **Audit:** the platform keeps which notification was sent to whom and when (not the full body, to avoid storing extra personal data). Security notifications are always logged.
- **Templates** live in one central place with plain-language wording. Every template has a customer-safe version and an internal version where needed.

## 8. Usability rules

- Each person's notification list has two tabs: **Needs action** and **Updates**. The unread count shows only Needs action.
- Status is always written in words, not colour alone.
- One notification per event. Related events (for example several uploads) are batched.
- Every Action notification has exactly one primary button.
- Reminders stop once the recipient acts.

## 9. Tests

- Each event in §3 sends to exactly the listed recipients, no others, and sends once, even on retry or concurrent triggers.
- A Manager receives nothing for a client they are not assigned to; after reassignment the former Manager receives nothing new and loses old unread items. Leaders receive only production events for jobs within their delegated scope; Designers receive only events for their own active assignments.
- Designer notifications contain no price, pricing mode, shipping, customer name or partner detail.
- Customer notifications contain no internal note, staff name, partner name or partner cost.
- Emails contain no file, signed link or amount, and subjects contain no price or file name.
- A failed email does not roll back the quote, order, job or file change.
- Reminders fire only inside the business calendar and stop after the customer acts.
- Opening a notification link after access is removed shows "no access".
- Bounced customer email produces the Manager notice (#53).
- Admin digest counts equal canonical record counts.
- A free-trial line appears as "Free trial" on the quote notice and in the portal only after sign-in; no Designer notification or packet shows the label or an amount.
- The duplicate-identity notice (#55) goes only to Admin. The customer and the Manager receive nothing about it.
- The shipping notice (#48) says "On us" when covered and never states or implies a second charge.


## 10. Partner voice-note notification candidates — Round 23/24 handoffs and channel defaults

The December 20 Roman Urdu transcripts appear to describe email-originated intake by Support, assignment to an employee, Designer submission, Leader checking, Support review/release and customer delivery. Q20/Q24 now allow canonical email intake only after verified sender/account matching; unmatched messages remain pending verification. Q21/Q22 define the case-scoped Support role and the Leader-check/Manager-approval/Support-release handoff. Q23 permits a normal portal deep link requiring sign-in; file attachments and signed Storage links remain prohibited. See platform-spec.md §§10.1–10.3.

| Candidate event | Potential recipient | Candidate notification | Decision dependency |
|---|---|---|---|
| Support records an externally emailed request and a Quote Request reference is generated | Submitting customer/contact (where identity and consent allow); responsible Support/Manager | Confirmation with the reference and next step; internal intake record created | Q20, Q24 |
| Production job is assigned or reassigned | Newly assigned Leader and/or Designer; previous assignee; Manager | Assignment, changed owner and next required action | Existing Manager → Leader → Designer chain; Support does not assign production staff |
| Designer submits versioned work | Leader | Submission waiting for first completeness check | Existing event #32; Leader performs the first check |
| Manager approves a Leader-checked submission and it awaits Support release | Support users assigned to the customer-service case; Manager where oversight requires | Exact approved version is ready for customer publication | Q22 resolved; queue is limited to the approved submission version |
| Support performs an authorized release | Customer; Manager/Admin where oversight requires | Customer-facing publication confirmation and next step | Q22/Q27 resolved; Support cannot approve or change the version |
| Released work is published | Customer | Files ready notice with a normal portal deep link; sign-in and authorization required | Q23 resolved; no attachment or signed file link |

**Delivery safety remains unchanged:** Support release publishes the exact approved version in the portal and triggers the customer notice. Email does not carry attachments, file contents or signed Storage URLs. Q23 is settled: email may include a normal portal deep link, and the customer must sign in and pass current authorization before viewing files. PayPal/card wording is unclear and does not add payment notifications or payment-processing events (Q25).

Notification reliability requirements continue to apply: persist the business event before queuing notices, use recipient authorization at delivery/open time, deduplicate retries, keep customer-safe and internal messages separate, and never let email failure roll back a saved request, submission, approval or release.


## 11. Screenshot-backed queues and production handoffs

The nine `web.zip` screenshots show Today's/All quote, order and vector registers, Designer assignment in list rows, a separate Process form with Send, and a date-filtered Designer report. They are visual references only; the current notification catalogue remains authoritative until the Owner approves changes. The screen-by-screen mapping and Q28–Q35 are in platform-spec.md §12.

- A Today/All view is a filter/read model, not a separate event or notification stream. Keep notifications for meaningful actions already defined in the event catalogue; do not email users for each list refresh or report count.
- Leader Today/All queues are limited to delegated production jobs within the Manager's client scope (Q29 resolved). Notify only the Leader for jobs delegated to them; do not notify Leaders about unrelated quote/customer/commercial records.
- A Designer's Process **Send** action should create a versioned submission and trigger the existing Leader first-check notification; it should not notify the customer that work is delivered before Manager approval and any approved Support release.
- Output variants are repeatable child records (Q32 resolved); notifications reference the job/submission version, not each uploaded file unless reviewer action is required.
- Date-range Designer reports (Q34) are generated views, not notification events. Any future scheduled report delivery needs a separately approved recipient/scope/channel rule.
- Received Date, Sent Date and Release Date must be derived from the corresponding canonical events. Do not infer or send a release notification from a field edit that is not an authorized release transition.


## 12. Round 24 email intake and portal-link behavior

**Email-originated requests**
- After Support verifies the sender and matches them to a verified customer account/member, the system creates the canonical Quote Request through the same operation as portal intake. Notify the verified submitting contact with the QT reference and next step, and notify the assigned Support/Manager queues after durable save.
- Do not send a customer-facing request confirmation, quote details or file links to an unmatched sender. Pending-verification intake produces internal notices only to authorized Support and, where review is required, Admin. Use the standard account verification/invitation flow before creating the canonical request.
- Persist the request and audit event before queuing email. Email failure must not roll back intake or create a duplicate QT reference.

**Portal deep links**
- Customer-facing quote, order and file-ready emails may include a normal first-party HTTPS link to the relevant portal page. It is a navigation link, not a grant: the customer signs in, then the app rechecks current company membership, record authorization and file permissions. A stale/revoked account sees no access.
- No deliverable attachments, embedded files, signed Storage URLs or resource bearer tokens in notification emails. Standard account-verification/reset messages remain separate auth flows and do not replace portal authorization.
- The email subject/body must not disclose internal notes, partner identity/cost, payment data or unnecessary design/file details. Do not send production-only workflow events to the customer.
- The Q25 PayPal/card reference remains unresolved and does not add payment notices, checkout reminders or payment-provider events to the MVP.

The notification catalog's recipient scoping, idempotency, retries and durable-event rules remain unchanged.



## Round 57 — Support quote desk and Senior Sales relationship notifications (2026-12-28)

Add these events to the existing notification/outbox and delivery system; do not introduce a separate Sales notification service.

| Event | Customer | Support | Senior Sales | Manager | Admin/Owner |
|---|---|---|---|---|---|
| Customer portal Order Request submitted | Confirmation | Assigned Support / Support queue | — | Only if escalation or assigned-account rule requires | Oversight digest/exception |
| Support creates quote from email/forwarded artwork | Only when quote is sent | Creator/assigned case status | — | Only when escalation is required | Audit/oversight |
| Formal quote sent | In-app/email with quote link | Creator/assigned Support | Read-only if assigned account | Escalation only | Audit/oversight |
| Customer approves quote online | Confirmation | Assigned Support | If assigned relationship owner | If escalation/assigned oversight requires | Audit |
| Support records external customer approval and converts | Customer confirmation | Actor/assigned Support | If assigned relationship owner | If escalation requires | Audit |
| Senior Sales customer assignment/reassignment | — | — | Assigned employee | Assigning Manager confirmation | Audit/oversight |
| Senior Sales follow-up due | — | — | Assigned employee | Optional overdue/oversight summary | Digest/oversight |
| Senior Sales submits Request Quote to Support | Customer notice when a formal quote is sent, not merely on internal handoff | Assigned Support queue | Handoff receipt/status | Escalation only | Audit |
| Free Trial quote sent/redeemed | Quote displays the Free Trial line | Assigned Support | If assigned to customer, read-only customer-facing history after publication | Escalation/oversight only | Redemption audit |
| Direct Order confirmed | Confirmation with OR reference and normal portal link (no attachments/signed URLs, Q23) | Assigned/oversight queue as configured | Read-only if assigned account | Assigned-client oversight | Audit |
| Unmatched/unverified intake (Q24) | **None** — never send confirmation, quote details or file links to an unmatched sender | Internal Support queue | — | — | Admin review if required |

All notifications remain idempotent (`dedupe_key`) and tied to canonical records. A failed email must not lose a request, duplicate a quote/order, consume trial eligibility or change workflow state. Links re-check current role and assignment authorization when opened (Q23). Do not disclose internal Designer files, internal notes, partner identity/cost or another customer's information. Before planning any `accept_quote()` notification lookup change, inspect `0039_workflow_automation.sql` and the live test DB definition (do not rely on `0038`).

**Phase 1 assignment/claim events (2026-12-28).** Staff-role provisioning changes notify Admin (grant/revoke, actor, role key, timestamp) with no customer content. Senior Sales assignment, temporary-cover grant, reassignment and revocation notify the assigned Senior Sales employee, the assigning Manager (confirmation) and the audit trail; no customer notification. Support queue claim notifies the claiming Support user and records the ownership change in `workflow_events`/`activity_events`; assign/reassign/release notify the previous and new assignees plus the assigning Manager/Admin when they acted. Manager/Admin overrides are notified to the affected Support user and the acting Manager/Admin. No customer-facing email is sent for a claim, reassignment or release, and unmatched/pending-verification intake still sends nothing. Every event is keyed by a stable `dedupe_key` (for example `support.claim:<quote_request_id>:<staff_profile_id>` and `support.assignment:<assignment_id>:<action>`) so retries cannot duplicate ownership notifications.
