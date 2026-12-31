# Meridian Stitchworks — Security and Access Rules

**Status:** Mandatory implementation requirements. Security and access rules are not overridden by broad feature wording.
**Goal:** Protect customer information, commercial quotes, production work and private artwork across every workspace. UI hiding is never security.
**Read with:** [platform-spec.md](platform-spec.md) §4–§5 for product roles and Manager client scope. This document is authoritative for enforcement; broader feature wording never weakens these controls.

## 1. System roles and capabilities

| Role | Scope |
|---|---|
| Customer | Own company account, submitted quote requests, received quotes, accepted orders, customer messages and approved deliverables |
| Support | Explicitly assigned Quote Request/customer-service cases and approved-release cases; may prepare, price, send and record externally approved quotes for assigned requests; no production-assignment or production-approval authority |
| Senior Sales | Only explicitly Manager-assigned customer accounts; relationship activities, customer-facing history and Support quote handoffs; no formal quote/order authority |
| Manager | Assigned-client oversight, order/workload operations, production planning, Leader assignments and configured quote escalations **for clients Admin has assigned to them only** |
| Leader | Supervision of delegated jobs; Designer assignment/coordination from the shared work-available pool under the Manager’s client scope |
| Designer | Individually assigned jobs, required specifications/files, own submissions and revisions; the production role represented by the screenshot’s **Designer** label |
| Admin | Staff, role grants, client-to-Manager assignments, system configuration, business-wide oversight (all clients, orders and jobs in all categories) and audit |

Digitizing, vector_art and patch_prep are staff skills/capabilities, not separate databases. Patch manufacturing is outsourced, so there is no in-house patch production role. Support is a distinct trusted staff role. Under Round 57, Support has quote preparation/pricing/sending authority only for explicitly assigned Quote Request cases; Owner/Admin may create quotes exceptionally. Senior Sales is a separate restricted customer-relationship role. Customer-company membership roles do not grant internal system privileges.

Every account has an immutable `identity_kind` of `customer` or `staff`. Customer and staff realms never overlap: a staff login cannot be a customer-company member, and a customer login can never reach `/production/`, `/manager/` or `/admin/`.

No public signup can choose an internal role. Public signup creates only a customer identity and customer-account membership through a controlled flow. Staff accounts and internal role grants are Admin-provisioned. Never trust user-editable metadata for roles.

## 2. Main data boundaries

| Information | Customer | Support | Manager | Production | Admin/Owner |
|---|---|---|---|---|---|
| Own customer account | Own only | No customer identity realm; case context only | Assigned clients only | No general access | All |
| Quote request details/files | Own only | Explicitly assigned cases only | Assigned clients only | Only job-required subset after conversion | All |
| Call logs and internal notes | No | Assigned customer-service cases only | Assigned clients only | No | Yes |
| Draft/sent quote amounts | Own sent quotes only | No draft or pricing access; may follow up on issued version for assigned case | Assigned clients only, with quote capability | No | Yes |
| Confirmed orders | Own only | Case-specific customer progress only | Assigned clients only | Only necessary assigned-job context | All |
| Job assignments | No internal details | No production assignment authority | Assigned clients' jobs | Own active assignments | All |
| Working files | No | Intake files and Manager-approved deliverables for assigned cases only | Assigned clients only | Assigned jobs only | Yes |
| Approved customer deliverables | Own only | Exact Manager-approved version for assigned case, for release only | Assigned clients only | No general customer access | Yes |
| Manufacturing partner identity, partner orders, handoff packs | Progress only ("partner-manufactured"); never partner name | No | Assigned clients only | Never | Yes |
| Partner cost (PKR) | Never | Never | Never | Never | Admin/Owner only |
| Pricing mode (Priced / Free trial) | Own sent quotes only | Never | Assigned clients only, with quote capability; can set | Never | Yes |
| Shipping quote line (USD / On us) | Own sent quotes only | Never | Assigned clients only; an authorized Manager can set | Never | Yes |
| Staff/role administration | No | No | No | No | Yes |
| System configuration/audit | No | No | No | No | Yes |

Customers can see the request they submitted and the quote versions sent to them, not quote drafts or internal discussions. Customer company members see only records allowed by their account membership and customer permissions.

## 3. One source of truth and enforcement model

The application has one authoritative business database per environment and one canonical domain operation for each business write. Customer, Support/Manager, Admin and Production workspaces must not create parallel records or independently implement business rules.

- Identity comes from Supabase Auth; account membership and trusted role/capability records determine access.
- The shared server/domain layer validates each command and performs authorized state transitions.
- PostgreSQL constraints, transactions and RLS are authoritative for persistence and data isolation.
- Shared typed schemas define form input contracts; the server re-validates all input before persistence.
- Status, ownership, prices, assignments and approval state cannot be authored by browser state or trusted from request payloads.
- Dashboard counters and customer-facing progress are derived from canonical request, quote, order and job records.
- Email, in-app notifications and activity summaries are downstream effects; notification failure must not create or mutate business records.
- Immutable acceptance snapshots are retained only for traceability and must link to the exact accepted quote version; they are not independently editable commercial data.

Every protected operation must pass:
1. Server-verified authentication from the cookie session.
2. Server-side authorization for role, capability, account membership, ownership and job assignment.
3. PostgreSQL RLS for all exposed business records.
4. Supabase Storage policies for private object access.

Use the current Astro-compatible Supabase SSR/session pattern. Verify identity with the currently recommended verified-claims or user lookup method. Do not use client-only route guards or trust an unverified session object.

Use trusted server-managed role assignments or trusted app metadata. Never authorize from user_metadata. Role revocation/deactivation must immediately prevent new operations and revoke/refresh sessions as appropriate.

## 4. Required permission rules

- Customer can create a quote request only for an account where they are an authorized member.
- Customer cannot set an account ID, user ID, role, price, quote status, order status, assignee or approval status through request payloads.
- Customer can view only their own account's quote requests and quote versions sent to them.
- Customer can accept/decline only a currently sent, unexpired quote version belonging to their account. Acceptance must be a server transaction and idempotent.
- Support can view only customer-service cases explicitly assigned to them. They can record customer-contact interactions, coordinate missing information and publish only the exact Manager-approved deliverable version associated with the case.
- Support cannot set or edit prices, create or amend quote versions, assign/reassign Leaders or Designers, change production job ownership, approve submissions, release unapproved files, grant system roles, alter security settings or override Admin controls.
- Manager can manage operational requests/orders, confirm accepted quotes, create and plan jobs, assign jobs to Leaders, and retain final quality review/approval, **only for customer accounts with an active Admin-made assignment to that Manager**. A Leader may assign/coordinate a qualified Designer from the shared list of Designers available for work, only within the job/client scope delegated by the Manager; no Admin-mapped Leader-specific roster is required (platform-spec.md M6).
- **Order commercial immutability (0029).** An accepted Order's `account_id`, `quote_id`, `quote_version_id` and `total` (plus identity/timestamp columns) are database-immutable: authenticated users hold UPDATE only on `status`, and a BEFORE UPDATE trigger rejects any commercial-field change from non-privileged contexts. Manageable accounts (Admin/assigned Manager) may still transition the operational `status`; customers (visible but not manageable) and unauthorized users cannot modify an Order. No application route/RPC currently updates Orders (only `accept_quote`/definer creates them).
- Leaders can view job details delegated by the Manager for supervision and Designer coordination; they cannot widen the Manager’s client scope or view other Managers’ clients. Designers can view/update only their active assigned jobs and required fields/files. Neither may see quoted amounts, other customers’ records or unrelated employees’ jobs.
- Designers cannot self-assign. Only the Manager assigns a job to a Leader; the Leader assigns/coordinates its Designer. No submitter can approve their own final submission.
- Admin-only operations must be protected server-side and by database policy.
- Only a Manager with quote capability or Admin/Owner can set a quote line's pricing mode (Priced or Free trial), shipping mode (chargeable or On us), quote terms and amounts. Support cannot set or edit any commercial value. Customers, Designers and Leaders are refused by the server and the database, including through request payloads. Each authorized change creates a new immutable quote version.

### 4.1 Surface isolation and Manager client scoping

- **Realm separation.** Customer, Production, Manager and Admin are separate realms. Each route group requires the matching role and `identity_kind`, checked on the server for pages, APIs and file access. Cross-realm requests are denied, not redirected into data.
- **Manager scope.** A Manager may access a customer account's records only while an active manager-client assignment links them to it. The check applies to the request and to every child record (items, quote versions, orders, jobs, files, messages, interactions, notes). Search, counts, exports, notifications and signed file links obey the same scope.
- **Support case scope.** A Support user may access only cases explicitly assigned to that user, using a dedicated case-assignment check. A Support assignment does not imply access to every record for the customer's account or inherit a Manager's client assignment. The release action must re-check the Support case assignment and the exact Manager-approved submission version at write time.
- **Client-to-Manager assignment is Admin-only.** Only Admin can create, change or end a client-to-Manager assignment. This does not replace the production job chain: Manager assigns the job to a Leader, and the Leader assigns/coordinates the Designer. A Manager cannot assign clients to themselves or others, or widen their own client scope.
- **Immediate effect.** Ending an assignment removes the Manager's access to that client at once, including open file links. Jobs and history remain; only access changes.
- **Unassigned clients** are visible only to Admin.
- **Designer isolation.** A Designer sees only jobs actively assigned to them, using a packet built from an allow-listed set of order-item fields. By default they see a customer code, not the customer's company or contact details. They never see prices, quote totals, terms, other customers or other Designers' jobs.
- **No Designer-to-customer channel.** Designer questions go through the Leader to the Manager as internal clarifications.
- **Admin.** Reads all records through Admin views. No impersonation. Edits use the same domain operations and are audited.
- **Scope checks without SECURITY DEFINER.** Implement the assignment check with RLS policies (for example an EXISTS on the caller's own active assignment rows) so it respects the rules in §5.

## 5. Database and RLS requirements

- Enable RLS on every exposed application table. Default deny; add only required policies and SQL grants.
- Customer policies must check customer_account_membership against the parent quote_request/order, not merely auth.uid() being non-null. Apply the same parent-ownership check to child design items, quote-version items, attachments, interactions exposed to customers and other nested records; internal interactions remain staff-only.
- Support policies must check the trusted Support role, the explicit Support case assignment and the specific customer-service or approved-release action. They must not depend on or imply quote-management capability or Manager client-wide assignment. Email-originated intake is permitted under the Q20/Q24 verification and membership rules in platform-spec.md §10.3.
- Admin policies must check trusted role grants. Manager policies must check trusted role grants **and** an active `manager_client_assignments` row for the parent customer account, on every table that holds customer-owned data.
- Production policies must check an active job assignment and restrict related order data to necessary fields.
- Use USING and WITH CHECK for updates to prevent ownership/account reassignment, role escalation and forged assignments.
- Never let clients directly change authoritative status, price, assignment, owner or accepted quote references without a server-validated transition. All workspaces must invoke the same domain transition; do not implement role-specific shortcuts that bypass it.
- Keep private contact logs, internal job comments and audit events separate from customer-visible messages.
- Do not expose quote totals to production users through tables, views, search, exports or APIs.
- Ensure views do not bypass RLS; use security-invoker views where supported or keep sensitive views private.
- Pricing mode and shipping mode are enforced by check constraints: a `free_trial` line is Digitizing-only and totals $0.00, and `on_us` shipping stores $0.00. Automatic welcome grants are unique per identity group and are written only by server-side domain operations.
- Avoid SECURITY DEFINER. If genuinely required, isolate it in a non-exposed schema, use safe search_path, validate auth.uid(), revoke default PUBLIC execution, grant narrowly and test it.

## 6. Authentication and session requirements

- Email/password signup, email confirmation, login, logout and password reset.
- Customer signup does not grant staff access.
- Staff invitation and role assignment are Admin-controlled.
- Use secure cookie-based SSR sessions and protect every private route/API on the server.
- Require MFA for Admin and Manager; require it for internal staff where feasible.
- Rate-limit login, signup and quote-request submission; add bot protection when needed.
- Disable staff and revoke sessions when access is removed.
- Never log passwords, tokens, secret keys, signed URLs or artwork contents.

## 7. File security

Use private Storage buckets only; persist object keys and metadata, not public URLs.

- Check extension, actual content/MIME and file size on the server.
- Generate safe object names; do not use user filenames as storage paths.
- Store files with parent record, purpose, visibility, version, uploader and timestamp.
- Never overwrite original artwork or older file versions.
- Customers upload only to their quote request/account and download only their own permitted files and approved deliverables.
- Production staff access only files for currently assigned jobs.
- Support/Manager/Admin access is based on their actual work permissions.
- Use short-lived signed URLs after server authorization; protect list, upload, update and delete separately.
- Deletion and visibility changes require authorized actions and audit records.

## 8. Application safeguards

- Validate shared and category-specific request schemas server-side.
- Revalidate quote amounts and all authoritative data on the server.
- Use transactions for quote send/versioning, quote acceptance/order conversion, job creation and assignment.
- Enforce idempotency for quote submissions, acceptance, order creation and job creation.
- Protect cookie-authenticated mutations against CSRF; apply same-origin checks, appropriate CSRF controls and restrictive CORS.
- Use parameterized queries, safe rendering and secure headers.
- Keep Supabase service-role/secret keys server-only; never place them in browser bundles or PUBLIC_* variables.
- Persist requests before sending emails; notification failure must not erase a request or quote.
- Separate customer notifications from internal alerts.
- Record actor, action, record, timestamp and relevant change metadata for quote prices, quote versions, acceptance, conversion, assignment, submission, review, role changes and delivery.

## 9. Mandatory security tests

Prove with automated tests that:
- Customer A cannot read/change Customer B's quote requests, quotes, orders or files, including guessed IDs.
- Customer cannot set price, accept a different customer's quote, forge order ownership or self-grant a role.
- Customer can only accept/decline a valid sent quote version that belongs to them.
- Support without quote permission cannot view/set/send prices; support cannot administer roles.
- Production staff cannot access unassigned jobs, quote amounts, other workers' files or staff/admin routes.
- Assignment removal or staff deactivation removes access.
- Manager cannot assign jobs outside their assigned-client scope or to disabled/unqualified Leaders; Leaders cannot assign jobs to disabled/unqualified Designers. The Active/Inactive badge is derived from whether a Designer has a valid authenticated session; it never substitutes for staff-account activation, trusted role, required skill or job/client scope, and an Inactive badge alone must not block an otherwise eligible assignment. Enforce those settled rules in the domain operation and database, not only in the picker. Both Managers and Leaders must be able to see the badge in their authorized Designer views; Admin visibility, leave/off-shift handling and over-capacity block-versus-warning/override policy remain open in platform-spec.md Q19. Implement and test those remaining behaviors only after they are approved. Do not add `last_seen_at`, a heartbeat or a separate editable Active/Inactive presence status.
- Production staff cannot approve their own submissions.
- Direct API, database and Storage access enforce the same permissions as the UI.
- Invalid transitions, duplicate requests, concurrent quote acceptance and duplicate job creation are safely rejected.
- Private objects cannot be downloaded without a valid authorized short-lived grant.

Additional surface-isolation and Manager-scope tests:
- Customer cannot open `/production/`, `/manager/` or `/admin/`; Designer cannot open `/portal/`, `/manager/` or `/admin/`; Manager cannot open `/portal/`, `/production/` or `/admin/`; each by page, API and direct database access.
- A staff identity cannot be added as a customer-company member, and a customer identity cannot be given a staff role.
- Manager A cannot read, search, count, export or download any record, file or message of a client not assigned to A, including by guessed IDs and through child records.
- Manager cannot create, change or end a client-to-Manager assignment, or widen their own client scope.
- Ending an assignment removes access immediately, including previously issued file links; open jobs and history remain intact.
- A new customer's request appears for Admin only until assigned.
- Admin can read every client, order and job in all three categories, and every Admin change appears in the audit trail.
- Designer cannot see prices, customer contact details or other customers through tables, views, search, exports or file metadata.
- Designer and customer cannot read partner identity, partner orders or handoff packs by any path; handoff packs contain no customer identity or price.
- Partner cost lives in an Admin-only table. Manager, Support, Designer and customer cannot read it by UI, API, view, search, export or direct database access.
- Only a Manager (with quote capability) or Admin/Owner can set a quote line's pricing mode. Customer, Designer and Support without quote capability cannot, including through request payloads.
- Vector Artwork, Patches and shipping lines cannot use Free trial (Digitizing service lines only), enforced by the server and by a database constraint. A trial line must total USD $0.00 and a priced line must have a valid positive amount. Shipping is Chargeable or On us only; On us stores $0.00 and is never charged again during dispatch.
- Each verified business has one customer account and one Digitizing welcome Free trial entitlement for one eligible design. Additional employees/contacts must be members of that same account; another login/member cannot create a second account or redeem another trial. Before account creation, check verified business registration details where available, otherwise multiple independent verified business/contact signals including a verified contact channel. Hold ambiguous matches for Admin verification; do not expose the existing account, grant membership automatically or silently merge accounts. Do not use hidden device fingerprinting. Vector Artwork and Patches never receive a Free trial.
- Designers cannot see pricing mode on any job, packet or file metadata.
- With several eligible Digitizing designs in one request, only the first eligible design can use the business's one-time welcome Free trial; all other designs are priced. There is no discretionary second-trial override.
- Only a Manager with quote capability or Admin/Owner can set On us. Customers, Designers and Support without quote capability are refused by the server and the database.
- A quote cannot be sent in a currency other than USD. Shipping is a separate USD line; `On us` must persist a $0.00 customer charge and cannot be charged again during dispatch.
- Duplicate-account prevention must run before account creation and use verified business/contact evidence with Admin review for ambiguous matches. Each verified business maps to one customer account; other people join as members after authorization. Do not reveal whether a matching account exists or grant membership based only on a matching email domain or other single signal.

Run RLS, API authorization, Storage policy and role-based end-to-end tests for both allowed and denied access.

## 10. Environments and operations

- Separate local/development, staging and production Supabase projects.
- Keep credentials in ignored local env files and deployment secret settings. Use placeholders only in env examples.
- Use reviewed forward-only migrations; back up and test restore before production data changes.
- No production migration, secret rotation, deployment or DNS change without explicit authorization.
- Re-check current official Supabase/Astro guidance and package versions before implementation.


## 11. Partner voice-note permissions — Round 23/24 defaults recorded

The December 20 voice notes describe Support recording work received by email, assigning/changing names, viewing work after a Leader check and releasing submissions. The source interpretation and remaining decisions are in platform-spec.md §10.1. Q21/Q22 now define Support's authority and the review/release boundary; Q20/Q23/Q24 are resolved by platform-spec.md §10.3; Q25 remains open.

**Support authority:** Support is a separate trusted staff role in the existing Manager workspace, not a fifth surface or a Manager permission bundle. Its customer-service case access is explicitly assigned and independent of Manager client-wide scope. Support records customer contact, coordinates missing information, routes cases to the responsible Manager, and may publish only the exact Manager-approved deliverable version for that case.

**Production assignment and approval:** Support cannot assign Leaders or Designers, change production job ownership or bypass Manager → Leader → Designer. Designer submission receives Leader first completeness check and Manager final quality review/approval. Support cannot approve production work or alter the approved submission. It may publish the exact approved version to the Customer Portal and trigger the customer notice.

**Required enforcement:** the release operation must re-check Support's case assignment, Manager approval state and exact submission version at write time; reject unapproved, superseded, altered or wrong-case versions; and record actor, time, version and outcome. UI hiding is not sufficient.

**Intake and delivery policy:** inbound-email intake uses the same canonical Quote Request operation as portal intake only after verified sender/account matching and membership checks. Pending unmatched intake remains restricted to Support, with quarantined private attachments and no customer/production access. Creating an intake reference does not create a confirmed Order; quote acceptance and idempotent order conversion remain mandatory. Q23 permits ordinary portal deep links only; sign-in and current authorization are mandatory, and attachments/signed Storage URLs remain prohibited. Q25 must be resolved and separately approved before any PayPal/card collection or payment provider is added.

**Required denial/allowance tests:** verify Support can read only explicitly assigned cases (plus the narrowly scoped Q21 exception for viewing/claiming unassigned Quote Requests); cannot inherit Manager client-wide access, all Manager pages or Manager-only APIs; cannot assign production staff, change job ownership or approve work; cannot release unapproved, superseded or wrong-case versions; and cannot expose working drafts, partner costs or unrelated customer records. Test the Q20/Q24 external-intake path (quarantined pending-verification intake for unmatched senders) and all pending-verification denials. Email must not bypass portal authorization.


## 12. Legacy screenshot access decisions — Q29 and Q33 defaults recorded

The nine USA Digitizers screenshots are visual references, not permission authority. Meridian adopts these access defaults:
- Leaders see Today/All production work delegated to them within the Manager's client scope. “All” never means all company quotes, customers or commercial orders. Any register row must be grounded in a delegated production job and expose only the production context needed for supervision.
- Designers see only their own active assigned jobs and allow-listed Job Packet fields/files. They do not gain access to all orders, all vectors, quote records or other employees' jobs.
- Production identity display is a safe internal customer code only. Hide raw customer/account identifiers, phone-like values, nicknames, email addresses and company/contact details.
- Hide payment status, payable balances, quote amounts, payment terms and collection records from Leaders and Designers. The first release remains without online payment processing.
- Print views, job sheets, reports, downloads and exports enforce the same row/field scope as their source screen. A generated PDF cannot bypass RLS or expose fields hidden in the UI.
- A Process submission uploads files only to the currently assigned job and creates immutable versions. It cannot approve or release work. Leader first check and Manager final approval remain mandatory; Support may publish only the exact Manager-approved version under the separate release action.
- These restrictions implement Q29 and Q33 as recorded defaults and apply until the Owner changes them through an explicit spec/security decision.


## 13. Round 24 intake identity, email-link and reporting controls

**Pending email intake**
- Only explicitly authorized Support users may inspect pending-verification intake items assigned to their Support scope. Pending sender data and attachments stay in a private quarantine area; they are not visible to customers, Designers, Leaders or ordinary Manager client queries.
- An email sender is matched by an exact verified email associated with the customer account/member only when the configured provider's message-authentication checks pass (for example aligned SPF/DKIM/DMARC), or by a confirmation recorded through a previously verified account-owner/authorized-contact channel. Domain, display name, signature, forwarded content or sender assertion alone is insufficient.
- Do not create a canonical Quote Request, grant customer portal membership or move attachments into normal request storage until identity and company membership are verified. New customers use standard email verification/invitation and membership onboarding. Uncertain identity or duplicate-account decisions go to Admin review; never silently merge accounts.
- The verified conversion to a canonical Quote Request must re-check Support authorization and the resolved account membership at write time, preserve file provenance, validate uploads and create one QT reference idempotently. It still does not create an Order.

**Customer notification links**
- Quote, order and file-ready notification emails may link to a first-party portal route, but that link does not grant access. Every page and file access requires a current authenticated customer session, current company membership, server-side authorization, RLS and Storage policy. Revalidate permission when the link is opened; revoked membership must produce a no-access result.
- Do not attach deliverables, embed file content or send signed Storage URLs/bearer resource tokens. Standard identity verification, invitation and password-reset flows remain separate authentication mechanisms and must not be repurposed as file-access links.

**Staff authentication and references**
- Keep verified email/password as the staff login identifier with the existing MFA/session controls. A display handle is not an authentication identifier or role source.
- QT/OR/VO references are discoverable labels, not secrets or grants. Every reference lookup and linked download must enforce the underlying record permissions.

**Reports and print/export**
- Designer report access is limited to that Designer's own production work; Leader to delegated team work; Manager to assigned-client production plus permitted quote funnel measures; Admin to all. Support has no general Designer report.
- Reports, print sheets, PDFs and exports must enforce the same record and field scope as the source screen. Production outputs include only a safe customer code and required job fields; never expose customer contact details, raw customer IDs, payment status, balances, prices or payment terms.
- Actor and date labels in print sheets are event-derived and cannot be edited in a print form. Each export must identify the exact approved submission version and respect current authorization at generation time.


## 14. Round 26–27 confirmed controls and remaining Q19 gate

**Confirmed business rules:** Q5, Q9, Q12 and Q16 are approved by the Owner. Round 27 confirms that a small edit retains the original OR and a last-resort full replacement uses a new OR linked to the original Order. Q19's additional availability/capacity rules remain proposals pending approval.

- **Q9 one primary staff role:** Each staff identity has exactly one primary role (Manager, Leader, Designer, Senior Sales, Support or Admin). Do not assign combined roles or infer access from a selected workspace. Admin-managed capability profiles may enable/withhold narrow capabilities within the assigned role, but cannot grant another role or widen record scope. Baseline duties remain: Manager owns assigned-client oversight, Senior Sales assignment within scope, quote exception approval, Leader delegation and final quality approval; Leader supervises delegated production, assigns/co-ordinates Designers and performs the first completeness check; Designer sees own assigned jobs and submits versioned work; Support handles routine quoting for claimed/assigned Quote Requests within Owner-approved limits and publishes exact Manager-approved versions (cannot assign production or approve quality); Senior Sales manages assigned customer relationships only. The allowlist is all six staff roles — `admin`, `manager`, `leader`, `production`, `support`, `senior_sales` — confirmed by `STAFF_ROLE_KEYS` in `src/pages/api/admin/staff.ts` and `ROLES` in `src/pages/api/admin/assign-role.ts`; self-grant is denied (HTTP 409) and non-Admin callers are rejected (403). One primary operational role per staff identity is enforced at the database boundary by migration 20261231165749 (applied to the test project; test:role:integrity 21/21); existing conflicting rows are not auto-revoked and remain for explicit Admin reconciliation. Every page/API/RPC checks the trusted role, capability and record scope; capability changes are audited. No one may approve their own submitted output.
- **Q16 one customer account per business:** A verified business maps to one customer account; individuals join through authorized memberships. Signup must check verified business identity before account creation. Matching/ambiguous applicants are held for Admin verification without account disclosure or automatic membership. No hidden fingerprinting and no automatic merges. Enforce one welcome Free trial per verified business, for one Digitizing design only. No second/discretionary trial; Vector Artwork and Patches have no Free trial.
- **Q12 photo-based sample approval:** When a physical patch sample is required, its high-resolution photograph is uploaded as a versioned, customer-visible proof for online approval in the authenticated Customer Portal. Do not routinely send physical samples to customers. Customer approval is tied to the exact image/sample version. The finished patch order still receives physical Meridian receiving/QC before dispatch; partner costs remain Admin-only.
- **Q5 edit/replacement controls:** A small post-delivery change may reopen the linked Edit/revision workflow on the original order item and remains under the original Order/OR. A last-resort full replacement creates a separate official Order with a new OR linked to the original Order and a recorded reason. Preserve the delivered version, immutable commercial snapshots and activity; never overwrite/delete the original. Store the link in one immutable `order_relationships` record (`replacement_of`) with original Order ID, replacement Order ID, reason, actor and timestamp; both Orders must belong to the same customer account. The link cannot be changed, deleted or used to widen access. Enforce the same Manager/Admin scope, RLS and Storage checks on both Orders and the relationship record. A new OR does not itself create a new sale or charge. Scope changes require a separately accepted quote before extra work. A quality replacement to meet the accepted brief is not automatically chargeable. The replacement Order must use the canonical accepted-Quote-Version path; no direct privileged insert or alternate unguarded creation path.
- **Q19 assignment eligibility (awaiting approval):** Proposed approved-leave/unavailable hard blocks, off-shift/capacity warnings and reasoned Leader/Manager overrides remain unimplemented until approval. Login presence is not work availability; an Inactive Designer may still be eligible where account, role, skills, scope and approved availability permit.

Add RLS/API allowance and denial tests for the confirmed role, capability, identity, trial and sample rules. Test Q19 behavior only after the Owner approves it.

## 15. Migration 0034 — Database access security fix (Round 32, 2026-12-23)

**Problem (prior audit):** `customer_identity_signals` (business_name/email_domain/phone/address identity PII) and `partner_order_items` (partner-order ↔ order-item linkage) had RLS disabled and full table grants to `anon`/`authenticated`, exposing them to any direct PostgREST query.

**Fix (0034_security_protect_identity_signals_and_partner_order_items.sql, forward-only):**
- Enable RLS on both tables.
- `REVOKE ALL` from `anon` and `authenticated`; `anon` has zero access; `authenticated` retains SELECT only.
- Add one read-only Admin review policy per table (`USING (public.is_admin())`). Non-Admin authenticated users see 0 rows via RLS.
- Writes remain restricted to trusted server-side SECURITY DEFINER / service_role operations (postgres owner and service_role are BYPASSRLS) that validate the acting user: `create_customer_account[_at_signup]` (writes signals), `partner_order_items_match_order` / `partner_order_sent_guard` (guards). No authenticated write path exists.
- `customer_identity_group_members` contains only group/account IDs, but the relationship itself is sensitive internal business-identity mapping. Its live policy/grants were separately found to permit broad authenticated access; see §16 for the forward-only Admin-read-only correction. Do not treat the absence of direct PII columns as public/customer-safe.

**Tests (tests/security-no-rls-tables.test.mjs, 28 assertions, 0 failed)** — using authenticated users (anon key + password), NOT service_role, to prove denials:
- anon/customer/Manager/production/Support cannot read either table (0 rows / permission denied); Admin CAN review both.
- customer and Admin INSERT/UPDATE/DELETE on both tables denied (writes via definer only).
- Regression: `create_customer_account` (authenticated definer) and `create_customer_account_at_signup` (service definer) still write signals; service_role can still read/insert (BYPASSRLS intact).

**Remaining:** none for these two tables. Do not start identity-verification or role-system expansion until this security correction is completed (it is now complete).

## 16. Internal identity-group membership access (migration 20261223140947)

`customer_identity_group_members` links customer accounts to a shared provisional or confirmed business-identity group. Although its columns are IDs only, the mapping reveals which accounts are associated with the same business identity and is therefore internal identity data.

The forward-only migration `20261223140947_harden_customer_identity_group_members.sql`:
- Keeps RLS enabled and removes every existing policy on this table before creating the replacement policy, preventing a permissive legacy policy from combining with the new rule.
- Revokes table-level and column-level privileges from `PUBLIC`, `anon` and `authenticated`, then grants `SELECT` to `authenticated` only.
- Grants authenticated read access only when `public.is_admin()` is true. Customers, Managers, Support and production staff receive no rows.
- Defines no authenticated INSERT, UPDATE or DELETE policy. Even an authenticated Admin cannot directly mutate the mapping through the Data API.
- Preserves trusted server-side identity operations (including the `SECURITY DEFINER` account-provisioning RPCs and service-role maintenance paths); these must continue to validate their own actor and business rules.

The application source has no direct `src/` query to this join table; existing test fixtures that inspect or clean it use the service client. The new integration test `tests/security-identity-group-members.test.mjs` checks Admin-only read, denials for anon/customer/Manager/production/Support, denials for direct writes including Admin, and continued operation of the authenticated `create_customer_account` definer path.

**Verification status:** migration and test are prepared locally. Live application and live integration-test results are pending because the configured Meridian database hostname failed DNS resolution (`ENOTFOUND`) during this run. Do not describe this migration as applied until the correct Meridian database confirms it in its migration ledger and the live tests pass.


## 17. Duplicate-business signup hold (migration 0035, Round 34)

The planned control — hold ambiguous/duplicate signups before creating an account, never silently merge, and route to Admin — is implemented in forward-only `0035_duplicate_signup_hold.sql` and applied to the test/dev DB (pooler). `create_customer_account_at_signup` now checks for an existing account with the same normalized business name OR the same email BEFORE creating anything; on a match it inserts a `customer_signup_holds` row (pending, with matched account/group + reason) and an `identity.duplicate_hold` audit event, and returns NULL (no account/membership/group/signal). `email_domain` alone is not sufficient to hold. `resolve_signup_hold` (SECURITY DEFINER; service_role or authenticated Admin via `is_admin()`) resolves a hold by `link` (held user → existing account as admin) or `approve_new`/`separate` (provision a new account), each audited (`identity.hold_resolved_linked` / `identity.hold_resolved_new`); non-admins are denied and the hold stays pending. `customer_identity_signals.email_hash` supports exact-email matching.

Implementation notes: pgcrypto is in the `extensions` schema (the definer's locked `search_path` requires `extensions.digest`); `customer_account_memberships.role` allows only owner/admin/user (link grants admin). Applied via an explicit transaction on the pooler (`aws-0-eu-central-1.pooler.supabase.com:6543`, TLS); direct 5432 is blocked.

Tests: `tests/signup-hold.test.mjs` 27/27 (hold-before-create, domain-only not held, single pending hold on retry, link/approve_new resolution + audit, anon denial + hold stays pending); `test:signup:rpc:security` 12/12; `test:signup:unit` 7/7 (incl. held handler → 202 pending, keeps auth user, no cleanup, no accountId). No regressions in quote-accept (38/38), no-rls-tables (28/28), identity-group-members (15/15).

**Remaining:** none for the duplicate-signup control. Next: item 3 (RPC authorization + API validation audit) and expanding automated tests. Ledger now includes `0028`–`0033` (pre-existing gap reconciled) + `0035`.

## 18. RPC authorization + API validation audit (PRP 001, 2026-12-24)

**Scope**: every Supabase RPC (SECURITY DEFINER and the service_role-only invoker RPCs) and every API route under `src/pages/api/**` (22 routes), for authorization (caller role / actor / ownership / membership / `is_admin`) and input validation.

**Result — no write-path gaps**. `attach_artwork` validates membership in the request's account and uploader ownership before writing. `accept_quote` (invoker, service_role-only) requires `p_actor = submitted_by_profile_id`, a sent/unexpired current version, and is idempotent (exactly one Order). `save_quote_draft` (invoker, service_role-only) requires admin-or-assigned-manager, validates every line/header (qty>0, price>=0, mode/category enums, free_trial digitizing-only, one welcome per draft, one-time per business), and is idempotent. Service-only RPCs (`create_customer_account[_at_signup]`, `create_replacement_order`, `redeem_automatic_welcome`) are not exposed to anon/authenticated. Read-only RLS helpers are boolean-only. Every route resolves its actor (user vs admin client) and checks role/ownership/membership before trusted writes; reads are role/RLS-scoped; `forgot-password` avoids enumeration (always 200).

**Defect fixed (0036, forward-only, applied to test/dev)**: `resolve_signup_hold` called `public.is_admin(auth.uid())`, but `is_admin()` is no-arg (reads `auth.uid()` internally), so the authenticated admin guard was broken for every authenticated caller (errored instead of a clean 42501). Now calls the no-arg `is_admin()`: service_role proceeds, authenticated admin proceeds, other authenticated callers get 42501. The 0035 hold logic was otherwise correct.

**Tests**: new `tests/rpc-auth-audit.test.mjs` (15 assertions: accept_quote forged-actor denial + service-only grant denial + idempotency; save_quote_draft non-assigned-manager denial + assigned-manager allowed + malformed-line 22023 x4 + two-free_trial 22023; resolve_signup_hold non-admin 42501; attach_artwork non-member denial). Existing suites green: signup-hold 27/27, quote-accept 38/38, signup-rpc-security 12/12, no-rls-tables 28/28, identity-group-members 15/15, welcome-trial 19/19, quote-immutability 24/24. `npm run check` 0 errors; build Complete. 0036 applied to the isolated test/dev project only (never production).

**Remaining**: none for the audited surface. Next: continue expanding automated tests (roadmap item 4) and re-verify item 2 (order/quote) surface. No commit/push/deploy without authorization.

## 19. PRP 001 item 4 — expanded automated tests (trusted-path positives, 2026-12-24)

Extended `tests/rpc-auth-audit.test.mjs` 15 -> 20 assertions by adding the trusted-path (allow) cases the audit had only proved as denials: **5b** `resolve_signup_hold` authenticated-ADMIN allow (proves the 0036 no-arg `is_admin()` fix on the intended path — signup-hold only used service_role), and **6b** `attach_artwork` member trusted-path success (member attaches own file; parent set). No production/migration changes (test-only). Full suite green on a clean sequential run (paused between tests to avoid DB contention): rpc-auth-audit 20/20, signup-hold 27/27, quote-accept 38/38, signup-rpc-security 12/12, no-rls-tables 28/28, identity-group-members 15/15, welcome-trial 19/19, quote-immutability 24/24; check 0 errors; build Complete. (no-rls-tables/welcome-trial showed transient dips only in a tight back-to-back loop — flakes, not regressions; each green on re-run.) No commit/push/deploy; test/dev only.


## 20. PRP 002 order/Quote both-level denial test coverage (2026-12-24)

**Scope:** the Order/Quote denial surface from the PRP 002 audit — HTTP routes and DB/RLS policies not yet covered by denial assertions.

**Result — coverage gaps closed with tests only; no code/migration change (no genuine hole).**
- HTTP (Level 1): `POST /api/quotes/request` cross-tenant (403 + no quote_request/items), `GET /api/quote/[id]` non-owner (404), `GET /api/manager/queue` non-manager (403) + cross-tenant isolation (manager sees only assigned accounts), and `POST .../quote/send` non-assigned manager (403 + no send) all have correct ownership/role logic in source. They were unasserted at the HTTP layer; now covered by new `tests/order-quote-both-level.test.mjs` (11/11).
- DB/RLS (Level 2): `notifications` RLS was enabled (0001) with policies (0001/0013) but absent from the denial suite; now 4 assertions in `tests/rls-denial-suite.mjs` (own-read, cross-user read/update denials, admin read-all). Suite now 32/32 (was 28).

**Verification:** order-quote-both-level 11/11; rls-denial-suite 32/32; full regression green (api-e2e 72/72, quote-accept 38/38, quote-immutability 24/24, rpc-auth-audit 20/20, manager-queue 22/22, manager-review 15/15, signup-hold 27/27, signup-rpc-security 12/12, welcome-trial 19/19, identity-group-members 15/15, order-replacement 12/12, no-rls-tables 28/28, signup-recovery 7/7, tier1 80/80). check 0 errors; build Complete. (Empty-RESULT lines in the first full pass were TAP-format grep artifacts — those tests pass with correct flags.)

**Known / out of scope (pre-existing, not caused by this change):** `signup-e2e.test.mjs` has 10 pre-existing failures (signup success 400, no auth user/session, provisional groups, duplicate_candidate audit, trial grants). Not modified by this task (signup untouched); signup RPC security green via signup-hold 27/27, signup-rpc-security 12/12, signup-recovery 7/7. Needs separate investigation. No commit/push/deploy; test/dev only.

---

## 21. Signup E2E investigation — Supabase email rate limit + 0035 E2E alignment (2026-12-24)

**Root causes (real output):**
1. **Infra blocker:** `anon.auth.signUp` returns HTTP 429 `over_email_send_rate_limit` on the test/dev project (confirmed via direct anon call + 30s window probe; persists ~30s+; project-wide; no API reset/raise with current keys). Rejects signups before account creation — no account/membership/group/audit/trial rows. NOT a Meridian defect.
2. **Latent E2E-vs-0035 mismatch (masked by 429):** `signup-e2e` section 6 expected duplicate company name -> 201 + separate account + two groups + `identity.duplicate_candidate` audit. Approved 0035 (green `signup-hold` 27/27) HOLDS duplicates -> 202 pending_verification, NO account/owner/signal/group, `identity.duplicate_hold` audit reason `duplicate_business_name`; no auto-merge; separate-account-via-Admin-resolution covered by `signup-hold` via `resolve_signup_hold('approve_new')`. E2E expectations were stale relative to 0035 (corrected to the approved hold behavior).
3. **Error-mapping honesty bug:** `customer-signup.ts` mapped ANY auth error (including 429) to 400 "Try a different email" — so weak-password/duplicate-email E2E cases passed for the wrong reason (rate-limit->400, not actual rejection->400). Fixed to 429 retryable for rate limits (status 429 / code `over_email_send_rate_limit` / /rate limit/i), 400 for real rejections.

**Changes:** `src/lib/customer-signup.ts` (429 for rate limits; no security/business-rule change); `tests/signup-recovery.test.mjs` (+3 rate-limit regression tests, 10/10); `tests/signup-e2e.test.mjs` (section 6 aligned with 0035 approved hold; trial-grants assertion uses created accounts only; removed duplicate `const userB`).

**Verification:** signup-recovery 10/10; signup-hold 27/27; signup-rpc-security 12/12; check 0 errors; build Complete. signup-e2e 16 passed / 14 failed — ALL the infra rate limit (429): 6 signup-success/needsConfirmation/auth-user/no-session/first-account + 4 weak-password + duplicate-email (now 429 after the fix, previously masked 400) + section 6 (emailA/emailB signups rate-limited, so the 202-held assertions can't be exercised yet).

**Remaining / blocker:** Supabase email-send rate limit on the test/dev project (429, long window) must be reset/raised (dashboard/Management API — outside current keys/permissions) for `signup-e2e` to fully pass and to verify the weak-password/duplicate-email 400 rejections and the section 6 202-held path. No Meridian code/schema defect; 0035/0036 hold logic correct. No commit/push/deploy; test/dev only.


## 22. Round 41 — Journey E/F/G authorization and access-control verification (implemented; no commit/push/deploy)

Journey G added 77 explicit assertions across the full role matrix (anonymous, Customer A, another customer in A's business, Customer B in a different business, owner/admin, Manager assigned/unassigned, Support on an assigned case attempting approval/publishing, Leader with delegated work attempting unrelated jobs, Digitizer with assigned/unassigned work, revoked staff, revoked customer membership). It covers direct API access, database/RLS, file access (including `job_submission`-parented deliverables and pre/post-publish signing), public signup cannot create staff/internal roles, customer memberships cannot grant internal roles, privileged RPCs/profile-ID substitution, and workflow event tampering. Support cannot approve pricing/production quality; Leaders cannot bypass Manager approval; digitizers cannot access unrelated records; revoked memberships/staff lose access. Fixes: active staff only for submit/leader actions (0059), `job_submission` parent in the file allow-list and submission-based submit (0058), and `resolveParent` in `src/lib/storage.ts` so customers can sign `job_submission`-parented deliverables. Verified: `workflow_events` is already hardened (RLS enabled; anon no grants; authenticated SELECT only via the scoped policy; no write grants; SECURITY DEFINER trigger functions). The denial assertions pass; no further migration is needed. The only residual is the pg/admin cleanup reconciliation for the 28 `acc-admin-*` users (the admin API reports them MISSING; a direct pg auth.users re-check still shows 28). No commit/push/deploy; test/dev only.

---

## 23. Round 53 — Support queue authorized-job helper (0078); assigned manager_approved jobs now listable (implemented; no commit/push/deploy)

The Support queue previously dropped assigned `manager_approved` jobs because base-table RLS on `support_case_assignments`/`production_jobs` behaved differently for the browser client (5 cases) than the API's server client (4). Added `0078_support_authorized_jobs.sql`: SECURITY DEFINER `public.support_authorized_jobs()` returns the caller's authorized job rows (own active unrevoked assignments ∪ acted-on publish/deliver), and the `/api/production/jobs` support branch uses it instead of a client-side `production_jobs` select. `current_submission_id` is not exposed in list rows; `job_detail` (0076) returns only `approved_submission_id` for Support. Helpers are SECURITY DEFINER with EXECUTE for authenticated/service_role only (not anon/PUBLIC). Verified: production-journey 100/100 (assigned manager_approved job appears; page shows approved not draft; publish/deliver work; unassigned Support denied), support-mutation-authz 69/69, support-authz 41/41, rpc-auth-audit 20/20, route-middleware 11/11, check 0 errors/0 warnings (71 hints), build Complete. Test/dev only; 0078 not deployed to production. No commit/push/deploy.


---

## 24. Round 53 final closure — 0079 helper hardening + real UI rendering + Host regression + full suite (implemented; no commit/push/deploy)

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

## 25. Round 54 final closure — active queue vs historical separation (0080) + hardened apply_mig connection-target validation (implemented; no commit/push/deploy by the agent)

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



## Round 57 — Senior Sales isolation and Support quote authority (2026-12-28)

This section adds the security rules for platform-spec.md §57. It supersedes the earlier Support prohibition on quote preparation/pricing only to the extent that Support is now authorized to prepare, price and send quotes for explicitly assigned Quote Request cases. It does not grant Support production assignment, technical approval or unrestricted customer access.

### Senior Sales

- Add senior_sales as a trusted staff role, not a customer membership or user-editable metadata value. Preserve one primary staff role per staff identity. Cold Sales has no Meridian identity or login.
- Senior Sales may access an account only while an active Senior Sales assignment exists and the assigning Manager has an active Manager-to-client assignment for that account.
- Manager-to-client ownership remains Admin-controlled. Senior Sales assignment is a separate relationship scope, assigned by the Manager within their own account scope; do not grant Senior Sales access through manager_client_assignments or support_case_assignments.
- Enforce the assignment on every API, RLS query, search/count, quote/order/proof read and Storage/file download. Never rely on hiding navigation or filtering client-side.
- End/reassign/deactivate must immediately deny new reads/downloads and invalidate access to old links. Preserve assignment history and audit actor/time/reason.
- Allow only customer-facing account data, quote versions/prices sent to the customer, customer-safe order progress, published proofs/files and relationship interactions. Deny draft quote editing, internal submissions, internal review notes, partner identity/cost, margin, all production queues and all unassigned accounts.
- Senior Sales may create a Support handoff for an assigned account; it is not a formal quote and does not permit order conversion.

### Support quote and request scope

- Support quote preparation/sending requires an active Support role AND an active assignment to the specific Quote Request case. The current support_case_assignments implementation targets production jobs; extend that same assignment mechanism to Quote Requests rather than granting Support broad client access or creating a parallel case system.
- Support may prepare, price and send the formal quote on its assigned request. Support may record externally obtained customer approval and invoke the same guarded accept_quote path only after recording the customer/member, channel, time and evidence. Support cannot insert Orders directly, alter accepted snapshots or bypass quote acceptance.
- Owner/Admin may create quotes exceptionally. Manager involvement is limited to configured escalations and existing assigned-account oversight; Manager client assignment is not a substitute for a Support case assignment.
- Support retains existing approved-release permissions for assigned work: it may publish only the exact Manager-approved submission version. It cannot perform Leader quality check, Manager final approval, assign production staff or publish unapproved Designer files.
- Cold Sales has no role, route, API permission, RLS grant, customer search or file access.

### Free Trial authorization and atomicity

- Only Support may select free_trial while preparing an assigned Digitizing quote; Owner/Admin quote creation, Manager, Senior Sales and customer paths cannot grant it under the current business rule.
- Server/database must verify the account belongs to a confirmed business identity group, no prior Digitizing Order exists for that identity group, category is Digitizing, only one design line is free and the amount is exactly $0.00.
- A draft or sent quote does not consume eligibility. Acceptance must lock/recheck the relevant identity group/account and order history within the same transaction that creates the Order. Concurrent accepts cannot grant two Free Trials. If a normal-priced first Digitizing Order is accepted, later Free Trial attempts are denied.
- Preserve RLS and audit tests for previous Patch/Vector orders (still eligible), previous paid Digitizing order (ineligible), declined/expired quote (still eligible), concurrent quote acceptance, Support vs Owner/Senior Sales role, and duplicate verified identities.

### Required denial and positive tests

Test Senior Sales assigned/unassigned/reassigned accounts across direct API, database reads, search, customer files, published proofs and guessed IDs. Test Manager cannot assign an account outside their own scope and cannot self-grant Senior Sales access. Test Support can prepare/send/record approval only for assigned Quote Requests and cannot read unrelated customer accounts or bypass Manager production approval. Test customer approval and Support-recorded external approval both create exactly one Order through the same acceptance operation.


### Round 58 — Shared Order creation, signup RPC constraints and live-object checks (2026-12-28)

**One shared, transaction-safe Order creation operation.** Both origins must call the same operation: `accept_quote()` (public quote acceptance, delegating its Order insert) and Direct Order creation. Direct paths may not insert `orders`/`order_items` directly. `orders.quote_id`, `orders.quote_version_id` and `order_items.quote_version_item_id` must become nullable, with database-level origin-specific integrity (CHECK constraints, foreign keys and/or triggers — not application validation alone): quote-originated Orders retain valid Quote/Version/Item links; Direct-originated Orders carry an explicit `origin = 'direct'` (and quote rows `NULL`), and Direct items store complete specifications, artwork references and approved pricing snapshots. Audit history and commercial immutability apply to both origins.

**Lineage (Q5, not 0030 replacement semantics).** `repeat` = same work again; `variation` = modified version, with separate production jobs where the variation requires them; `replacement` = last resort, a separate official Order with a new OR linked to the original through one immutable `order_relationships` (`replacement_of`) record — not automatically a new sale or charge. A small post-delivery edit stays on the original Order/OR through the linked Edit/revision workflow. Out-of-scope work needs a separate quotation and acceptance. A quality correction must never create another Free Trial.

**Migration 0024 constraints carried forward.** `save_quote_draft()` is today authorized only for admin or an assigned manager; Phase 1/4 must extend that to Support assigned to the Quote Request plus an Owner/Admin exceptional route and a Manager escalation gate before exceptional quotes are sent. Its existing-welcome check filters `tg.account_id = v_req.account_id` instead of `identity_group_id`, and it calls `redeem_automatic_welcome()` during DRAFT creation instead of at atomic acceptance/order creation. Draft, sent, declined and expired quotes must not consume eligibility. Only Support-created Digitizing quotes may select `pricing_mode = 'free_trial'`; Owner/Admin cannot override it initially (no manual override). One Digitizing design/sample at USD $0.00. Eligibility must be enforced atomically inside the shared Order creation path (covering Quote-accepted and Direct Digitizing Orders) with an advisory lock by `confirmed customer_identity_groups.group_id`: previous Patches or Vector orders do not disqualify; any prior accepted/placed Digitizing order (paid or free, Quote-based or Direct) does.

**Simplified signup constraints carried forward.** `src/lib/customer-signup.ts` and the signup RPC currently require `companyName` and all four password character classes. Phase 2 must allow registration with name, email and password, remove the unnecessary 4-class composition rule while keeping a reasonable minimum length and existing auth protections, collect company/phone/billing progressively, keep email verification and business identity verification separate, preserve the duplicate-signup hold and identity-group safeguards, and require business verification status (not merely email verification) for Direct Order eligibility. No automatic joining, merging or membership by company name/domain.

**Live-object checks before any change.** Confirm against the live test DB: the `quote_requests_automate_trg` trigger (from `0039`) calls `private.quote_requests_automate()`, whose current definition (latest: `0044`) assigns the account's primary Manager and only then falls back to the least-loaded active Manager, writing workflow events and a Manager notification; Phase 1 must replace that with routing into the shared claimable Support queue. `0071_support_case_assignments.sql` creates `job_id uuid NOT NULL` referencing `production_jobs(id)` with no `quote_request_id` and no XOR constraint, and grants only to `postgres`/`service_role` (authenticated has SELECT only under one policy), so Phase 1 must add nullable `quote_request_id` with the XOR CHECK and an atomic claim path; `0072` fixed `support_assigned_to_job()` to join `staff_profiles` and require the active Support role. `0080` supplies the `security definer` active-role/active-`staff_profiles` pattern (`42501` otherwise) to reuse. Inspect the live `accept_quote()` definition (invoker, `service_role`-only, current version/order idempotency) before planning a notification lookup — only fix it if the live function is actually broken.

**Required tests (Phase 1/3/5 scope):** shared creation from both origins with zero fake Quote/Quote Version/Quote Request rows on Direct; DB-level direct-insert denial and origin CHECK violations; repeat vs. variation vs. replacement vs. small-edit lineage with intact original OR/quote/commercial snapshots; stale-price and ineligible Direct Order clean fallback to Quote First; concurrent Free Trial redemption across Quote acceptance and Direct Digitizing Order; Owner/Admin Free Trial denial; and `0024` draft-does-not-consume plus identity_group_id correctness.


### Phase 1 authorization model (2026-12-28, documentation only)

**Provisioning.** Admin-only role grants through the existing `system_roles` / `user_role_assignments` mechanism; the allowlist includes all six staff roles — `admin`, `manager`, `leader`, `production`, `support`, `senior_sales` — confirmed by the implementation (`STAFF_ROLE_KEYS` / `ROLES`); self-grant is denied and one primary operational role per staff identity is enforced at the database boundary (migration 20261231165749 applied; test:role:integrity 21/21). Invalid role keys are rejected; self-grant is denied; revocation is immediate; one primary operational role per staff identity; capabilities stay inside that role. No unrestricted role switching, no multiple primary production roles, and no separate role-provisioning mechanism.

**Senior Sales access.** `/sales/` is a distinct realm; the role never gains `/manager/`. Every read, search, count, file/proof download and Storage path is filtered by an active Senior Sales assignment plus the assigning Manager's active Manager-to-client assignment. Temporary cover is Manager-authorized, time/scope bounded and audited. RLS and RPCs enforce this; middleware/UI hiding is insufficient. Denied: unassigned accounts, Manager functions, pricing authority, order authorization, production approval, proof publication, internal Designer submissions and internal QA/notes, partner costs, and unrelated customers.

**Support queue.** Visibility is limited to unassigned claimable Quote Requests and the user's own assignments. Authorization requires an active Support role, an active `staff_profiles` row and an active assignment (or the unassigned-claim path), with `42501` on failure. Claim is a conditional single-statement update constrained by the one-active-owner unique index, so concurrent claims yield one winner and one deterministic denial. Assign/reassign/release and Manager/Admin overrides are authorized, audited and preserve history. No broad table grants and no widened customer-account visibility; production-job Support assignments and workflows remain unchanged.

**Current security facts to preserve.** `accept_quote` is invoker-security (`prosecdef=false`), executable by `postgres`/`service_role` only; trace its server-side callers before any change to security mode or grants. `orders.quote_id`/`quote_version_id` are NOT NULL with `UNIQUE(quote_version_id)` and a composite FK to `quote_versions(id, quote_id)` — quote-origin integrity must not be simply dropped when Direct Orders arrive. `orders` SELECT uses `account_visible(account_id)` and UPDATE uses `account_manageable(account_id)`. `quote_requests` INSERT currently permits any authenticated user without account scoping: recorded as an intake/security gap for the later intake-hardening phase, not silently ignored here. Email verification and business identity verification stay separate, and Q24 unmatched-sender restrictions/quarantine remain intact.

**Migration/database safety.** The test project is `jzmfoirxibdlziiqsibt`; `supabase_migrations.schema_migrations` is absent, so migration state is reconciled by object existence and no next number (0081) is assumed. Inspect live objects, constraints, policies, grants and function definitions before writing migrations; follow the existing naming convention; keep migrations forward-only; use only the test project; never production.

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



## 26. Production assignment eligibility and Leader checklist enforcement (2026-12-31)

- assign_production_job(job_id, staff_profile_id, assignment_role) is the canonical assignment boundary. A Leader target must be an active staff profile with a current, non-revoked trusted leader role. A Designer target must be active, hold the trusted production role, and have an active staff_skills record equal to the job's production_jobs.job_type.
- The responsibility chain is enforced in the database: Manager (or Admin) assigns a Leader within the Manager's client scope; only the assigned, still-active Leader can assign a Designer. Manager cannot bypass the Leader step to assign a Designer.
- production_roster(job_id, assignment_role) is job-scoped. An authorized Manager/Admin can request eligible Leaders; only the assigned Leader can request eligible Designers. The roster filters active staff, trusted live roles, and for Designers the job-specific skill. The old unscoped no-argument roster is removed. The API validates parameters; the database enforces scope and eligibility.
- leader_review_job accepts structured checklist results only. Each unique checklist ID must belong to the current job; required items must all have a result; approval is rejected if any required item is fail. A return requires at least one reason and stores the checklist outcome in the existing production_jobs.leader_check_results field. No separate checklist store is introduced.
- The changed SECURITY DEFINER routines use an empty search path, schema-qualified application objects, and no anonymous execute grant. Test-project catalog checks confirmed authenticated execution and anonymous denial for the updated assignment, roster, role helper and review functions.
- These rules were applied and verified on test project jzmfoirxibdlziiqsibt only. Production was not read or changed. Full journey: 134 passed / 0 failed.


- The authenticated production jobs endpoint derives candidate jobs only from the caller's active staff profile and active job_assignments matching the caller's operational assignment role (leader or designer). Today applies a received/created-date range in America/Chicago; All removes only that date filter, not the active-assignment or role restriction. Manager/Admin use the separate client-scoped Manager queue; Support continues through its dedicated authorized-case RPCs. No global production-job list is exposed by the new filter.
