# Implementation Plan: Meridian Stitchworks 29-Page Architecture & Quoting Engine

> **HISTORICAL / SUPERSEDED — NOT AN ACTIVE IMPLEMENTATION SPECIFICATION.** Retained for the original public-site and content planning context only. The current integrated platform replaces earlier descriptions of a simulated/static quote form, a fourth Printing & Apparel category, fixed pricing, guaranteed turnaround, non-persistent submissions, and missing authenticated workspaces. Do not implement business or workflow requirements from this document. Follow `docs/README.md` for document authority; use `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/notifications.md`, `docs/production-workflow.md` and `docs/implementation-plan.md` for current requirements.


## Overview
Expand the Meridian Stitchworks Astro 5 + TailwindCSS website from 22 routes into a complete, canonical 29-page production platform. This includes inverting quotation and terms URLs, constructing 7 missing supporting and hub pages, upgrading the quote form to a 3-tab specialized B2B engine, and infusing American craft heritage badges while maintaining strict compliance with hybrid fulfillment transparency.

---

## Linked Specification
- **Epic PRD**: [docs/ways-of-work/plan/meridian-29-page-platform/epic.md](epic.md)
- **Base Specification**: `ORIGINAL_REQUEST.md`
- **Brand & Fulfillment Policy**: `AGENTS.md`

---

## Requirements Summary

### Functional Requirements
- **FR-1**: Implement canonical `/get-a-quote/` and redirect `/quote` -> `/get-a-quote`.
- **FR-2**: Implement canonical `/terms-and-conditions/` and redirect `/terms` -> `/terms-and-conditions`.
- **FR-3**: Build 7 missing pages:
  1. `/how-it-works/`
  2. `/portfolio/`
  3. `/pricing/`
  4. `/resources/`
  5. `/resources/embroidery-digitizing/`
  6. `/resources/custom-patches/`
  7. `/resources/apparel-decoration/`
- **FR-4**: Overhaul `QuoteForm.astro` into 3 tab-selectable workflows:
  - Tab 1: Embroidery Digitizing (Technique, placement, fabric, DST/PES/EXP/EMB format, turnaround)
  - Tab 2: Custom Patches (Patch type, border, backing, quantity tiers)
  - Tab 3: Printing & Apparel (Decoration method, blanks, locations, quantity)
- **FR-5**: Filterable portfolio gallery with 12 real-craft case cards across 5 categories.
- **FR-6**: Transparent pricing tables for flat-rate digitizing, patch tiers, and vector artwork.
- **FR-7**: Map all 30 planned articles from `src/lib/articles-data.json` into resource hubs.
- **FR-8**: Update navigation links across `Header.astro`, `Footer.astro`, `MobileNav.astro`, and CTA buttons in `Hero.astro` and `ServiceLayout.astro`.

### Non-Functional Requirements
- **Performance**: Mobile Lighthouse ≥ 90, zero CLS, preconnected Google Fonts.
- **SEO Standards**: 100% unique title/meta descriptions, 1 H1 per page, Open Graph metadata, canonical links, and Schema.org JSON-LD structured data (`Organization`, `WebSite`, `BreadcrumbList`, `Service`, `FAQPage`).
- **Code Standards**: Strict TypeScript typing (`src/lib/types.ts`), zero errors on `npm run check` and `npm run build`.

### Acceptance Criteria
- [ ] `npm run check` runs with 0 errors and 0 warnings.
- [ ] `npm run build` generates 29 static HTML pages + 2 redirects in `dist/`.
- [ ] `node scripts/verify-dist.mjs` and `node scripts/verify-seo.mjs` validate all 29 routes without errors.
- [ ] Quoting form switches dynamically between Digitizing, Patches, and Apparel Decoration with full field validation and interactive feedback.
- [ ] All header, footer, and in-page CTA links point to canonical `/get-a-quote/` and `/terms-and-conditions/`.

---

## Technical Approach

### Architecture
- **Framework**: Astro 5 (Static Site Generation / SSG).
- **Styling**: TailwindCSS 3.4 with custom Meridian color tokens (`charcoal-950/900`, `ivory-50/100`, `gold-400/500`, `meridian-slate`).
- **Data Architecture**: Centralized typed registries in `src/lib/site-data.ts` and `src/lib/articles-data.json`, consumed by page components and layouts.
- **Layout Architecture**:
  - `BaseLayout.astro`: Shell for global SEO, schema, navigation, skip-to-content, and footer.
  - `ServiceLayout.astro`: Dedicated 2-column layout for commercial digitizing and patch pages with trust badges, sticky quick-quote sidebar, and tech specs.
  - Standard container layout for informational, portfolio, pricing, and resource pages.

### Technology Stack
- **Engine**: Node.js v20+, Astro v5.4.2
- **Compiler / Typechecker**: TypeScript v5.7.3 (`astro check`)
- **CSS**: TailwindCSS v3.4.17 (`@astrojs/tailwind`)
- **Sitemap Generator**: `@astrojs/sitemap` v3.2.1

### Key Design Decisions
1. **Redirect Inversion in `astro.config.mjs`**:
   - Invert existing redirect config:
     ```javascript
     redirects: {
       '/quote': '/get-a-quote',
       '/terms': '/terms-and-conditions',
     }
     ```
   - Invert sitemap filter to include `/get-a-quote` and `/terms-and-conditions`, while filtering out `/quote` and `/terms`.
2. **Client-Side Tabbed Quoting Engine**:
   - Keep `QuoteForm.astro` purely client-side accessible (vanilla JS or lightweight Alpine/custom element) without heavy frontend framework runtimes.
   - Support URL query param pre-selection (e.g. `?service=custom-patches` or `?service=embroidery-digitizing`).
   - Mock interactive submission state with realistic reference ID and turnaround expectations.
3. **Data Source Consolidation**:
   - Synchronize `src/lib/site-data.ts` with all 29 pages, portfolio items, and pricing tiers currently drafted in `scripts/update-site-data.js`.
   - Leverage `src/lib/articles-data.json` directly for the 3 resource cluster hubs.

---

## Implementation Phases

### Phase 1: URL Structure, Redirects & Global Navigation Alignment
**Goal**: Establish canonical URL routing and update global navigation across all components.

**Tasks**:
- [ ] Invert redirects and sitemap filter in `astro.config.mjs`.
- [ ] Move/create `src/pages/get-a-quote.astro` (replacing `quote.astro`).
- [ ] Move/create `src/pages/terms-and-conditions.astro` (replacing `terms.astro`).
- [ ] Update `src/components/Header.astro` with links to How It Works, Portfolio, Pricing, Resources, and CTA `/get-a-quote/`.
- [ ] Update `src/components/Footer.astro` with full 29-page directory structure, `/get-a-quote/`, and `/terms-and-conditions/`.
- [ ] Update `src/components/MobileNav.astro` with complete menu links and updated CTAs.
- [ ] Update internal links across `src/components/Hero.astro`, `src/layouts/ServiceLayout.astro`, and existing 17 commercial pages.

**Deliverables**: Clean routing architecture with zero broken links or legacy redirects.  
**Estimated Effort**: 0.5 day

---

### Phase 2: Quotation Engine Overhaul (`QuoteForm.astro`)
**Goal**: Build a 3-tab B2B quotation experience matching `ORIGINAL_REQUEST.md` Item 3.

**Tasks**:
- [ ] Design tab switching UI with accessible ARIA tab patterns in `src/components/QuoteForm.astro`.
- [ ] Implement Workflow 1 (Embroidery Digitizing): technique options, placement, fabric, machine formats (DST, PES, EXP, EMB), and turnaround.
- [ ] Implement Workflow 2 (Custom Patches): patch style, border style, backing options, and volume quantity tiers.
- [ ] Implement Workflow 3 (Printing & Apparel): decoration method, blank sourcing, print locations, and volume tiers.
- [ ] Add unified drag-and-drop artwork file upload area with file name and size preview.
- [ ] Implement client-side validation for required fields, work email format, and phone number.
- [ ] Add interactive submission success screen with generated reference number and follow-up timeline.
- [ ] Verify tab preselection via query parameter (`?tab=digitizing`, `?tab=patches`, `?tab=apparel`).

**Deliverables**: Fully responsive, high-converting B2B quoting engine on `/get-a-quote/`.  
**Estimated Effort**: 1 day

---

### Phase 3: Core Supporting Pages Construction
**Goal**: Implement the 3 primary decision-making pages (`/how-it-works/`, `/portfolio/`, `/pricing/`).

**Tasks**:
- [ ] Create `src/pages/how-it-works.astro`:
  - 4-stage B2B production workflow (Intake → Machine Simulation & Proofing → Production/Sample Run → Global Delivery).
  - Machine calibration specifications (Tajima, Barudan, Brother, Melco) and stitch tolerance guidelines.
  - Clear Pakistan–US hybrid fulfillment disclosure in accordance with AGENTS.md.
- [ ] Create `src/pages/portfolio.astro`:
  - Category filter buttons (All, Digitizing, Patches, Chenille, PVC, Vector Art).
  - 12 case study cards with real-spec details (stitch count, dimensions, machines, turnaround).
  - Modal or expanded detail view for artwork comparison (original art vs digitized stitch-out).
- [ ] Create `src/pages/pricing.astro`:
  - Digitizing flat-rate pricing tiers (Left Chest/Hat: $15, Medium: $25, Jacket Back: $45-$65).
  - Custom patch volume discount matrices (50, 100, 250, 500, 1000+ units).
  - Vector art redrawing tiers ($15-$30).
  - Wholesale B2B commercial account terms.

**Deliverables**: 3 completed, SEO-optimized supporting pages with valid schemas and responsive design.  
**Estimated Effort**: 1 day

---

### Phase 4: Resource Hub Architecture
**Goal**: Implement the 4 educational resource pages indexing 30 technical articles.

**Tasks**:
- [ ] Create `src/pages/resources/index.astro`:
  - Main resource hub overview with search/filter bar and category summary cards.
  - Featured guide highlights and links to child hubs.
- [ ] Create `src/pages/resources/embroidery-digitizing.astro`:
  - Dedicated hub page mapping 16 digitizing articles from `src/lib/articles-data.json`.
  - Filterable by difficulty (Beginner, Intermediate, Advanced) or topic.
- [ ] Create `src/pages/resources/custom-patches.astro`:
  - Dedicated hub page mapping 10 custom patch manufacturing articles.
- [ ] Create `src/pages/resources/apparel-decoration.astro`:
  - Dedicated hub page mapping 4 apparel decoration and screen printing articles.
- [ ] Implement `Breadcrumbs.astro` and `BreadcrumbList` schema across all 4 resource pages.

**Deliverables**: 4 comprehensive resource directory pages indexing all 30 planned articles.  
**Estimated Effort**: 1 day

---

### Phase 5: Brand Ethos, Quality Assurance & Build Verification
**Goal**: Integrate American craft heritage ethos, execute comprehensive audits, and verify zero errors.

**Tasks**:
- [ ] Add American industrial craft & heritage badges to headers, hero sections, and service layouts ("American Heritage & Industrial Craft Standards", "Built for American Workwear, Pride & Industry").
- [ ] Update `src/lib/site-data.ts` to include metadata, canonical URLs, and schemas for all 29 pages.
- [ ] Run `npm run check` (`astro check`) and fix any TypeScript or template syntax errors.
- [ ] Run `npm run build` and inspect `dist/` to verify 29 HTML documents + 2 redirect files.
- [ ] Run `npm run test:seo` and `node scripts/verify-seo.mjs` to ensure 100% SEO compliance.
- [ ] Test mobile responsiveness, interactive quoting tabs, and form submission flows.

**Deliverables**: Zero-defect production build ready for deployment.  
**Estimated Effort**: 0.5 day

---

## Dependencies & Risks

### Dependencies
- Node.js 20+ runtime environment.
- Astro 5.4.2 and TailwindCSS 3.4 build tooling.
- Static data availability in `src/lib/articles-data.json` and `scripts/update-site-data.js`.

### Risks & Mitigation
| Risk | Probability | Impact | Mitigation Strategy |
|---|---|---|---|
| Broken links due to URL rename (`/quote` -> `/get-a-quote`, `/terms` -> `/terms-and-conditions`) | High | High | Enforce automated check across all files and configure 301 redirects in `astro.config.mjs`. |
| SEO verification script failure if new pages miss Schema.org or unique metadata | Medium | High | Use typed helpers in `src/lib/seo.ts` and ensure every new page passes `scripts/verify-seo.mjs`. |
| Violation of AGENTS.md regarding fulfillment or fabricated claims | Low | Critical | Strictly maintain honest Pakistan–US hybrid fulfillment disclosure and avoid fabricated review stats. |
| Complex form state slowing down static Astro rendering | Low | Low | Implement lightweight vanilla JavaScript tab switcher with zero heavy framework bloat. |
