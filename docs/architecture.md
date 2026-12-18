# Meridian Stitchworks — Application Architecture

**Status:** Planning baseline  
**Scope:** Extend the established Meridian Stitchworks application into one integrated customer, operations and production platform.  
**Authority:** This document supersedes the older PRD statements that exclude a customer-authenticated portal. Public website and SEO requirements remain in force.

## 1. Core decisions

- Keep the existing Astro 5 + Node standalone application, React 19 and Tailwind design system.
- Add the CRM inside this application. Do not create a separate frontend, backend or database per workspace.
- Use one Supabase project for PostgreSQL, Auth and private file Storage.
- Keep public marketing pages prerendered where practical. Render authenticated workspaces and private data per request. Confirm the supported Astro 5 hybrid/server configuration before changing the current build mode.
- Use shared business services and domain records behind four workspaces: Customer, Admin, Manager and Production.
- Keep the existing public website working; no unrelated redesign or refactor.

## 2. Workspaces and routes

| Workspace | Route area | Main responsibility |
|---|---|---|
| Public website | Existing routes | Marketing, services, pricing, portfolio and public quote entry |
| Customer | /portal/ | Own account, orders, quotes, messages, proofs and deliverables |
| Admin | /admin/ | Staff, roles, configuration, oversight and reports |
| Manager | /manager/ | Customer requests, quotes, order operations, job planning, assignments and review |
| Production | /production/ | Assigned jobs, instructions, work files, progress and submissions |

Auth routes: /auth/signup/, /auth/login/, /auth/callback/, /auth/forgot-password/ and /auth/reset-password/.

All application routes must be excluded from the public sitemap and use noindex. Protect them on the server; hiding links is not access control.

Production should have dedicated views for digitizing, vector artwork and patch production. These views share a production shell and job engine. Skills are capabilities attached to staff, not separate databases or necessarily separate system roles.

## 3. Application layers

| Layer | Responsibility |
|---|---|
| Astro routes/layouts | Public pages, server-rendered private pages and request boundaries |
| React components | Interactive dashboards, tables, forms, job boards and upload interfaces |
| Server actions/API | Authentication-aware commands, validation and authorization |
| Domain services | Orders, quotes, production jobs, assignments, files and notifications |
| Supabase | Identity, PostgreSQL, Row Level Security and private Storage |

UI components must not implement authoritative business rules. A browser may display an estimate, but the server validates and stores the official quote. A user ID, account ID, price, role, assignment or status supplied by the browser is never trusted without server-side verification.

## 4. Existing code integration

| Existing code | Direction |
|---|---|
| BaseLayout, Header, Footer, MobileNav | Preserve for the public website |
| QuoteForm.astro | Reuse service fields and presentation; connect submission to persistent order/quote services |
| src/pages/api/quote.ts | Replace temporary/email-only intake with authenticated, validated and persistent processing; retain public lead capture only if explicitly required |
| src/meridian-2/utils/pricing.ts | Preserve calculations; establish one shared server-validated pricing/quote path |
| EstimatorAndOrderSection.tsx | Reuse estimator UI; submit through the same backend as the quote form |
| Existing service/catalogue data | Reuse as the source for service options; do not duplicate catalogues in dashboard components |

Before changing files, inspect their current contents and preserve all unrelated working-tree changes. Existing quote routes and estimator flows must not remain as competing submission systems.

## 5. Core data model

Use UUID primary keys, foreign keys, timestamps and database constraints. Use migrations as the only repeatable schema history. Final names and columns are to be confirmed against the real workflows during Phase 0.

| Entity | Purpose and key relationship |
|---|---|
| profiles | One profile per Auth user |
| roles / user_role_assignments | Trusted system roles; one user may hold more than one authorized role |
| customer_accounts | A customer business/company |
| customer_account_memberships | Links users to customer accounts and their account-level permissions |
| staff_profiles / staff_skills | Employee record and skills such as digitizing, vector art and patch production |
| orders | One customer project/request; belongs to a customer account |
| order_items | One or more requested services/specifications per order |
| quotes / quote_items | Versioned commercial offer and its line items, linked to an order |
| production_jobs | Internal tasks created from order items; one item may require multiple jobs |
| job_assignments | Assignment history; records who assigned/reassigned a job and to whom |
| job_dependencies | Optional job sequencing, e.g. vector cleanup before patch production |
| stored_files | Private Storage object metadata, purpose, owner, parent record and version |
| order_messages | Customer-visible communication |
| job_comments | Internal production discussion |
| activity_events | Append-only business events and audit timeline |
| notifications | In-app notification state and recipient |

Relationship rules:
- One customer account has many members and orders.
- One order has many order items and quote versions.
- One order item can produce multiple production jobs.
- A production job can have multiple historical assignments; MVP should have one active accountable assignee unless a real workflow requires a team assignment.
- Jobs may depend on other jobs. Block downstream work until required dependencies are approved.
- Files belong to an order or job and have immutable versions. Never overwrite the only copy of source artwork or a previous submission.
- Customer account membership is distinct from system role assignment.

Do not create separate order tables for digitizing, vector art and patches. Use a controlled service type plus validated service-specific specifications. Preserve existing Printing & Apparel quote entry as a service option only to the extent the real operational workflow is supported; do not silently promise unsupported production routing.

## 6. Source-of-truth workflow

**Order:** A customer project/request and its customer-visible lifecycle.  
**Quote:** A versioned commercial offer attached to an order.  
**Production job:** An internal unit of work created from an order item.  
**Assignment:** The current and historical ownership of a production job.

Recommended independent state machines:

- Order: submitted → under_review → awaiting_customer_approval → confirmed → in_production → quality_check → ready_for_delivery → completed. Allow documented on_hold and cancelled transitions.
- Quote: draft → sent → accepted / declined / expired / superseded. A sent version is immutable; changes create a new version.
- Production job: queued → assigned → in_progress → submitted_for_review → approved. Allow revision_requested, blocked and cancelled.

A customer quote acceptance does not itself duplicate the order or create jobs twice. It confirms the existing order. The Manager starts production by creating jobs from accepted order items. That command must be transactional and idempotent.

Customer-visible order status is derived from the order and its jobs; it is not copied into every job. Internal job states and comments must not leak into customer views.

## 7. Key integration flows

1. Website CTA carries the selected service into signup/login and preserves it through authentication.
2. Customer submits an order and source artwork. The server creates the order, items, files and activity event in one controlled flow.
3. Manager reviews the request and creates/sends a quote version.
4. Customer accepts or declines the exact quote version.
5. Manager confirms and plans production; jobs are created from order items with dependencies.
6. Manager assigns each job to a qualified staff member.
7. Employee updates only assigned jobs and uploads versioned work.
8. Manager reviews, requests revisions or approves the job.
9. Approved final deliverables become visible to the customer.
10. Notifications and activity events follow the committed database change.

## 8. Delivery boundaries

- MVP does not require online payment processing.
- Quotes and commercial amounts are visible to the customer and authorized office staff only; production staff do not need quote values.
- No separate database or duplicated customer/order records for each workspace.
- No production job can be created from an unaccepted quote unless an authorized, audited exception is explicitly designed.
- No public file URLs for customer artwork, work-in-progress or deliverables.

## 9. Reference documentation

- Security and access rules: [security.md](security.md)
- Ordered implementation and acceptance gates: [implementation-plan.md](implementation-plan.md)
- Existing project guidance: [../AGENTS.md](../AGENTS.md)
- Existing public-site specification: [../prd.md](../prd.md)

Supabase implementation references (re-check current docs and package changelogs before coding):
- Astro SSR/Auth: https://supabase.com/docs/guides/auth/quickstarts/astrojs
- Password and email confirmation: https://supabase.com/docs/guides/auth/passwords
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage access control: https://supabase.com/docs/guides/storage/security/access-control
- Custom claims/RBAC: https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac
