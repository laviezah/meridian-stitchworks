# Meridian Stitchworks — Documentation Index

This documentation describes **one integrated application**: the public B2B website plus authenticated Customer, Manager, Admin/Owner and Production workspaces. Manager, Leader and Designer are distinct roles; the production hierarchy adds no separate workspace. The active documents below form one specification set; they do not define separate applications or competing data stores. The nine legacy USA Digitizers screenshots supplied in `web.zip` are interpreted in [platform-spec.md §12](platform-spec.md); they are workflow references, not authority to copy branding, sample data or legacy permissions.

## Start here

| Document | Authority |
|---|---|
| [platform-spec.md](platform-spec.md) | **Product and business authority:** user journeys, surfaces, business rules, accepted decisions, requirements and acceptance criteria. |
| [architecture.md](architecture.md) | **Technical authority:** canonical data model, source of truth, domain operations, transactions, statuses and application integration. |
| [security.md](security.md) | **Security authority:** identity realms, permission boundaries, Manager client scoping, delegated Leader/Designer job scope, RLS, Storage and denial tests. |
| [notifications.md](notifications.md) | **Notification authority:** customer milestones, staff/admin recipients, channels, reminders, privacy and delivery reliability. |
| [production-workflow.md](production-workflow.md) | **Production-process authority:** Designer assignments in the **For Digitizer’s/Vector Team** section, Leader coordination, job packets, skills, submissions, revisions, proof preparation and the outsourced patch handoff boundary. |
| [implementation-plan.md](implementation-plan.md) | **Delivery authority:** implementation sequence, exit gates, end-to-end checks and release controls. |
| [activity-log.md](activity-log.md) | **Operational record:** what was done and verified each round, current gaps, and next steps. Update it every round. |
| [../prd.md](../prd.md) | **Public website and acquisition authority:** marketing pages, content, SEO, navigation, accessibility and lead-entry points. Authenticated workflow details defer to the platform spec. |

## Roles and workspaces

| Workspace | Route | Scope |
|---|---|---|
| Customer | `/portal/` | The user's own customer company and permitted customer-facing records. |
| Production — Designer | `/production/` | In **For Digitizer’s/Vector Team**, the Designer performs only jobs assigned to them; no prices, customer contact details or partner data. |
| Production — Leader | `/production/` | Supervises jobs delegated by the Manager, sees Today/All views only within that scope, and assigns/coordinates a Designer per the shared-pool rule in platform-spec.md M6. |
| Support | `/manager/` | Separate least-privilege role; works assigned customer-service cases and publishes exact Manager-approved deliverable versions. Cannot price quotes, assign production staff or approve work. |
| Manager | `/manager/` | Only customer accounts assigned by Admin; manages orders/workload, sets/sends quotes and assigns jobs to Leaders; retains final quality approval. |
| Admin / Owner | `/admin/` | All business records, staff and settings; Admin-only partner costs and client assignment control. |

**Role distinction:** The Manager owns assigned-client order/workload operations, creates jobs, assigns them to Leaders, and retains final quality approval. A Leader supervises delegated production, performs the first completeness check, and assigns/coordinates the named Designer. Support is a separate limited staff role in the same Manager workspace; it works assigned customer-service cases and publishes only Manager-approved deliverables after approval. Preserve screenshot labels: individual assignee **Designer**, separate field/filter **Leader**, and section heading **For Digitizer’s/Vector Team**. Designer and Digitizer refer to the same production function/person, not separate roles. Production skills are `digitizing`, `vector_art` and `patch_prep`; patch manufacturing is outsourced, with no in-house Patch Production role or partner login in the first release.

## One source of truth

- One Supabase PostgreSQL database per environment is authoritative for business records.
- One shared, versioned service/form contract defines category fields and options; frontend and server validation use it.
- One domain operation owns each business write; every workspace calls the same operation.
- Quotes, accepted orders, jobs, files, statuses, assignments, activity and notification delivery each have one canonical record/source as defined in [architecture.md](architecture.md).
- Dashboards, counters, badges and customer progress are derived views, not editable duplicate state.
- Immutable quote/order snapshots preserve history and point to the exact source version; they are not independently editable copies.
- [service-catalog.md](../service-catalog.md) is an **unapproved historical business reference**, not the runtime form schema, price authority, turnaround promise or service-capability approval.

## Precedence and conflict handling

Authority is specific to the subject; no document overrides all the others:

1. **Business behavior and settled decisions:** `platform-spec.md`.
2. **Data ownership, canonical records, domain operations and technical design:** `architecture.md`.
3. **Permissions, identity separation and enforcement:** `security.md` (mandatory even when a feature description is broader).
4. **Notification recipients, customer milestones and delivery timing:** `notifications.md`.
5. **Production task execution:** `production-workflow.md`.
6. **Build order and release gates:** `implementation-plan.md`.
7. **Public-page content and SEO:** root `prd.md`, subject to the business-truth rules in `AGENTS.md`.

A lower-level plan, old issue, sample, service-catalog entry or user-interface label cannot create a second business rule. If an unresolved decision is found, record it in the platform spec's open-questions section and keep the implementation blocked only where the decision is genuinely required.

## Historical planning documents

The original `docs/ways-of-work/plan/meridian-29-page-platform/` feature plans describe an earlier static, simulated quote-form concept. They are retained for history and any still-useful public content ideas only. They are **superseded for quoting, customer identity, data persistence, roles, pricing, turnaround, order creation and fulfilment** by the current documents indexed above. Do not implement their simulated reference numbers, fourth quote category, fixed prices or guaranteed turnaround statements.

## Usability standard

Every workspace must be simple for people who are not comfortable with complex software: plain words, readable text, large touch targets, short guided forms, one obvious next action, clear status text, preserved entered data, and no reliance on hover or colour alone. Apply the accessibility and acceptance requirements in [architecture.md](architecture.md) and [implementation-plan.md](implementation-plan.md) to every role—not only customers.
