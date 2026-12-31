# Meridian Stitchworks — Production Workflow (Designer, Leader and Manager)

**Purpose:** Define how jobs move from a confirmed order to approved delivery, how Patch orders are prepared in-house, and how the Manager, Leader and Designer coordinate production in the screenshot-labeled **For Digitizer’s/Vector Team** section.
**Audience:** Anyone building or operating `/production/` and the production parts of `/manager/`.
**Read with:** [platform-spec.md](platform-spec.md), [architecture.md](architecture.md), [security.md](security.md).

**Role and label rule:** The named production assignee is the **Designer**. The **Leader** supervises delegated production jobs and coordinates the Designers assigned to those jobs. The **Manager** owns client/order operations and workload, assigns each job to a Leader, and retains operational oversight. Designer and Digitizer describe the same production person/function; they are not separate roles. Preserve the screenshot labels: the individual field is **Designer**, the separate field/filter is **Leader**, and the production section heading is **For Digitizer’s/Vector Team**. Do not invent a combined role label; preserve the screenshot’s separate **Designer** and **Leader** fields. Production skills are `digitizing`, `vector_art` and `patch_prep`; one Designer may hold several.

**Patches are manufactured by an outside partner.** In-house work on a patch order is preparation only (artwork, digitizing where needed, proof, handoff material). The partner order, receiving, quality check and shipping are run by the Manager and described in platform-spec.md §7.5 and §7.3 below.

## 1. Principles

1. **Everything needed is on one screen.** If a Designer has to ask for information the customer already gave, the packet is wrong.
2. **Work is pushed, not hunted.** Designers do not browse for or self-assign jobs. The Manager creates/plans the job and assigns it to a Leader; the Leader selects/coordinates a Designer from the shared work-available list defined in platform-spec.md M6. Each assignment is recorded and access is limited to the active Designer assignment.
3. **Questions go through the Leader to the Manager.** The Leader handles team coordination; the Manager resolves order/customer-level questions. Neither Designer nor Leader contacts the customer directly.
4. **Make rework cheap and rare.** Structured instructions in, structured feedback back, previous versions one click away.
5. **Never trade isolation for speed.** Convenience features (reuse, packets, suggestions) may only draw on data the Designer is already allowed to see for that assigned job.
6. **Measure jobs, not people.** Time and quality data supports planning and process fixes. It is not a surveillance feed.

## 2. Job lifecycle

```
Order item (confirmed)
   │  Manager plans
   ▼
Job: queued ──assign──▶ assigned ──start──▶ in_progress ──submit──▶ submitted_for_review
                                   │  ▲                                  │
                                   │  └──── revision_requested ◀─────────┤ (return with reasons)
                                   ▼                                      ▼
                               blocked (question routed through Leader to Manager)           approved ──▶ delivery / next job
```

Statuses match architecture.md §7: `queued → assigned → in_progress → submitted_for_review → approved`, with `blocked`, `revision_requested` and `cancelled`. Status changes happen only through validated domain transitions.

**Rules**
- A job exists only for a confirmed order item.
- The submitter cannot approve their own submission.
- `blocked` requires a reason and pauses the due-time clock. The clock resumes when the Manager’s answer is recorded and relayed through the Leader.
- Cancelling a job preserves its files, history and time entries.

## 3. What the Manager plans and the Leader assigns

For each confirmed order item, the Manager creates one or more jobs and assigns each job to the responsible Leader. The Manager sets the order-level plan and constraints; the Leader selects/coordinates the named Designer from the shared Designer list, not from an Admin-mapped Leader-specific roster, and confirms the Designer has the required skill and approved work eligibility.

Current enforcement (test-verified 2026-12-31): the Manager requests eligible Leaders for a specific job. The database returns only active staff with the current, non-revoked Leader role. The assigned Leader requests the Designer roster for that same job; it returns only active Production staff with an active staff_skills record matching the job type. The canonical assignment operation independently checks the target role and skill. UI filtering is not the security boundary. A Manager cannot directly assign a Designer or view the Designer candidate roster before a Leader is assigned.
 The Designer field records the individual doing the production work. Both assignments are retained in job history. The Active/Inactive badge follows platform-spec.md M6/Q1/Q19: Active means a valid signed-in session; Inactive means no valid signed-in session. Both Leaders and Managers see it in their authorized Designer views. It is informational and does not gate assignment; Admin visibility and availability/capacity enforcement remain subject to Q19.

| Field | Notes |
|-------|-------|
| Job type | Digitizing, Vector Artwork or Patch preparation |
| Priority and due time | Rush is a flag with a due time, not a vague label. Due time is prefilled from the turnaround quoted and accepted for the matching quote line/design. Turnaround is quoted per quote line after the Manager reviews the artwork (digitizing is typically under 24 hours as an operational observation, not a promise); calculate it in business hours using the Admin-configured US Central business calendar, including approved working hours/holidays, with no fixed default table. Store instants in UTC and display deadlines in America/Chicago. A Manager can change a due time; the change and reason are logged |
| Instructions | Manager's job-level notes and Leader's team instructions, separate from the customer's notes |
| Estimated effort | Minutes, defaulting from the standard time for that job type once data exists |
| Required deliverables | Slots the Designer must fill (see §6). Pre-filled from the order item's requested formats |
| Dependencies | Only where truly sequential (see §7) |
| Skill required | Used to filter who can be assigned |

Variants of the same design (for example, the same logo in two sizes or three machine formats) stay **in one job with one packet** unless they need different people or different due times. This avoids duplicated setup and duplicate files.

## 4. The Designer’s workspace — **For Digitizer’s/Vector Team**

### 4.1 My Queue

- Shows only my active assigned jobs.
- Ordered by due time, then priority. Rush is visible at a glance with text, not colour alone.
- A single **Next up** card with the job to start now.
- Each row shows: job reference, type, customer code, due time and time remaining, status, and whether a revision is waiting.
- Revisions are sorted above fresh work of the same due time.
- Empty queue shows a plain "No jobs assigned" message, never other people's work.

### 4.2 Job Packet

One screen, in this order, with the most-needed information first:

1. **Header:** job reference, type, due time and countdown, priority, status.
2. **What to make:** category-specific specification taken from the order item.
   - Digitizing: request type, final width and height, placement, garment or substrate, cap details if relevant, required machine formats, thread brand or colours, appliqué or 3D puff areas, smallest lettering, exact text, machine notes.
   - Vector Artwork: task, intended use, output formats, size or application, colour count, Pantone references, fonts, layers or spot colours, printer or RIP notes.
   - Patch preparation: construction, size, shape, quantity per design, backing, border, colours, Pantone references, whether patch digitizing is needed, and what the proof or mockup must show. The Designer never sees which partner will manufacture it.
3. **Artwork and reference files**, with previews, file names and sizes.
4. **Manager instructions** and any **previous revision feedback** pinned at the top when present.
5. **Related approved work** for the same client (see §8), if any.
6. **Deliverables required** (the slots to fill).
7. **Self-QA checklist** for this job type.
8. **Actions:** Start, Pause, Ask a question, Submit.

"Not sure — please advise" values from the customer are shown plainly as "Customer unsure — your call", so the Designer decides rather than guessing what the field means.

**Download packet:** one bundle with the specification sheet plus the permitted input files, so work can start in the Designer's own software without clicking through each file.

### 4.3 Ask a question

- A short form with a category (artwork unclear, size conflict, missing information, format question, other), a message and optional attachment.
- Marks the job `blocked` and pauses the clock if the Designer cannot continue. They can also ask without blocking.
- Goes first to the Leader for team coordination, then to the Manager's clarification inbox when an order/customer-level answer is needed. The Manager answers directly if they can, or asks the customer and relays the answer.
- The answer appears in the packet history so the next person to open the job sees it.
- This is the only communication path from a Designer outward: Designer → Leader → Manager. It is internal, never customer-visible.

### 4.4 Submit Work

- Shows each required deliverable slot with its status (empty / uploaded / invalid).
- Validates file type and extension per slot on the server. Rejects wrong formats with a clear message, for example "This slot needs a .DST file".
- Auto-names files from the job reference, version and format so naming is consistent and customers receive tidy files.
- Requires the self-QA checklist to be completed.
- Allows a short note to the reviewer.
- Creates an immutable version. Uploading again creates a new version; earlier ones are never overwritten.
- Submission is blocked until required slots and the checklist are complete. This is the main protection against "forgot the sew-out image" rework.

## 5. Review and revisions

### 5.1 Leader check and Manager approval

- The Leader performs the first production check for completeness, required formats and adherence to job instructions, then routes the submission to the Manager review queue.
- The Leader records Pass or Fail for each job checklist item and may add an item-specific note. Every required item must be answered; all required items must pass before the Leader can approve. A failed required item must be returned for correction with at least one reason. Results are stored in the existing production_jobs.leader_check_results field; no second checklist-results system is created.
- The database validates that each checklist ID belongs to the reviewed job, appears only once, and covers every required checklist row. Browser checks are usability aids; the database remains authoritative.

- The Manager reviews work for assigned clients against the order and customer requirements; the Manager or Admin may **Approve** or **Return for revision**. The reviewer must not be the submitter.
- The review view includes the packet, instructions, submitted files/previews, the Designer’s checklist and notes, and the previous version for comparison.
- Only **approved deliverables** become visible to the customer. Working files never do.

### 5.2 Structured revision feedback

A return requires at least one **reason code** plus a note, and can point at a specific file. Suggested codes (finalize in Phase 0):

| Group | Examples |
|-------|----------|
| Specification mismatch | Wrong size, wrong placement, wrong format, wrong colours |
| Technical quality | Density or underlay, pull compensation, trims or jump stitches, thread breaks risk, small lettering legibility, registration |
| Artwork quality | Shapes or curves, missing details, wrong fonts, colour separation, layer structure |
| Packaging | Missing deliverable, naming, design sheet incomplete |
| Customer change | Customer asked for a change after submission |

Returning a job normally puts it back in the same Designer’s queue, flagged as revision, with the Manager’s reasoned feedback (relayed by the Leader where useful) pinned in the packet. The reason codes also feed quality reporting (§9).

Revisions caused by a **customer change** are marked separately from revisions caused by **work quality**. This matters for any billable-revision policy (platform-spec Q5) and keeps quality metrics fair.

## 6. Deliverables by job type

Required slots are generated from the order item and can be adjusted by the Manager. They are not hard-coded prices or promises.

**Digitizing**
- Machine file(s) in every requested format (DST, PES, EXP, JEF, VP3, XXX, EMB/source, or others requested).
- Sew-out image (JPG or PNG) showing how the design stitches.
- Design sheet (PDF or JPG) with colours, stitch count, size and notes. Confirm with the business that a design sheet is provided (service-catalog.md marks this "confirm").

**Vector Artwork**
- Final vector file(s) in every requested format (AI, EPS, PDF, SVG).
- PNG preview.
- Colour separations or spot-colour files when the task is separations or print-ready preparation.
- Fonts note or outlined text confirmation.

**Patch preparation (manufacturing is outsourced)**
- Digital proof or mockup (customer-visible after review).
- Patch digitizing file or clean vector artwork, where the construction needs one.
- Production-ready specification sheet for the handoff pack: construction, size, shape, quantity per design, backing, border, colours and Pantone references. The system assembles the final pack from approved outputs; the Designer supplies the content.
- The customer proof decision, partner order, receiving check and shipping are **not** Designer deliverables. They are recorded by the Manager (§7.3).

## 7. Dependencies and proofs

### 7.1 Dependencies between jobs

- Add a dependency only where work is truly sequential, for example vector clean-up before patch digitizing. Everything else runs in parallel.
- A job with unmet dependencies is `queued` but not assignable to start. It shows as "Waiting for <upstream job reference>".
- When the upstream job is approved, the system attaches its approved outputs to the downstream packet and notifies the assigned Designer (or the Manager if not yet assigned). No manual file passing.

### 7.2 Proof gate for patches (and optional for digitizing)

1. Designer submits the digital artwork proof/mockup.
2. Manager reviews and publishes that proof to the customer.
3. Customer approves or requests changes in the authenticated portal.
4. A change request becomes a linked revision/edit job with the customer's notes attached (internal copy only; the Designer sees the instructions, not the customer's identity).
5. If a physical patch sample is required, the partner produces the actual sample and sends high-resolution photographs to the Manager. The Manager uploads the exact sample images as a versioned customer proof in the portal.
6. Customer approves the pictured physical sample or requests changes online. Do not routinely courier the physical sample to the customer. Bulk production starts only after the required sample-image approval and approved prep job.
7. Preserve both the original digital artwork proof decision and the later physical-sample photo decision as separate events; one does not silently replace the other.

For Digitizing, an Admin setting can require customer approval of the sew-out image before delivery. Default is off.

### 7.3 Outsourced patch production (Manager-run)

After the approved prep job and digital artwork proof, the Manager runs the outsourced fulfilment steps. Designers have no part in these steps and cannot see partner details.

1. **Handoff pack** is generated from approved outputs and specs. It excludes customer name, contact details and price.
2. **One partner order per confirmed Patch order** is recorded with the selected partner, reference or PO number and agreed lead time; that partner fulfils the order's approved design items. A different Patch order may use a different partner. The pack is sent outside the platform in this version and the send is logged. Partner cost (PKR) is recorded separately by Admin/Owner and is never visible to Managers.
3. **Sample image approval (when required):** The partner produces an actual physical sample and sends high-resolution photographs to the Manager. The Manager uploads the exact image version to the Customer Portal; the customer approves or requests changes there. No routine physical sample shipment to the customer. Record sample-image version, customer decision and timestamps. Do not start bulk manufacturing until required approval is recorded.
4. **Tracking:** partner confirmed, sample stage (when used), bulk in production, shipped.
5. **Receiving and quality check:** the finished batch returns to Meridian; record quantity count, physical inspection result and photos. A failed check opens an issue and a remake or refund decision; the order item is not marked delivered.
6. **Dispatch** to the customer with carrier and tracking.

If the partner needs a change to the artwork or a spec is unclear, the Manager can raise a new prep job for a Designer with the partner's request written as ordinary instructions (without naming the partner). Full requirements and statuses: platform-spec.md §7.5.

## 8. Efficiency features, in priority order

**P0 foundations (the workflow above):** My Queue, Job Packet, packet bundle, required deliverable slots, structured Ask a question, versioned submissions, structured revisions.

**P1 accelerators**

| Feature | What it saves | Safeguard |
|---------|---------------|-----------|
| **Self-QA checklist per job type** | Catches the common defects before review, so first-pass approval rises | Results stored with the submission |
| **Related approved work auto-attached** | Repeat logos, new sizes and format swaps start from the last approved file instead of from scratch | Only the same client's approved work, only for an assigned job |
| **Assignment suggestions** | The Manager can choose a suitable Leader; each Leader can choose a suitable Designer | Suggestions are advisory only. The Manager confirms the job-to-Leader assignment; the Leader confirms the Designer assignment within the delegated job/client scope. Consider skill, availability, workload and familiarity with the client's earlier designs |
| **Availability and capacity** | Prevents assigning to someone off shift or already full | Based on declared hours and leave, and estimated minutes of open jobs |
| **Dependency auto-release** | Removes manual hand-offs between vector, digitizing and patch steps | Follows the dependency rules in §7.1 |
| **At-risk alerts** | Late work is caught early | Admin-configured business-hours thresholds; alerts go to the assigned Manager and assigned Designer as appropriate, not to customers |
| **Time entries per job** | Builds real standard times, improves estimates and planning | Per job only; visible to Manager and Admin |
| **Variants in one job** | One setup for several sizes or formats | Manager decides when to split |

**P2 (design for, do not build yet):** Rule-based auto-assignment configured by Admin and executed on a Manager's behalf, with every automatic assignment recorded with its rule; batch tools; template libraries for common spec combinations.

## 9. Measurement

All figures are derived from canonical job, submission and review records. Nothing is stored as a separate editable counter.

| Measure | Definition | Used by |
|---------|------------|---------|
| First-pass approval rate | Submissions approved with no revision ÷ submissions | Manager, Admin |
| Revision rate, by reason code | Returns per job type, split work-quality vs customer-change | Manager, Admin |
| On-time rate | Jobs approved before their due time (excluding paused blocked time) | Manager, Admin |
| Cycle time | Assigned → approved, per job type and category | Manager, Admin |
| Queue age | Time a job waits before assignment and before start | Manager, Admin |
| Estimate accuracy | Estimated vs actual minutes per job type | Manager, Admin |
| Clarification rate | Jobs needing a question ÷ jobs. High values point to a weak packet or weak quote form | Admin |

Managers see these for their assigned clients only. Admin sees all, by Designer, Manager, client and category.

Use the numbers to fix the process first: improve the form, the packet or the checklist. Only then look at individuals.

## 10. Isolation guardrails specific to production

- A Designer's queries are limited to jobs with an **active assignment to them**. Removing the assignment removes access immediately, including to files and signed links.
- Packets are built from a defined set of order-item fields. Price, discount, terms, payment details, customer contact details and other customers' data are never included, whether in tables, views, search, exports, APIs or file metadata.
- Related-work attachments follow the same customer account as the assigned job. A Designer cannot browse a client's library; they see only what the system attaches to the job.
- Designer clarifications, comments and time entries are internal. They are never customer-visible.
- Managers and Leaders see production staffing information needed for their responsibilities: Managers see Leader ownership and overall workload; each Leader sees the shared pool's Designer names, skills, work availability and workload needed to select available Designers. This does not expose other clients' jobs or other Managers' clients.
- Admin can see every job in every queue.
- Manufacturing partner identity, partner orders, handoff packs and partner cost are invisible to Designers, including through file metadata, job history and instructions.
- Pricing mode (Priced or Free trial) is commercial information and is hidden from Designers. A free trial job is produced and reviewed exactly like any other job.

## 11. Tests this workflow must pass

- Designer A cannot open Designer B's job by ID, search, file link or Storage path.
- Designer cannot see any price field, quote total or customer contact detail, through UI, API, direct database access, export or file metadata.
- Submit is rejected without required deliverables or checklist.
- Wrong file type in a slot is rejected on the server.
- A re-upload creates a new version and keeps the old one.
- Submitter cannot approve their own work.
- Designer has no endpoint to message a customer.
- Blocked job pauses the clock; answering resumes it.
- Revision returns to the same Designer with the feedback visible.
- Dependency approval attaches outputs and unlocks the downstream job exactly once, even on retry.
- Removing an assignment or deactivating a Designer ends access at once.
- Manager cannot assign jobs to disabled or unqualified Leaders, or outside assigned-client scope; Leaders cannot assign jobs to disabled or unqualified Designers. Active/Inactive means whether a valid authenticated session exists; it is not staff-account activation or work availability, and an Inactive badge alone does not gate assignment (platform-spec.md Q19).
- Related-work attachment never includes another client's files.
- Designer cannot read partner identity, partner orders, handoff packs, partner cost or shipping details through UI, API, database access, exports or file metadata.
- Partner order cannot reach `sent` without an approved customer proof and an approved prep job.
- Handoff pack contains no customer name, contact details or price.
- Failed receiving QC does not mark the item delivered.
- Job due time prefills from the accepted turnaround; manual changes are logged with a reason.
- A Designer's packet for a free-trial line shows no pricing mode, amount or trial label, and no shipping line.


## 12. Partner voice-note intake and Support release handoff — Round 23/24 defaults recorded

The December 20 Roman Urdu transcripts describe Support receiving and recording work, generating a reference, assigning it to an employee, receiving Designer submissions after a Leader check and releasing completed work. See platform-spec.md §§10.1–10.3 for the source interpretation and the Q20/Q23/Q24 intake and delivery defaults.

**Support role:** Support is a separate least-privilege staff role in the existing Manager workspace. It works only on explicitly assigned customer-service cases and does not inherit a Manager's client-wide scope. Support records customer communications and routes a case to the responsible Manager; it does not assign/reassign production jobs or change their ownership.

**Production assignment chain:** Manager assigns each production job to a Leader. The Leader assigns or coordinates the named Designer. The Designer sees the permitted Job Packet, instructions and comments in their own production queue, then uploads a versioned submission.

**Review and release chain:** Leader performs the first completeness check. Manager performs final quality review/approval. Only the exact Manager-approved submission version enters the Support release queue. Support may publish that version to the Customer Portal and trigger the customer notice; Support cannot approve, alter, replace or release unapproved work. The release event records Support actor, timestamp, approved submission version and outcome.

**Intake and delivery remain bounded:** Support may create an email-originated Quote Request only after the Q24 sender/account verification and membership checks; unmatched messages remain in restricted pending verification and cannot enter production. The quote-first invariant remains. Q23 permits an ordinary portal deep link in the email notice, but sign-in and current authorization are required. Email attachments and signed Storage links remain prohibited.

The screenshots are described separately in §13 and platform-spec.md §12.


## 13. Screenshot-backed Job Detail, Process and print sheet reference

The nine supplied legacy USA Digitizers screenshots in `web.zip` show a Leader account dashboard, quote/order/vector registers, an Order Detail page, a separate Process page, a one-page printable work sheet and a date-filtered Designer report. Their full interpretation and the related Q28–Q35 defaults are in platform-spec.md §§10.3 and 12. Treat them as workflow references, not as permission rules or a pixel-perfect Meridian design.

**Job Detail / Process separation:** The reference Order Detail page exposes the request/order requirements, Customer Instructions, Admin Instructions, assigned Designer and a `For Digitizer's/Vector Team` technical section. Its separate Process page carries the job information forward, provides production input fields, has per-option Upload Files controls, comments, and Send/Reset actions. Meridian should present the authorized specification and instructions in the Job Packet, then provide a separate submission form for production outputs. Sending submits a version for the Leader's first completeness check and Manager's final quality approval; it does not directly complete the customer order. Only after Manager approval may Support publish that exact version through the separate release action.

**Additional technical fields shown in the reference:** machine count, machine condition, needle count, thread, needle brand, backing (Pique/Jersey), brand, backing (Cotton/Twill), model, cap backing, needle number, number of heads and production comments. These need Phase 0 classification as customer constraint, Manager/Leader instruction or Designer-entered actual. Display only fields relevant to the job's service type. Do not expose partner data, prices, payment status or unnecessary customer identity.

**Production outputs / variants:** the Process screen shows Option A and B with Height, Width and Stitches plus file upload controls. The print sheet shows Option A, B and C with Height, Width, Stitches, Colors, Trims, Sewout and Machine. Q32 is resolved: use zero or more repeatable named size/format variants attached to the submission version; each variant carries applicable requested and actual technical fields and its own immutable deliverable-file versions. A different design is a separate job; a correction is a new revision/submission version.

**Printable production sheet:** consider a one-page print view/PDF containing the order/job reference, dates, design/PO, required format, dimensions, placement, fabric, colors, urgency, design type, customer instructions, internal/additional comments, Designer note, output variants and audit-derived approval/sent/digitized details. It must be generated from canonical records, respect the viewer's scope and never become another editable source of truth. Q35 defines the approval/sent/digitized and release-date semantics.

**Role boundary:** The example account is labelled Leader but can navigate Today's/All Quotes, Today's/All Orders and Today's/All Vectors. Under resolved Q29, Meridian Leaders see Today/All production jobs delegated to them within the Manager's client scope, not global commercial registers. New/Edit/Revision/Free meanings are set by Q31 in platform-spec.md §10.2; Q34 defines report counting rules and visibility in platform-spec.md §10.3.


## 14. Round 24 Designer reports and printable job-sheet rules

**Designer report model (Q34)**
- Reports are read-only summaries derived from canonical job classifications and workflow events, not manually maintained counters.
- Count a New or Edit Job once when its first Manager final approval occurs in the selected range. Count each Revision cycle once when its corrected submission receives final Manager approval; do not count individual uploads, autosaves or repeat submissions as new completed work.
- Free is shown as a non-additive subset of eligible Digitizing jobs whose accepted quote line is Free trial. It is not another job classification and is not added to New/Edit totals.
- All Quotes means distinct Quote Requests with a sent Quote Version in range. Edit Quotes means distinct requests with a revised/replacement Quote Version sent in range. Quotes Converted to Order means distinct accepted Quote Versions that created an Order in range. These are commercial funnel measures for Manager/Admin views, not Designer/Leader production totals.
- Edits on Designer's Original Jobs links later Edit Jobs to the Designer associated with the original completed job. Display it as context/lineage, not automatic fault, performance scoring or production credit.
- Report ranges use America/Chicago local dates converted to UTC. Designer sees only own production; Leader sees delegated-team production; Manager sees assigned-client production and authorized quote funnel measures; Admin sees all. Support receives no general Designer report. Do not expose customer identifiers, payment or quote amounts to Production.

**Print-sheet event mapping (Q35)**
- Generate the sheet from the authorized Job Packet, Order Item, repeatable output variants, immutable submission versions and audit events. Never create a second editable worksheet record.
- Display **Approved By** as the Manager who approved the exact submission version, with event time and version.
- Replace the ambiguous legacy **Sent By** label with **Assigned to Designer by**, derived from the Leader assignment event and timestamp.
- Display **Digitized By** as the Designer who submitted the approved output variant/version. When variants have different submitters, show the actor per variant.
- Display **Customer Release Date** as the Support publication time for that exact approved version in the Customer Portal. A customer's download is a separate event and must not be inferred from the release timestamp.
- The print/export action applies the same record/field permissions as the screen. For Leader/Designer output, use the safe customer code and exclude Customer Nick, raw account IDs, contact details and all payment/financial fields.


## 15. Round 26–27 confirmed small-edit and replacement policy (Q5)

For a small customer change after delivery, the Manager reopens the linked Edit/revision workflow against the original order item. It remains under the original Order and retains the original OR reference. Preserve the delivered version, original instructions, accepted quote/order snapshot and full activity history. The reopened work receives a new submission/revision version and passes through the normal Leader completeness check and Manager final quality approval; Support may publish only the exact newly approved version.

A full replacement is the last resort, not the default response to a small change. When a separate replacement Order is genuinely necessary, create a new official Order with a new OR reference explicitly linked to the original Order, and record the reason. Never overwrite, delete or silently duplicate the original. Keep the original commercial snapshot and delivery history. The new OR is a new operational reference, not automatically a new sale or charge. A quality correction or replacement needed to satisfy the accepted brief is not automatically chargeable. A customer request outside accepted scope requires a separately quoted and accepted change before additional work; preserve the original commercial snapshot.

Every replacement Order must follow the canonical accepted-Quote-Version-to-Order rule. Before implementation, define how a no-charge quality replacement is authorized within that rule; do not add a direct/manual Order-creation bypass. The Manager records whether the request is a small edit/revision, a quality correction, an out-of-scope change or a full replacement, with the reason and source version. Admin resolves disputed classifications. Do not create a second Free trial to cover a correction or replacement; the one-time Digitizing trial entitlement is separate from quality/revision handling.


## 16. Round 41 — production/revision journey verification (Journey E/F; implemented; no commit/push/deploy)

The accepted-quote-to-order lifecycle now drives the full production sequence for Embroidery Digitizing, Vector Services and Patches: Manager delegation → production execution → Leader completeness check → Manager quality approval → Support publishing. Jobs, submissions, deliverables and order status `completed` follow the same order/item relationships; Leader return-for-correction and Manager rejection are exercised; Support cannot approve or publish before Manager, and a Leader cannot approve their own work as Manager. A customer revision is a genuine revision of the existing order: a unique RE reference, links to the originating order and quote, no replacement order, traceable prior deliverables/history, normal review/assignment/approval/publish, and notifications/audit. `respond.ts` marks customer-requested revisions as revisions; ordinary internal quote versions are not revisions and do not create replacement orders. The production workspace browser UI is functional and the API/RPC E2E covers these transitions; a browser E2E is the next UI stage. See `docs/activity-log.md` Round 41 for the test matrix, migrations 0053–0059 and results. No commit/push/deploy; test/dev only.

---

## 17. Round 53 — Support queue authorized-job helper (0078); assigned manager_approved jobs listable (implemented; no commit/push/deploy)

Support publishing now works from the queue for assigned `manager_approved` jobs. Migration 0078 adds SECURITY DEFINER `public.support_authorized_jobs()` (own active unrevoked assignments ∪ acted-on publish/deliver); the `/api/production/jobs` support branch returns those rows directly, so the list is consistent with the RLS policy and no longer drops manager_approved jobs via base-table RLS. `job_detail` (0076) still returns only the exact `approved_submission_id` for Support — never a newer unapproved draft or its files — and returns no submission when none is approved. Helpers are SECURITY DEFINER with EXECUTE for authenticated/service_role only (not anon/PUBLIC). Verified: production-journey 100/100 (assigned manager_approved job appears; page shows approved not draft; publish/deliver; unassigned Support denied), plus the security suites green; check 0 errors/0 warnings; build Complete. Test/dev only; not deployed to production. No commit/push/deploy.


---

## 18. Round 53 final closure — 0079 helper hardening + real UI rendering + Host regression + full suite (implemented; no commit/push/deploy)

**Review blockers/hardening, all addressed (meridian-test only):**
1. **0079 — hardened `support_authorized_jobs()`.** Forward-only migration makes the SECURITY DEFINER function enforce an active Support role AND an active staff profile INSIDE the function before returning either assigned or historical jobs (not relying on the HTTP API role check — direct RPC is secure independently). Historical action events are filtered to `actor_profile_id = auth.uid()`, `entity_type = 'production_job'`, `event_type in ('job.published','job.delivered')`, so a Support user sees only their own permitted publish/deliver history, never arbitrary events. New `tests/support-jobs-helper-authz.test.mjs` (direct RPC) proves: active assigned Support retrieves assigned+acted-on jobs; active Support sees permitted action history but NOT a non-production_job event or an unrelated job; revoked Support, non-Support authenticated, and anonymous all get 42501 (cannot retrieve/execute). 11/11.
2. **Real HTML rendering in the Support page.** New `src/components/SupportCaseCard.astro` renders each case as a real `article[data-job-id]` with an approved-submission section + file list and Publish/Deliver forms (`data-action`/`data-job-id`) via Astro components — not an interpolated string. `release.astro` now fetches the queue and details by calling the same SECURITY DEFINER RPCs directly with the server client. `jobs.ts` support branch maps 42501 (deactivated/inactive support) to an empty queue instead of a 500.
3. **Host-header self-fetch removed.** No HTTP self-request, no Host-derived destination, no cookie forwarding to a Host-selected origin. Regression: a spoofed `Host`/`x-forwarded-host` still returns 200 with real cards + approved content (no draft leak), and a source-level check asserts no `x-forwarded-proto`/`headers.get('host')`/`Astro.url.origin` self-fetch remains.
4. **DOM-level tests.** The journey parses the actual returned HTML: real `article[data-job-id]` cards exist; the jobJ card shows the approved submission id + its file and NOT the newer draft id/file; a Publish form exists for the manager_approved job and no Deliver form yet; after publish a Deliver form appears and the Publish form is gone (status-dependent actions correct); customer/order present.

**Test results (meridian-test only):**
- production-journey: 114/114 (100 prior + 14 new DOM/Host assertions)
- support-jobs-helper-authz (0079 direct RPC): 11/11
- support-mutation-authz: 69/69
- rpc-auth-audit: 20/20
- route-middleware: 11/11
- `npm run check`: 0 errors / 0 warnings (71 hints); build Complete.

**`apply_mig.mjs`:** checked — it is a 28-line, guarded test-project-only migration runner (refuses non-test, does not touch the ledger) and the only migration-apply path (no package.json/scripts equivalent). It is deliberate tooling, not temporary junk, so it is retained; say the word if you want it removed.

**Outstanding (Owner decision, unchanged):** who may create/revoke Support assignments is still undecided; `support_case_assignments` remains authenticated-read-only. 0079 is not deployed to production. No commit/push/deploy; test/dev only.


---

## 19. Round 54 final closure — active queue vs historical separation (0080) + hardened apply_mig connection-target validation (implemented; no commit/push/deploy by the agent)

**The two remaining review items, both addressed (meridian-test only):**
1. **Historical jobs separated from the active Support queue (migration 0080).** Forward-only `0080_support_authorized_jobs_split.sql`:
   - `support_authorized_jobs()` now returns the ACTIVE queue ONLY — actively assigned jobs (support_case_assignments active/unassigned_at IS NULL for the caller's active staff profiles). No longer mixes acted-on jobs.
   - New `support_authorized_job_history()` returns HISTORICAL jobs — workflow_events by the caller (actor_profile_id = auth.uid(), entity_type='production_job', event_type in ('job.published','job.delivered')) that are NOT actively assigned to the caller. Clean partition: every authorized job is active OR history, never both.
   - Both enforce the active Support role + active staff profile INSIDE the function (42501 otherwise) and re-assert grants (new history fn is not anon/PUBLIC; authenticated + service_role). No draft current_submission_id in either.
   - jobs.ts support branch: default = active queue; ?scope=history = history (maps to the right RPC). release.astro fetches both RPCs and renders an Active queue (actionable cards) and a separate read-only History section (no forms/job_detail for unassigned historical jobs).
   - Tests: support-jobs-helper-authz.test.mjs now proves active={jobA}, history={jobB}, partition/no-overlap, and 42501 on BOTH functions for revoked/non-support/anonymous (21/21). The journey gained a historical job (Support acted on it via workflow_event but is not assigned) and asserts the page renders it in #history NOT #queue, while jobJ is in #queue NOT #history, plus the API default list = active (jobJ, not jobH) and ?scope=history = historical (jobH, not jobJ).
   - Fixed a test-harness bug found while verifying: the journey api() helper was appending / to paths with query strings (?scope=history -> ?scope=history/), corrupting the scope; it now preserves query strings.

2. **apply_mig.mjs connection-target validation strengthened.** The old version only checked SUPABASE_URL's host while connecting via SUPABASE_SESSION_POOL_URL (the actual target wasn't validated). It now validates the real connection target before/during connect: (a) SUPABASE_URL host == test ref; (b) SUPABASE_SESSION_POOL_URL is a Supabase pooler AND its username embeds the test ref (postgres.<testref>, how the pooler routes the project); (c) the live connected current_database() == expected test DB. It refuses (exit 2, no connect) on any mismatch. Verified: accept path applied 0080; refusal on a non-test pooler username (exit 2) and non-test API host (exit 2), both before connecting.

**Test results (meridian-test only):**
- production-journey (incl. 0080 UI + API separation): 120 passed, 0 failed
- support-jobs-helper-authz (0080 split): 21/21
- support-mutation-authz: 69/69
- rpc-auth-audit: 20/20
- route-middleware: 11/11
- npm run check: 0 errors / 0 warnings (71 hints); build: Complete

**apply_mig.mjs:** now connection-target validated (see above). Still retained (only migration-apply path; guarded to the test project).

**Outstanding (Owner decision, unchanged):** who may create/revoke Support assignments is still undecided; support_case_assignments remains authenticated-read-only. 0080 is not deployed to production (test/dev only). No commit/push/deploy by the agent.

**Git note:** the split work is present in the working tree; a commit 44c0458 (the split) exists that the agent did not create (the environment auto-commits, as with 9dd94ad). The latest journey-test refinements (UI/API separation assertions + api-helper fix) are uncommitted. The agent ran no commit/push/deploy/reset.



## Round 57 — Designer local-software submission and Support publication boundary (2026-12-28)

**Manager automation stays Manager-owned (verified 2026-12-28).** `quote_requests_automate_trg` originates in `0039` and calls `private.quote_requests_automate()`, whose active definition reflects `0042`–`0044`: it assigns the account's primary Manager first, falling back to the least-loaded active Manager only when no primary exists, then writes workflow events and a Manager notification. This is not least-loaded-only, and it is not a Support assignment. Support triage and Manager ownership are separate responsibilities and coexist: the automation remains in place until Phase 1 routes new verified requests into the shared claimable Support queue, and existing production-job Support assignments and the Designer → Leader → Manager → Support publication chain are unchanged.

This clarification aligns production with the Support-led quote/order workflow in platform-spec.md §57. It does not introduce another production workflow.

- A Designer performs Digitizing/Vector work in their own local specialist software. Meridian supplies the assigned job packet, source artwork, specifications and instructions; it is not a replacement for that software.
- The Designer uploads completed machine/vector files, previews, sew-out images and applicable notes through the existing job-submission and immutable-version mechanism. Do not create a second Designer upload/submission system.
- Leader performs the first completeness/production check and routes the submission to the Manager. Manager remains the final production-quality approver.
- After Manager approval, Support reviews the exact approved version for release completeness and publishes that version to the customer. Support must not approve technical quality, substitute a different version, expose an unapproved upload or bypass Leader/Manager approval.
- Customer proof decisions and revision requests continue through the existing proofs / proof_decisions model and linked revision/job flow when implemented. Keep digital artwork proof and any physical patch-sample photo as separate proof kinds/events; do not confuse a free Digitizing Trial with a physical Patch sample.
- Digitizing, Vector and Patch preparation continue to use existing service categories, order items, production jobs and job skills. Patches remain partner-manufactured with Manager-controlled partner ordering, receiving and QC.
- All previously agreed production decisions remain intact: Q19 (Active/Inactive Designer badge reflects valid authenticated session only—no `last_seen_at`, heartbeat or inactivity timer; Inactive does not block assignment; remaining availability/capacity rules stay unresolved), Q29 (Leader Today/All show delegated jobs within Manager scope only), Q31 (New/Edit/Revision/Free classifications), Q32 (zero or more named output variants with immutable file versions—no fixed A/B/C cap), Q33 (safe customer code only; no Customer Nick, raw IDs, contact details or financial data in Production), Q34 (read-only reporting in `America/Chicago` credited on Manager final approval; Free is non-additive), and Q35 (printable sheet event-derived Approved By, Assigned to Designer by, Digitized By and Customer Release Date).


## 20. Ubuntu implementation verification — assignment eligibility and Leader checklist (2026-12-31)

- Forward-only test migrations: 20261231155601_secure_production_assignment_eligibility.sql hardens the existing assignment and roster operations; 20261231160851_leader_review_structured_checklist.sql validates structured Leader checklist outcomes. Both were applied to meridian-test (jzmfoirxibdlziiqsibt) only. Production was not accessed.
- Existing staff profiles, trusted roles, staff skills, job assignments, job checklists and production jobs remain canonical. No new table, parallel workflow or production role was added. The old unscoped production roster operation was removed and replaced by a job/role-scoped operation.
- /manager/production now loads per-job eligible Leaders. /production/ loads a job's eligible Designer roster only for its assigned Leader. Leader and Designer see role-labelled Today/All filters over their own active assignment-role rows. Today filters the canonical received/created timestamp using the America/Chicago business-day boundary (23/24/25 hours across DST); All shows all currently active assignments. Managers remain on /manager/production; Support keeps its own assigned-case experience without the production-staff filter. The existing Designer upload and immutable submission flow were preserved.
- Leader review renders each existing job checklist item with Pass/Fail and an optional note. Required items must be answered; required failures cannot be approved. Results are stored in the existing production_jobs.leader_check_results field.
- Verification: npm run check — 0 errors / 0 warnings (83 hints); npm run build:test — Complete (the existing approximately 792 kB HeroFlag3D chunk warning remains); node --check tests/production-journey.test.mjs; git diff --check; npm run test:production:journey — 144 passed / 0 failed. Added coverage verifies Today/All for both Leader and Designer, old versus current received dates, assignment-role isolation, invalid scope rejection and Manager queue separation.
- Journey coverage: wrong-role and wrong-skill denial; Manager-to-Leader and Leader-to-Designer scope; missing/failed checklist rejection; result persistence on return and approval; Designer resubmission; Manager final approval; Support exact-version publication/delivery; revisions; cross-account denial.
- This is API/cookie E2E and rendered-page verification, not a claim that dedicated browser tests for every role are complete. /admin/ now has a live overview linked to the existing clients and business-verification workspaces; staff directory/role lifecycle and reporting remain open, with role controls withheld until Q9 one-primary-role enforcement is secured; Leader and Designer still share /production/ despite role-labelled content; Designer workload/availability context and parts of progress/clarification remain follow-up work.
- No commit, push, merge, rebase or deployment. The authoritative branch remains ubuntu-round74.
