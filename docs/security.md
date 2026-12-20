# Meridian Stitchworks — Security and Access Rules

**Status:** Mandatory implementation requirements. Security and access rules are not overridden by broad feature wording.
**Goal:** Protect customer information, commercial quotes, production work and private artwork across every workspace. UI hiding is never security.
**Read with:** [platform-spec.md](platform-spec.md) §4–§5 for product roles and Manager client scope. This document is authoritative for enforcement; broader feature wording never weakens these controls.

## 1. System roles and capabilities

| Role | Scope |
|---|---|
| Customer | Own company account, submitted quote requests, received quotes, accepted orders, customer messages and approved deliverables |
| Support / Quote Staff | Assigned quote requests, customer contact log, clarification, manual quote drafting and sending when granted quote permissions |
| Manager | Operational requests, quotes, orders, job planning and Leader assignments **for clients Admin has assigned to them only** |
| Leader | Supervision of delegated jobs; Designer assignment/coordination from the shared work-available pool under the Manager’s client scope |
| Designer | Individually assigned jobs, required specifications/files, own submissions and revisions; the production role represented by the screenshot’s **Designer** label |
| Admin | Staff, role grants, client-to-Manager assignments, system configuration, business-wide oversight (all clients, orders and jobs in all categories) and audit |

Digitizing, vector_art and patch_prep are staff skills/capabilities, not separate databases. Patch manufacturing is outsourced, so there is no in-house patch production role. Support/quote preparation is a permission capability that can be granted to approved support or manager accounts. Customer-company membership roles do not grant internal system privileges.

Every account has an immutable `identity_kind` of `customer` or `staff`. Customer and staff realms never overlap: a staff login cannot be a customer-company member, and a customer login can never reach `/production/`, `/manager/` or `/admin/`.

No public signup can choose an internal role. Public signup creates only a customer identity and customer-account membership through a controlled flow. Staff accounts and internal role grants are Admin-provisioned. Never trust user-editable metadata for roles.

## 2. Main data boundaries

| Information | Customer | Support | Manager | Production | Admin/Owner |
|---|---|---|---|---|---|
| Own customer account | Own only | Assigned clients only | Assigned clients only | No general access | All |
| Quote request details/files | Own only | Assigned/authorized | Assigned clients only | Only job-required subset after conversion | All |
| Call logs and internal notes | No | Assigned clients only | Assigned clients only | No | Yes |
| Draft/sent quote amounts | Own sent quotes only | Authorized quote work, assigned clients only | Assigned clients only, with quote capability | No | Yes |
| Confirmed orders | Own only | Assigned clients only | Assigned clients only | Only necessary assigned-job context | All |
| Job assignments | No internal details | Limited as granted | Assigned clients' jobs | Own active assignments | All |
| Working files | No | As needed, assigned clients only | Assigned clients only | Assigned jobs only | Yes |
| Approved customer deliverables | Own only | Assigned clients only | Assigned clients only | No general customer access | Yes |
| Manufacturing partner identity, partner orders, handoff packs | Progress only ("partner-manufactured"); never partner name | No | Assigned clients only | Never | Yes |
| Partner cost (PKR) | Never | Never | Never | Never | Admin/Owner only |
| Pricing mode (Priced / Free trial) | Own sent quotes only | Authorized quote work, assigned clients only | Assigned clients only, with quote capability; can set | Never | Yes |
| Shipping quote line (USD / On us) | Own sent quotes only | Authorized quote work, assigned clients only | Assigned clients only; an authorized Manager can set | Never | Yes |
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
- Support can view only requests they are assigned or explicitly permitted to manage. They can record contact interactions and prepare/send quotes only with the quote-management capability.
- Support cannot grant system roles, alter security settings or override Admin controls.
- Manager can manage operational requests/orders, confirm accepted quotes, create and plan jobs, assign jobs to Leaders, and retain operational review/approval, **only for customer accounts with an active Admin-made assignment to that Manager**. A Leader may assign/coordinate a qualified Designer from the shared list of Designers available for work, only within the job/client scope delegated by the Manager; no Admin-mapped Leader-specific roster is required (platform-spec.md M6).
- Leaders can view job details delegated by the Manager for supervision and Designer coordination; they cannot widen the Manager’s client scope or view other Managers’ clients. Designers can view/update only their active assigned jobs and required fields/files. Neither may see quoted amounts, other customers’ records or unrelated employees’ jobs.
- Designers cannot self-assign. Only the Manager assigns a job to a Leader; the Leader assigns/coordinates its Designer. No submitter can approve their own final submission.
- Admin-only operations must be protected server-side and by database policy.
- Only a Manager with quote capability or Admin/Owner can set a quote line's pricing mode (Priced or Free trial) or the shipping mode (chargeable or On us). Customers, Designers and Support without quote capability are refused by the server and the database, including through request payloads. Each change creates a new quote version.

### 4.1 Surface isolation and Manager client scoping

- **Realm separation.** Customer, Production, Manager and Admin are separate realms. Each route group requires the matching role and `identity_kind`, checked on the server for pages, APIs and file access. Cross-realm requests are denied, not redirected into data.
- **Manager scope.** A Manager may access a customer account's records only while an active `manager_client_assignments` row links them to it. The check applies to the request and to every child record (items, quote versions, orders, jobs, files, messages, interactions, notes). Search, counts, exports, notifications and signed file links obey the same scope.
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
- Support policies must check the quote-management capability and assigned/authorized request scope.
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
- The automatic welcome trial can be redeemed only once per verified canonical business identity, even if another account is created. Duplicate candidates are evaluated using transparent business/contact signals and Admin review; do not use hidden device fingerprinting or reject a legitimate separate business on a single shared field. An authorized Manager/Admin discretionary free-trial grant remains possible after a prior trial, but must include a reason and an audit event. Server and database rules must distinguish the automatic welcome entitlement from an explicitly authorized discretionary grant.
- Designers cannot see pricing mode on any job, packet or file metadata.
- With several eligible Digitizing designs in one request, only the first receives the automatic welcome trial; the others are priced unless a discretionary grant is recorded with a reason and audit event.
- Only a Manager with quote capability or Admin/Owner can set On us. Customers, Designers and Support without quote capability are refused by the server and the database.
- A quote cannot be sent in a currency other than USD. Shipping is a separate USD line; `On us` must persist a $0.00 customer charge and cannot be charged again during dispatch.
- Duplicate-account detection must use disclosed business/contact identity signals and Admin-reviewed identity grouping; it must not rely on hidden fingerprinting or a single shared contact field.

Run RLS, API authorization, Storage policy and role-based end-to-end tests for both allowed and denied access.

## 10. Environments and operations

- Separate local/development, staging and production Supabase projects.
- Keep credentials in ignored local env files and deployment secret settings. Use placeholders only in env examples.
- Use reviewed forward-only migrations; back up and test restore before production data changes.
- No production migration, secret rotation, deployment or DNS change without explicit authorization.
- Re-check current official Supabase/Astro guidance and package versions before implementation.
