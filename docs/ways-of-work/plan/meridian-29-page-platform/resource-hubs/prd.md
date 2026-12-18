# Feature PRD: Resource Hub Architecture & 30-Article Knowledge Base

> **HISTORICAL / SUPERSEDED — NOT AN ACTIVE IMPLEMENTATION SPECIFICATION.** Retained for the original public-site and content planning context only. The current integrated platform replaces earlier descriptions of a simulated/static quote form, a fourth Printing & Apparel category, fixed pricing, guaranteed turnaround, non-persistent submissions, and missing authenticated workspaces. Do not implement business or workflow requirements from this document. Follow `docs/README.md` for document authority; use `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/notifications.md`, `docs/production-workflow.md` and `docs/implementation-plan.md` for current requirements.


## 1. Feature Name
B2B Educational Resource Directory & Specialized Hub Pages (`/resources/*`)

---

## 2. Epic
- **Parent Epic**: [docs/ways-of-work/plan/meridian-29-page-platform/epic.md](../epic.md)
- **Master PRD**: [prd.md](../../../../prd.md)
- **Implementation Plan**: [docs/ways-of-work/plan/meridian-29-page-platform/implementation-plan.md](../implementation-plan.md)

---

## 3. Goal

### Problem
Meridian Stitchworks has 30 high-value technical articles drafted in `src/lib/articles-data.json` covering digitizing best practices, patch manufacturing specifications, and apparel decorating workflows. However, none of the 4 resource hub routes exist in the codebase:
- `/resources/`
- `/resources/embroidery-digitizing/`
- `/resources/custom-patches/`
- `/resources/apparel-decoration/`
Without these hub pages, search engines cannot index the structured content hierarchy, and trade decorators have no way to browse or discover answers to complex production problems.

### Solution
Implement the complete 4-tier Resource Hub architecture:
1. `src/pages/resources/index.astro`: Main resource directory with search/category cards, featured deep-dive guides, and category overviews.
2. `src/pages/resources/embroidery-digitizing.astro`: Specialized hub indexing all 16 embroidery digitizing technical articles.
3. `src/pages/resources/custom-patches.astro`: Specialized hub indexing all 10 custom patch design and manufacturing articles.
4. `src/pages/resources/apparel-decoration.astro`: Specialized hub indexing all 4 apparel decoration, screen printing, and DTF articles.
All hubs integrate hierarchical breadcrumbs, schema markup, and cross-links to relevant commercial quoting services.

### Impact
- Indexes all 30 planned articles across 3 tightly-focused search topic clusters.
- Captures mid-funnel informational search queries (e.g., "3D puff embroidery digitizing guide", "merrowed vs laser cut patch borders", "dtf vs screen printing for workwear").
- Builds industry authority and drives qualified decorator traffic directly into `/get-a-quote/`.

---

## 4. User Personas
- **Dave (Embroidery Shop Owner)**: Looks up technical troubleshooting articles (e.g., avoiding birdnesting on caps, optimizing underlay stitches for pique polos).
- **Sarah (Promotional Products Distributor)**: Explores patch comparisons (embroidered vs. woven vs. PVC, selecting iron-on vs. velcro backings).
- **Marcus (Apparel Decorator)**: Researches apparel decoration durability (DTF washing resistance vs. direct embroidery).

---

## 5. User Stories
- **US-RH-1**: As a website visitor, I want to land on `/resources/` and see an organized overview of technical categories with featured guides so that I can quickly navigate to the topic I need.
- **US-RH-2**: As an embroidery machine operator, I want to view the `/resources/embroidery-digitizing/` hub so that I can browse all 16 technical digitizing guides with read times and difficulty levels.
- **US-RH-3**: As a promotional patch buyer, I want to browse `/resources/custom-patches/` to read guides comparing borders, backings, and patch materials before submitting an order.
- **US-RH-4**: As an apparel decorator, I want to explore `/resources/apparel-decoration/` to learn about production trade-offs between screen printing and DTF transfers.
- **US-RH-5**: As a reader on any sub-hub, I want to see breadcrumb navigation linking back to `/resources/` and Home so that I can easily navigate the hierarchy.
- **US-RH-6**: As a reader ready to order after reading a guide, I want a contextual CTA box on each hub directing me to the corresponding quoting workflow.

---

## 6. Requirements

### Functional Requirements
- **FR-RH-1 (Main Resource Directory: `/resources/`)**:
  - Hero header introducing the Meridian Stitchworks Technical Knowledge Base.
  - Three primary category cards linking to child hubs:
    - Embroidery Digitizing (16 Articles)
    - Custom Patches (10 Articles)
    - Apparel Decoration (4 Articles)
  - "Featured Production Guides" section displaying top 4 flagship articles across categories.
  - Search / filter input allowing instant keyword filtering across article titles and summaries.
  - CTA section linking to `/get-a-quote/`.

- **FR-RH-2 (Embroidery Digitizing Hub: `/resources/embroidery-digitizing/`)**:
  - Displays all 16 digitizing articles from `src/lib/articles-data.json`:
    1. 3D Puff Embroidery Digitizing Guide
    2. Cap & Hat Digitizing Masterclass
    3. Small Lettering Digitizing Techniques
    4. Left Chest Logo Digitizing Standards
    5. Jacket Back Large Format Digitizing
    6. Applique Embroidery Digitizing Guide
    7. Chenille Embroidery Digitizing Guide
    8. Patch Border Digitizing Essentials
    9. Underlay Stitch Optimization
    10. Pull Compensation on Stretch Fabrics
    11. Digitizing for Performance Polyester
    12. Converting Raster to Embroidery Files
    13. Tajima DST vs Brother PES vs Melco EXP
    14. Preventing Thread Breaks on High-Speed Runs
    15. Embroidery Density Guidelines for Heavy Fleece
    16. Commercial Machine Calibration Tolerances
  - Each article card includes: Title, slug, category badge, read time (e.g. "6 min read"), concise description, and "Read Guide" link.
  - Contextual CTA banner: "Need Professional Digitizing in 24 Hours? Get a Flat-Rate Quote".

- **FR-RH-3 (Custom Patches Hub: `/resources/custom-patches/`)**:
  - Displays all 10 patch manufacturing articles from `src/lib/articles-data.json`:
    1. Embroidered vs Woven Patches Guide
    2. Merrowed vs Laser-Cut Patch Borders
    3. Patch Backing Types: Iron-On, Velcro, Adhesive & Sew-On
    4. PVC Patch Design & 2D/3D Mold Specs
    5. Chenille Varsity Letter Patches Guide
    6. Leather & Faux Leather Patch Manufacturing
    7. High-Volume Wholesale Patch Production
    8. Patch Artwork Preparation & Vector Guidelines
    9. Heat Press Temperature & Time Settings for Patches
    10. Custom Patch Durability & Washability Standards
  - Contextual CTA banner: "Ordering Custom Patches for Your Brand? Request Volume Pricing".

- **FR-RH-4 (Apparel Decoration Hub: `/resources/apparel-decoration/`)**:
  - Displays all 4 apparel decoration articles from `src/lib/articles-data.json`:
    1. Contract Embroidery Pricing & Margin Guide
    2. DTF Transfers vs Traditional Screen Printing
    3. Decorating Performance Fabrics: Heat & Tension Control
    4. Sourcing Wholesale Apparel Blanks for Decoration
  - Contextual CTA banner: "Contract Decorating & Garment Embroidery Services. Contact Our Production Team".

- **FR-RH-5 (Shared Navigation & Schema)**:
  - Reusable `Breadcrumbs.astro` rendered at the top of each hub.
  - Schema.org `BreadcrumbList` and `CollectionPage` JSON-LD on all 4 hub routes.

### Non-Functional Requirements
- **Performance**: Static rendering with zero runtime external data fetching. Data loaded at build time from `src/lib/articles-data.json`.
- **Accessibility**: Keyboard navigable article cards, accessible card links (`aria-label` including article title), high-contrast category tags.
- **SEO Standards**:
  - Unique `<title>` and `<meta name="description">` on all 4 routes.
  - Canonical tags:
    - `https://meridianstitchworks.com/resources/`
    - `https://meridianstitchworks.com/resources/embroidery-digitizing/`
    - `https://meridianstitchworks.com/resources/custom-patches/`
    - `https://meridianstitchworks.com/resources/apparel-decoration/`

---

## 7. Acceptance Criteria

- [ ] **AC-RH-1 (Hub Routes Accessibility)**:
  - All 4 routes build statically into `dist/` and return status 200.
  - Canonical URL on each route points to its own URL with trailing slash.

- [ ] **AC-RH-2 (30 Articles Mapped)**:
  - `/resources/embroidery-digitizing/` renders exactly 16 article cards.
  - `/resources/custom-patches/` renders exactly 10 article cards.
  - `/resources/apparel-decoration/` renders exactly 4 article cards.
  - Sum of articles across the 3 hubs is exactly 30.

- [ ] **AC-RH-3 (Breadcrumbs & Navigation)**:
  - Navigating to `/resources/custom-patches/` shows breadcrumbs: `Home > Resources > Custom Patches`.
  - Clicking `Resources` navigates back to `/resources/`.
  - Header and footer include links to `/resources/`.

- [ ] **AC-RH-4 (SEO & Quality)**:
  - `npm run check` passes with 0 errors.
  - `npm run test:seo` passes with 0 errors.

---

## 8. Out of Scope
- Full-text Markdown rendering for individual article body pages in this phase (this phase implements the 4 hub directory pages indexing all 30 article metadata specifications).
- User comments or social media share counts.
