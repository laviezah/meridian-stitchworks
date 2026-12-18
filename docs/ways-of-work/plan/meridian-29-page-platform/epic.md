# Epic PRD: Meridian Stitchworks 29-Page Commercial & Technical B2B Platform

> **HISTORICAL / SUPERSEDED — NOT AN ACTIVE IMPLEMENTATION SPECIFICATION.** Retained for the original public-site and content planning context only. The current integrated platform replaces earlier descriptions of a simulated/static quote form, a fourth Printing & Apparel category, fixed pricing, guaranteed turnaround, non-persistent submissions, and missing authenticated workspaces. Do not implement business or workflow requirements from this document. Follow `docs/README.md` for document authority; use `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/notifications.md`, `docs/production-workflow.md` and `docs/implementation-plan.md` for current requirements.


## 1. Epic Name
**Meridian Stitchworks: Complete 29-Page B2B Customer Acquisition Platform & Multi-Workflow Quoting Engine**

---

## 2. Goal

### Problem
Meridian Stitchworks (`meridianstitchworks.com`) currently has a partial 22-page Astro 5 implementation that successfully establishes commercial service endpoints for core digitizing and patches, but lacks essential B2B trust and conversion infrastructure. Specifically:
- Crucial commercial and decision-stage pages are missing: How It Works (B2B machine calibration/production workflow), Portfolio (filterable gallery of real craftsmanship), Pricing (transparent flat-rate digitizing brackets and patch tiers), and Resource Hubs (indexing 30 educational and technical articles).
- Quoting is routed through an inverted URL (`/quote/` instead of canonical `/get-a-quote/`) with a basic, single-variant form that cannot capture technique-specific parameters for Embroidery Digitizing, Custom Patches, and Apparel Decoration.
- The website lacks explicit integration of the American heritage, industrial craft, and trade pride ethos required to resonate with American embroidery shops, uniform suppliers, and workwear decorators.

### Solution
Expand the existing Astro 5 + TailwindCSS codebase from 22 routes to the complete, canonical 29-page architecture specified in `ORIGINAL_REQUEST.md`:
1. Invert and establish canonical URL structures: `/get-a-quote/` (redirecting `/quote`) and `/terms-and-conditions/` (redirecting `/terms`).
2. Build the missing 7 high-impact routes: `/how-it-works/`, `/portfolio/`, `/pricing/`, `/resources/`, `/resources/embroidery-digitizing/`, `/resources/custom-patches/`, and `/resources/apparel-decoration/`.
3. Overhaul `QuoteForm.astro` into a tabbed, 3-workflow B2B quotation engine capturing specialized parameters for Digitizing, Patches, and Apparel Decoration.
4. Seamlessly incorporate American heritage, industrial craft, and trade pride taglines and trust badges throughout the platform while strictly maintaining honest Pakistan–US hybrid fulfillment disclosure.

### Impact
- **Conversion Rate**: Substantially increase quotation submission rates from professional B2B buyers by matching exact trade terminology (DST, PES, merrowed borders, backing types).
- **Search Engine Authority**: Achieve 100% SEO indexability across 29 high-intent target keywords with Schema.org JSON-LD structured data and 30 indexed educational resource articles.
- **B2B Recurring Accounts**: Provide embroidery shops and screen printers with the confidence, pricing transparency, and workflow clarity needed to establish recurring trade accounts.

---

## 3. User Personas

### Persona A: The High-Volume Embroidery Shop Owner ("Dave", 48, Ohio)
- **Role**: Runs a 12-head commercial embroidery facility producing corporate apparel, hats, and team uniforms.
- **Pain Points**: Slow turnarounds from amateur digitizers, high thread breaks on 3D puff caps, inconsistent file formats, hidden stitch-count upcharges.
- **Needs**: Flat-rate digitizing brackets ($12-$35), 24-hour turnaround, guaranteed DST/PES files calibrated to specific machine hoops, transparent proofing.

### Persona B: The Custom Patch & Promotional Decorator ("Sarah", 36, Texas)
- **Role**: Promotional products distributor supplying law enforcement, fire departments, clubs, and apparel brands.
- **Pain Points**: Confusion over patch borders (merrowed vs. laser-cut) and backings (velcro hook-and-loop vs. iron-on), minimum order quantity ambiguity.
- **Needs**: Clear volume discount tiers (50 to 1,000+ units), physical spec tables, turnkey quoting with artwork upload.

### Persona C: The Workwear & Apparel Brand Founder ("Marcus", 29, North Carolina)
- **Role**: Designs and sells rugged American-themed workwear and streetwear garments.
- **Pain Points**: Digitizers who do not understand fabric weight, canvas density, or industrial aesthetic standards.
- **Needs**: Alignment with American craft heritage, high-stitch density, direct garment embroidery, DTF integration.

---

## 4. High-Level User Journeys

### Journey 1: Commercial Service to Quoting (Digitizing Track)
1. **Discovery**: Dave lands on `/cap-digitizing/` via search query "cap embroidery digitizing service".
2. **Evaluation**: Inspects technical specs (center-out sequencing, 2.5-inch cap crown limit, Tajima/Barudan machine compatibility).
3. **Engagement**: Clicks prominent CTA "Get a Cap Digitizing Quote" leading to `/get-a-quote/?service=embroidery-digitizing`.
4. **Action**: The quote form automatically activates the "Embroidery Digitizing" tab. Dave selects "Cap / Hat Digitizing", specifies Richardson 112 structured fabric, chooses DST format, uploads vector logo, requests 24h turnaround, and submits.
5. **Confirmation**: Receives immediate interactive confirmation and reference number.

### Journey 2: Resource & How It Works to Trade Account (Education Track)
1. **Discovery**: Sarah searches for "merrowed vs laser cut patch borders" and lands on `/resources/custom-patches/`.
2. **Deep Dive**: Reads the technical guide, then navigates to `/how-it-works/` to inspect the 4-stage B2B production workflow and digital stitch proof approval process.
3. **Trust Building**: Reviews `/portfolio/` filtered by "Patches", examining high-resolution photos of tactical velcro patches and merrowed embroidered emblems.
4. **Conversion**: Clicks "Request Volume Pricing" on `/pricing/` to submit a patch quote for 250 units.

---

## 5. Business Requirements

### Functional Requirements
1. **Exact 29 Target Routes**:
   - **Commercial Pages (18)**: `/`, `/embroidery-digitizing/`, `/cap-digitizing/`, `/3d-puff-digitizing/`, `/left-chest-digitizing/`, `/jacket-back-digitizing/`, `/applique-digitizing/`, `/chenille-digitizing/`, `/patch-digitizing/`, `/vector-art-services/`, `/file-conversion-editing/`, `/custom-patches/`, `/embroidered-patches/`, `/woven-patches/`, `/chenille-patches/`, `/pvc-patches/`, `/wholesale-patches/`, and `/get-a-quote/`.
   - **Supporting Pages (11)**: `/about/`, `/how-it-works/`, `/portfolio/`, `/pricing/`, `/contact/`, `/resources/`, `/resources/embroidery-digitizing/`, `/resources/custom-patches/`, `/resources/apparel-decoration/`, `/privacy-policy/`, and `/terms-and-conditions/`.
2. **Canonical URL Inversions & 301 Redirects**:
   - Primary quoting URL must be canonical `/get-a-quote/`. Legacy `/quote/` must issue an HTTP 301 redirect to `/get-a-quote/`.
   - Primary terms URL must be canonical `/terms-and-conditions/`. Legacy `/terms/` must issue an HTTP 301 redirect to `/terms-and-conditions/`.
3. **Tabbed 3-Workflow Quoting Engine (`QuoteForm.astro`)**:
   - **Tab 1 (Embroidery Digitizing)**: Technique (3D Puff, Left Chest, Cap, Flat, Jacket Back, Chenille), Placement, Fabric substrate (Pique, Twill, Fleece, Structured Canvas), Output Format (DST, PES, EXP, EMB), Turnaround (Standard 24h vs Rush 8h-12h).
   - **Tab 2 (Custom Patches)**: Patch Style (Embroidered, Woven, PVC, Chenille), Border (Merrowed vs Laser/Hot-Cut), Backing (Iron-on, Hook & Loop/Velcro, Sew-on, Peel & Stick Adhesive), Volume Tier (50, 100, 250, 500, 1,000+).
   - **Tab 3 (Printing & Apparel)**: Decoration Method (Screen Print, DTF Transfer, Direct Garment Embroidery), Blank Sourcing (Customer Supplied vs Meridian Sourced), Print Locations (Front, Back, Sleeve, Multi), Quantity.
   - **Shared Components**: Drag-and-drop artwork uploader, design dimensions (width x height inches), thread/pantone color instructions, B2B contact details (Contact Name, Business/Shop Name, Work Email, Phone), instant interactive confirmation modal/state.
4. **Content & Supporting Engines**:
   - **Portfolio (`/portfolio/`)**: Filterable category pills (All, Digitizing, Patches, Chenille, PVC, Vector Art), 12 detailed case cards with technical metadata (stitch count, dimensions, machine, turnaround time).
   - **Pricing (`/pricing/`)**: Flat-rate digitizing brackets ($12-$35), tiered patch production volume discounts, vector redrawing tiers, B2B wholesale contract discounts.
   - **How It Works (`/how-it-works/`)**: 4-stage production pipeline (Artwork Intake & Digitizing → Technical Machine Simulation & Proofing → Physical Production/Sample Run → Rapid Global Delivery & Support), machine calibration standards.
   - **Resource Hubs (`/resources/*`)**: Main directory with search/category cards + 3 child cluster hubs mapping all 30 planned articles (16 digitizing, 10 patches, 4 apparel decoration).
5. **Brand & Heritage Tagline Integration**:
   - Retain primary name "Meridian Stitchworks" and core motto "Precision in Every Stitch. Quality in Every Patch."
   - Embed American industrial craft & heritage badges across headers, service banners, and hero sections ("Built for American Workwear, Pride & Industry", "American Industrial Craft Standards").
   - Strictly honor AGENTS.md rules: full disclosure of the hybrid Pakistan–US production & fulfillment model, zero fabricated claims or fake customer testimonials.

### Non-Functional Requirements
1. **Performance & Core Web Vitals**:
   - Mobile Lighthouse score ≥ 90.
   - Cumulative Layout Shift (CLS) = 0; First Contentful Paint (FCP) < 1.2s.
2. **SEO & Structured Data**:
   - 100% unique `<title>` and `<meta name="description">` across all 29 routes.
   - Exact single `<h1>` tag per page.
   - Schema.org JSON-LD schemas: `Organization`, `WebSite`, `BreadcrumbList`, `Service`, `FAQPage`, and `Article`.
   - Clean XML sitemap generated via `@astrojs/sitemap`, including all 29 canonical pages and excluding redirects.
3. **Accessibility**:
   - Full WCAG 2.1 AA compliance (accessible color contrast, keyboard-navigable tabs, ARIA attributes on interactive accordions/tabs, proper label associations).
4. **Code Quality**:
   - Zero errors and zero warnings on `npm run check` and `npm run build`.

---

## 6. Success Metrics
- **Compilation**: `astro check` and `astro build` pass with 0 errors across 29 static pages + 2 redirects.
- **Audit**: `node scripts/verify-dist.mjs` and `node scripts/verify-seo.mjs` report 100% compliance across all 29 pages.
- **Coverage**: Complete representation of all 18 commercial + 11 supporting routes.

---

## 7. Out of Scope
- Backend database integration or payment gateway checkout (Stripe/PayPal) for e-commerce transactions (this phase focuses on commercial B2B enquiry capture).
- Live authenticated customer portal (saved order history / invoice management).
- Modification of corporate domain name or external DNS records.

---

## 8. Business Value
**Rating: Critical / High**  
Completing this 29-page architecture establishes Meridian Stitchworks as a top-tier commercial contender in the US embroidery and custom patch market, providing the technical credibility, SEO depth, and quoting efficiency required to convert high-value commercial trade accounts.
