# Feature PRD: Core Supporting Pages (How It Works, Portfolio, Pricing)

> **HISTORICAL / SUPERSEDED — NOT AN ACTIVE IMPLEMENTATION SPECIFICATION.** Retained for the original public-site and content planning context only. The current integrated platform replaces earlier descriptions of a simulated/static quote form, a fourth Printing & Apparel category, fixed pricing, guaranteed turnaround, non-persistent submissions, and missing authenticated workspaces. Do not implement business or workflow requirements from this document. Follow `docs/README.md` for document authority; use `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/notifications.md`, `docs/production-workflow.md` and `docs/implementation-plan.md` for current requirements.


## 1. Feature Name
Core B2B Decision-Stage Pages (`/how-it-works/`, `/portfolio/`, `/pricing/`)

---

## 2. Epic
- **Parent Epic**: [docs/ways-of-work/plan/meridian-29-page-platform/epic.md](../epic.md)
- **Master PRD**: [prd.md](../../../../prd.md)
- **Implementation Plan**: [docs/ways-of-work/plan/meridian-29-page-platform/implementation-plan.md](../implementation-plan.md)

---

## 3. Goal

### Problem
The Meridian Stitchworks site currently lacks the three most critical trust and evaluation pages for commercial B2B buyers: How It Works, Portfolio, and Pricing. Without these pages, professional embroidery shop owners and promotional product distributors cannot verify machine compatibility, inspect real-world stitch craftsmanship, or calculate production margins before contacting sales.

### Solution
Implement three fully-featured, SEO-optimized Astro pages:
1. `src/pages/how-it-works.astro`: Outlines the 4-stage B2B production workflow, machine calibration specs (Tajima, Barudan, Brother, Melco), proofing guidelines, and honest Pakistan–US hybrid fulfillment disclosure.
2. `src/pages/portfolio.astro`: Filterable gallery across 5 categories (Digitizing, Patches, Chenille, PVC, Vector Art) featuring 12 real-spec project cards detailing stitch counts, dimensions, equipment, and turnaround times.
3. `src/pages/pricing.astro`: Comprehensive B2B pricing schedules for flat-rate digitizing brackets ($12-$35), custom patch volume discount tiers (50 to 1,000+ units), vector art redrawing, and commercial trade account terms.

### Impact
- Eliminates buyer skepticism by providing total transparency into production processes, file calibrations, and volume discounts.
- Improves average session duration and organic search rankings for intent-heavy queries like "embroidery digitizing pricing" and "contract patch manufacturer how it works".
- Generates pre-qualified leads that understand pricing and production timelines before submitting quotes.

---

## 4. User Personas
- **Dave (Embroidery Shop Owner)**: Inspects machine calibration specs on How It Works and checks flat-rate digitizing brackets on Pricing.
- **Sarah (Promotional Products Distributor)**: Reviews the Portfolio gallery filtered by "Patches" to evaluate merrowed border cleanliness and checks patch volume pricing tiers on Pricing.
- **Marcus (Apparel Decorator)**: Reads about physical sample sew-outs and digital stitch simulation proofs on How It Works.

---

## 5. User Stories
- **US-SP-1**: As an embroidery shop owner, I want to review the 4-stage production workflow on `/how-it-works/` so that I understand how files are digitized, simulated, and tested.
- **US-SP-2**: As a machine operator, I want to see supported machine formats and calibration tolerances on `/how-it-works/` so that I know the files will run smoothly on my Tajima or Barudan equipment.
- **US-SP-3**: As a potential trade customer, I want to read honest disclosure about the Pakistan–US hybrid fulfillment model on `/how-it-works/` so that I have complete confidence in delivery reliability.
- **US-SP-4**: As a patch buyer, I want to filter portfolio items by category on `/portfolio/` so that I can inspect high-resolution examples of embroidered and PVC patches.
- **US-SP-5**: As a decorator, I want each portfolio card to show technical metadata (dimensions, stitch count, machine, turnaround) so that I can evaluate technical capability.
- **US-SP-6**: As an apparel decorator, I want to see transparent flat-rate digitizing brackets and volume patch pricing on `/pricing/` so that I can quote my own retail customers with confidence.

---

## 6. Requirements

### Functional Requirements
- **FR-SP-1 (How It Works Route)**:
  - Accessible at `/how-it-works/` with canonical link `https://meridianstitchworks.com/how-it-works/`.
  - Section 1: Hero banner with American craft heritage standards badge.
  - Section 2: 4-Stage B2B Production Pipeline:
    - Stage 1: Artwork Intake & Vector Optimization (Format analysis, color separation).
    - Stage 2: Technical Machine Simulation & Proofing (3D digital sew-out render, stitch count verification, path optimization).
    - Stage 3: Physical Production & Sample Run (Real-machine testing on specified substrate, tension and density checks).
    - Stage 4: Rapid Global Delivery & Quality Guarantee (DST/PES file delivery via secure link, physical patch dispatch, free edits).
  - Section 3: Machine Calibration & Hoop Standards (Tajima, Barudan, Brother, Melco specifications; cap crown and left chest tolerances).
  - Section 4: Operational Disclosure (Transparent hybrid Pakistan–US model highlighting 24h design turnaround combined with US logistics and quality oversight).
  - Section 5: Direct CTA to `/get-a-quote/`.

- **FR-SP-2 (Portfolio Route)**:
  - Accessible at `/portfolio/` with canonical link `https://meridianstitchworks.com/portfolio/`.
  - Interactive category filter buttons: All, Embroidery Digitizing, Custom Patches, Chenille & Varsity, PVC & Rubber, Vector Art.
  - Filter operates dynamically in client-side script without reloading the page.
  - 12 comprehensive project cards populated from `src/lib/site-data.ts` (drafted in `scripts/update-site-data.js`):
    - Title, category tag, high-resolution visual container, dimensions (e.g. 3.5" x 2.2"), stitch count (e.g. 14,800 stitches), equipment/software (e.g. Tajima TFMX / Wilcom ES), and turnaround time (e.g. 18 hours).
  - Bottom CTA block linking to `/get-a-quote/`.

- **FR-SP-3 (Pricing Route)**:
  - Accessible at `/pricing/` with canonical link `https://meridianstitchworks.com/pricing/`.
  - Section 1: Flat-Rate Digitizing Pricing Table:
    - Cap / Left Chest (Under 5", up to 15,000 stitches): $15 flat rate.
    - Medium Design (5"-7", up to 30,000 stitches): $25 flat rate.
    - Jacket Back / Full Size (Over 7", up to 75,000 stitches): $45-$65 flat rate.
    - Rush turnaround add-ons and free minor edits policy.
  - Section 2: Custom Patch Volume Matrix:
    - Interactive or tabular view comparing 50, 100, 250, 500, and 1,000+ pcs for Embroidered, Woven, PVC, and Chenille patches.
    - Border and backing add-on pricing (velcro, iron-on, adhesive).
  - Section 3: Vector Art & File Editing Tiers:
    - Simple vector redraw ($15), Complex multi-color vector ($25-$35), File format re-export ($10).
  - Section 4: B2B Wholesale Partnership Program (Net-30 terms, dedicated digitizer account manager, priority production queues).
  - Section 5: CTA to `/get-a-quote/`.

### Non-Functional Requirements
- **Performance**: Zero external UI library bloat. Responsive grid layouts built with Tailwind CSS.
- **Accessibility**: Keyboard navigable filter buttons on `/portfolio/` with `aria-pressed` states. Spec tables with accessible headers and mobile responsive scrolling.
- **SEO & Structured Data**:
  - Unique `<title>` and `<meta name="description">` on each route.
  - Exactly one `<h1>` per page.
  - BreadcrumbList schema on all pages; FAQPage schema on `/pricing/` and `/how-it-works/`.

---

## 7. Acceptance Criteria

- [ ] **AC-SP-1 (Route Accessibility)**:
  - `/how-it-works/`, `/portfolio/`, and `/pricing/` build into static HTML in `dist/` and return 200 OK.
  - Each page has canonical tag referencing its own URL.

- [ ] **AC-SP-2 (Portfolio Filtering)**:
  - Clicking "Custom Patches" on `/portfolio/` displays only patch cards.
  - Clicking "All" restores all 12 cards.
  - Each card renders title, dimensions, stitch count, equipment, and turnaround.

- [ ] **AC-SP-3 (Pricing Tables)**:
  - `/pricing/` clearly displays digitizing brackets, patch volume tiers, and vector artwork pricing.
  - Contains FAQ accordion with questions regarding turnaround, stitch counts, and edits.

- [ ] **AC-SP-4 (How It Works Content)**:
  - Displays the 4-stage production pipeline with visual progression.
  - Documents Tajima, Barudan, Brother, and Melco machine calibration parameters.
  - Features transparent hybrid fulfillment disclosure.

- [ ] **AC-SP-5 (SEO & Quality)**:
  - `npm run check` and `npm run test:seo` pass with 0 errors.

---

## 8. Out of Scope
- Interactive price calculator with real-time checkout or Stripe payment processing.
- Dynamic user-submitted portfolio reviews or comments.
