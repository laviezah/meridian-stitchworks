# Meridian Stitchworks — Documentation Index

Start with the platform spec, then read the supporting docs for the area you are building.

| Doc | What it answers |
|-----|-----------------|
| [platform-spec.md](platform-spec.md) | What the platform does for each surface (Customer, Digitizer, Manager, Admin), who can see what, requirements with acceptance criteria, open questions |
| [architecture.md](architecture.md) | Technical architecture, quote-to-order business workflow, category forms, data model, status ownership |
| [production-workflow.md](production-workflow.md) | How Digitizers (Digitizing, Vector Artwork, Patches) work, review, revise, and how to keep them efficient |
| [security.md](security.md) | Roles, data boundaries, Manager client scoping, RLS, file security, mandatory tests |
| [implementation-plan.md](implementation-plan.md) | Phases, exit gates, acceptance path |
| [ways-of-work/](ways-of-work/plan/meridian-29-page-platform/) | Public website (29-page) epic, PRDs and plan |

## The four surfaces at a glance

| Surface | Route | Sees |
|---------|-------|------|
| Customer (Users) | `/portal/` | Own company only |
| Digitizer (production staff) | `/production/` | Own assigned jobs only; no prices; customer code by default |
| Manager | `/manager/` | Only clients Admin has assigned to them |
| Admin | `/admin/` | Everything, including all Digitizing, Vector and Patch work |

## Precedence

If two docs disagree, platform-spec.md §4–§5 (surface isolation and Manager scoping) wins over broader wording in architecture.md or security.md.
