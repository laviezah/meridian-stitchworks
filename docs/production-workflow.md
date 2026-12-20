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

For each confirmed order item, the Manager creates one or more jobs and assigns each job to the responsible Leader. The Manager sets the order-level plan and constraints; the Leader selects/coordinates the named Designer from the shared Designer list, not from an Admin-mapped Leader-specific roster, and confirms the Designer has the required skill and approved work eligibility. The Designer field records the individual doing the production work. Both assignments are retained in job history. The Active/Inactive badge follows platform-spec.md M6/Q1/Q19: Active means a valid signed-in session; Inactive means no valid signed-in session. Both Leaders and Managers see it in their authorized Designer views. It is informational and does not gate assignment; Admin visibility and availability/capacity enforcement remain subject to Q19.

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

1. Designer submits proof or mockup.
2. Manager reviews and publishes it to the customer.
3. Customer approves or requests changes in the portal.
4. A change request becomes a revision job with the customer's notes attached (internal copy only; the Designer sees the instructions, not the customer's identity).
5. The partner handoff proceeds only after a recorded customer approval and an approved prep job.

For Digitizing, an Admin setting can require customer approval of the sew-out image before delivery. Default is off.

### 7.3 Outsourced patch production (Manager-run)

After the prep job and customer proof are approved, the Manager takes over the outsourced fulfilment steps. Designers have no part in these steps and cannot see them.

1. **Handoff pack** is generated from approved outputs and specs. It excludes customer name, contact details and price.
2. **One partner order per confirmed Patch order** is recorded with the selected partner, reference or PO number and agreed lead time; that partner fulfils the order's approved design items. A different Patch order may use a different partner. The pack is sent outside the platform in this version and the send is logged. Partner cost (PKR) is recorded separately by Admin/Owner and is never visible to Managers.
3. **Tracking:** partner confirmed, in production, shipped.
4. **Receiving and quality check:** quantity count, result and photos. A failed check opens an issue and a remake or refund decision; the order item is not marked delivered.
5. **Dispatch** to the customer with carrier and tracking.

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
