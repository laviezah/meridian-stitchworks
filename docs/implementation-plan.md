# Meridian Stitchworks — Implementation Plan

**Objective:** Deliver the CRM inside the existing Meridian application, fully connected to a persistent database with tested role and file security.

**Working rule:** Implement one end-to-end vertical slice at a time. Do not build disconnected mock dashboards or replace the public website.

## Phase 0 — Baseline and scope lock

- Re-inspect current branch, working tree, package scripts, Astro render mode, routes, quote form, homepage estimator and deployment configuration.
- Preserve existing uncommitted user changes. Do not reset, stash, overwrite or reformat unrelated files.
- Reconcile the older PRD non-goal that excludes an authenticated portal; this plan and architecture are the new approved scope.
- Confirm Supabase project/environment availability and who controls production credentials. Do not create or change a production project without approval.
- Confirm service types, customer-company membership model, quote-required workflow and internal staff capabilities.

**Exit gate:** A reviewed file/component map, scope decisions and no unresolved blocker to the schema.

## Phase 1 — Shared foundation, database and authentication

- Integrate Supabase into the existing Astro Node application using the current Astro SSR/cookie-session guidance.
- Preserve public-page prerendering/SEO while protecting private routes with request-time server rendering.
- Add pinned, compatible packages only after checking current docs and the existing lockfile.
- Establish local and staging environments, environment-variable validation and migrations.
- Create profiles, trusted role assignments, customer accounts/memberships, staff profiles and staff skills.
- Implement signup, email confirmation, login, logout, password reset and auth callback.
- Add server-side route guards, authorization helpers and the first RLS policies.
- Bootstrap the first Admin securely through a controlled trusted operation; never through public signup or a user-editable profile field.

**Exit gate:** Auth flows work; roles cannot be self-assigned; RLS tests prove cross-account isolation; public website and build remain intact.

## Phase 2 — Customer portal and persistent order intake

- Add the customer workspace and profile/company setup.
- Connect existing website CTAs and service selection to signup/login while preserving the selected service.
- Consolidate QuoteForm and homepage estimator submission into one server-side order-intake flow.
- Persist orders, order items, service specifications, uploaded source files and activity events.
- Add customer order list/details and customer-visible statuses.
- Store all artwork in private Storage with tested ownership policies.

**Exit gate:** A real customer can register, verify email, submit each supported service request, upload artwork and see the same persisted request after signing out/in. Public quote entry does not create a competing in-memory-only record.

## Phase 3 — Manager operations and quotations

- Add manager dashboard, customer/order queues and order review.
- Create, edit, version and send quotes; sent quote versions become immutable.
- Let customers view, accept or decline the specific quote version.
- On acceptance, confirm the existing order; do not create a duplicate order.
- Record pricing and approval in the database with an activity event and notification.
- Keep authoritative totals server-validated; browser estimates are informational only.

**Exit gate:** Quote request → manager quote → customer acceptance → confirmed order works end-to-end with authorization, history and idempotency.

## Phase 4 — Production job engine and assignments

- Create production jobs from confirmed order items.
- Support multiple jobs per order item and job dependencies where the workflow requires them.
- Add job types, priority, due dates, instructions and required input/output files.
- Add staff skill matching and manager assignment/reassignment.
- Preserve assignment history and enforce one active accountable assignee per job for MVP unless validated requirements justify team assignment.
- Add manager production board, workload and overdue views.

**Exit gate:** Manager can split one confirmed multi-service order into jobs, assign qualified staff and see dependency/progress state without duplicate jobs or lost history.

## Phase 5 — Specialist production workspaces

- Build the shared production shell and role-specific digitizing, vector-art and patch views.
- Display only assigned jobs, required customer specifications, instructions and permitted files.
- Implement accept/start/block/submit actions with server-enforced transitions.
- Upload versioned working files, proofs and completion submissions.
- Allow revision requests to return to the responsible employee with clear instructions.

**Exit gate:** Each specialist can complete only authorized work and submit versioned deliverables; other jobs and quote amounts remain inaccessible.

## Phase 6 — Quality control and customer delivery

- Add manager review/approval and revision cycles.
- Prevent employees from approving their own submissions.
- Publish only manager-approved proofs/final files to the customer.
- Update customer-visible order progress from committed order/job state.
- Add customer order messages and separate internal job comments.
- Add email and in-app notifications for material customer and staff events.

**Exit gate:** Production submission → manager review → revision or approval → customer delivery works with correct file visibility and audit history.

## Phase 7 — Admin workspace and operational controls

- Complete Admin dashboard, staff invitations/deactivation, role assignment and skill management.
- Add controlled business configuration, service options and pricing-rule management where approved.
- Add business-wide order/production visibility and reports.
- Add account/session revocation and audit review.
- Ensure Admin-only actions are server- and database-enforced.

**Exit gate:** Admin can manage the platform without granting Admin capability to Managers or production staff.

## Phase 8 — Full security, integration and release verification

- Run all existing public-site checks and preserve SEO, canonical routes and responsive behaviour.
- Run database migration checks, RLS tests, API authorization tests and Storage access tests.
- Run end-to-end tests across all roles, including denial/IDOR cases.
- Verify duplicate submissions, concurrent quote acceptance, job assignment races, file-version integrity and notification failures.
- Verify environment separation, backups, restore procedure, logs and secret handling.
- Review dependency advisories and current Supabase/Astro guidance.
- Produce a factual completion report listing verified outcomes and remaining blockers.

**Exit gate:** The end-to-end acceptance path below passes in staging. Production deployment and production migrations require separate explicit approval.

## End-to-end acceptance path

1. Customer signs up, confirms email and creates a customer account.
2. Customer submits a digitizing, vector or patch request with artwork.
3. Manager reviews it and sends a quote.
4. Customer accepts the exact quote version.
5. Manager creates multiple production jobs and assigns them to qualified staff.
6. Each employee sees only assigned jobs, completes work and uploads files.
7. Manager reviews the submissions and requests a revision or approves them.
8. Customer sees approved progress and securely downloads the final deliverable.
9. Admin can see the complete business history and manage staff access.
10. Automated tests prove that each role is denied access to records and files outside its permissions.

## Implementation-agent rules

- Read these docs and the existing AGENTS.md before coding.
- Inspect before editing; preserve all unrelated working-tree changes.
- Do not build mock persistence, localStorage-based CRM records or frontend-only authorization.
- Do not create duplicate order/quote/job engines or separate databases per role.
- Keep migrations forward-only, reviewed and covered by database tests.
- Keep business rules on the server/database; validate all input at trust boundaries.
- Use current official docs for the installed Astro/Supabase versions before changing auth, SSR, RLS or Storage code.
- Run relevant tests at each phase and the full required verification at the end.
- Do not claim completion if any acceptance gate or security test is unverified.
- Do not deploy, change DNS, rotate production credentials or run production migrations without explicit authorization.
