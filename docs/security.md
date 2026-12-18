# Meridian Stitchworks — Security and Access Rules

**Status:** Mandatory implementation requirements  
**Goal:** Enforce least privilege across the browser, server, database and file storage. A hidden button or frontend route guard is never sufficient security.

## 1. Roles and capabilities

| System role | Allowed scope |
|---|---|
| Customer | Own customer account, orders, quote versions, customer-visible messages and approved deliverables |
| Manager | Operational customer/order/quote access, production planning, assignments and quality review |
| Production staff | Assigned jobs, required specifications, permitted work files and own submissions |
| Admin | Platform administration, staff/role management and full business oversight |

Production skills are separate from roles: digitizing, vector_art, patch_production and any later approved skill. A production employee may have multiple skills. Account membership roles (owner/admin/member) apply inside a customer company and do not grant system administration.

No public signup can choose Admin, Manager or Production roles. Customer signup always creates a customer identity. Staff accounts are created/invited by an authorized Admin.

## 2. Enforcement model

Every protected operation must pass all relevant layers:

1. **Authentication:** server verifies the Supabase Auth identity from the request's cookie session.
2. **Application authorization:** server checks the user's current system role, account membership, job assignment and requested action.
3. **Database authorization:** PostgreSQL RLS restricts rows even if a query is made outside the intended UI.
4. **Storage authorization:** private Storage policies restrict upload, listing, download and deletion independently.

Use the current Astro-compatible Supabase SSR pattern with cookie-based sessions and PKCE. Verify identity with the current recommended verified-claims or user lookup method (e.g. getClaims/getUser). Never trust getSession's embedded user object as proof of identity in server authorization.

Use trusted server-managed role data or trusted app_metadata claims. Never authorize using user-editable user_metadata. Role changes must take effect safely: refresh/revoke affected sessions or perform authoritative server/database checks for sensitive actions.

## 3. Required access boundaries

| Data/action | Customer | Manager | Production | Admin |
|---|---|---|---|---|
| Own account and orders | Own only | All operational accounts | No general access | All |
| Quote amounts and quote actions | Own quotes | Create/manage | No access | All |
| Production jobs | Customer-safe progress only | All operational jobs | Assigned jobs only | All |
| Internal instructions/comments | No | Yes | Assigned job only | Yes |
| Customer source artwork | Own project files | Operational access | Only files needed for assigned job | Yes |
| Working files | No, unless approved for customer | Yes | Assigned job only | Yes |
| Final deliverables | Own approved files | Yes | No general customer access | Yes |
| Staff accounts and permissions | No | No | No | Yes |
| System configuration | No | No | No | Yes |

Managers may assign jobs only to active staff whose recorded skills match the job type. Production staff cannot assign, reassign, approve their own final work or access other employees' jobs unless explicitly authorized.

## 4. Database and RLS requirements

- Enable RLS on every exposed application table. Default to deny; grant only required SQL privileges and policies.
- Customer policies must verify membership in the order's customer account, not merely that a user is authenticated.
- Production policies must verify an active assignment to the specific job. Access to related order data must be limited to the fields/files necessary to perform that job.
- Manager/Admin policies must use trusted roles and narrowly scoped operations.
- Use both USING and WITH CHECK for updates so users cannot move records to another account, change ownership, self-assign roles or forge an assignment.
- Derive customer user IDs, account ownership, staff IDs and actor IDs from the verified server identity, never from trusted-looking request fields.
- Separate internal and customer-visible messages/events. Do not expose internal notes through customer queries.
- Keep commercial pricing/quotes out of production access. Use restricted views or server endpoints if a screen needs a subset of data. Verify views are security-invoker where supported, or otherwise prevent them bypassing RLS.
- Avoid SECURITY DEFINER functions. If one is demonstrably necessary, isolate it in a non-exposed schema, set a safe search_path, validate auth.uid() inside it, revoke default PUBLIC execution, grant only required callers and test it specifically.

## 5. Authentication and session requirements

- Email/password signup, email confirmation, sign-in, sign-out, password reset and callback handling.
- Secure cookie-based SSR sessions; production cookies must be Secure, HttpOnly where appropriate and SameSite configured for the flow.
- Protect every private page and server action on the server. Unauthenticated requests redirect to login; authenticated users without permission receive a safe 403/redirect.
- Admin and Manager accounts must use MFA before production access is enabled. Require MFA for all internal staff where feasible.
- Rate-limit authentication and public submission endpoints. Configure CAPTCHA/bot protection if abuse is observed or provider settings require it.
- Do not log passwords, tokens, secrets, signed URLs or sensitive artwork contents.
- Disable/deactivate accounts and revoke their sessions when staff access is removed.

## 6. File security

Use private Supabase Storage only. Store object keys and metadata in stored_files; do not store public URLs.

- Validate size, extension and actual MIME/content; never trust the browser-provided filename or MIME type.
- Use generated object names, safe account/order/job paths and immutable versioned uploads.
- Enforce upload and download policies on storage.objects and the associated file metadata.
- Issue short-lived signed URLs only after a server-side authorization check.
- Customer can download only their own approved final deliverables and permitted proofs.
- Production staff can access only source/working files for currently assigned jobs.
- Manager/Admin can access files required for their work.
- Prevent overwrite/delete of original artwork and prior versions. Deletion must be privileged and audited.
- Define upload limits and allowed formats from actual service requirements; do not silently inherit the old email-attachment implementation as the permanent storage design.

## 7. Server and application safeguards

- Validate all input at server boundaries with shared schemas; validate service-specific order specifications.
- Enforce state transitions in domain services/database operations, not in UI code.
- Use database transactions for quote acceptance, order confirmation, job creation and assignment changes.
- Use idempotency protection for order submissions and production-job creation.
- Protect cookie-authenticated state-changing requests against CSRF; use same-origin checks and appropriate CSRF protections.
- Use restrictive CORS, secure headers, safe output rendering and parameterized database operations.
- Keep secrets server-only. Never expose service_role/secret keys or privileged credentials in browser bundles, PUBLIC_* variables, source control or logs.
- Separate customer-visible notifications from internal notifications.
- Record important changes in append-only activity/audit events: role changes, quote issue/acceptance, status transitions, assignments, file submissions, reviews and delivery.
- Return safe errors to users; retain useful redacted server-side diagnostics.

## 8. Required security verification

Do not declare security complete until automated tests prove:

- Customer A cannot read, update, list or download Customer B's records/files, including by guessing UUIDs.
- Customer members can access only their own account records and only permitted actions.
- A customer cannot set their own role, account membership, quote acceptance, order status or staff assignment.
- Production staff cannot access unassigned jobs, quote amounts, other workers' files or internal admin routes.
- Removing an assignment or disabling a user removes access.
- Manager cannot create assignments for inactive or unqualified staff.
- Manager/Admin access is denied when their role is missing or revoked.
- Direct API/REST/Storage access enforces the same boundaries as the UI.
- Invalid transitions, duplicate submissions and duplicate job creation are rejected safely.
- Private files cannot be downloaded without an authorized short-lived grant.

Run database RLS tests, API authorization tests, storage policy tests and browser end-to-end tests. Include both allowed and denied cases.

## 9. Operations

- Use separate development/staging and production Supabase projects.
- Keep credentials in local ignored env files and deployment secret settings; provide only placeholder names in env examples.
- Use reviewed, forward-only migrations. Back up and verify restore procedures before production data changes.
- Do not run production migrations, change production secrets, deploy or modify DNS without explicit authorization.
- Re-check current Supabase docs and package changelogs before implementation because SSR and auth packages evolve.
