# Feature PRD: Tabbed 3-Workflow B2B Quoting Engine

> **HISTORICAL / SUPERSEDED — NOT AN ACTIVE IMPLEMENTATION SPECIFICATION.** Retained for the original public-site and content planning context only. The current integrated platform replaces earlier descriptions of a simulated/static quote form, a fourth Printing & Apparel category, fixed pricing, guaranteed turnaround, non-persistent submissions, and missing authenticated workspaces. Do not implement business or workflow requirements from this document. Follow `docs/README.md` for document authority; use `docs/platform-spec.md`, `docs/architecture.md`, `docs/security.md`, `docs/notifications.md`, `docs/production-workflow.md` and `docs/implementation-plan.md` for current requirements.


## 1. Feature Name
Tabbed Multi-Workflow Commercial Quoting Engine (`QuoteForm.astro` & `/get-a-quote/`)

---

## 2. Epic
- **Parent Epic**: [docs/ways-of-work/plan/meridian-29-page-platform/epic.md](../epic.md)
- **Master PRD**: [prd.md](../../../../prd.md)
- **Implementation Plan**: [docs/ways-of-work/plan/meridian-29-page-platform/implementation-plan.md](../implementation-plan.md)

---

## 3. Goal

### Problem
The current quote page at `src/pages/quote.astro` uses an inverted non-canonical URL (`/quote/` instead of `/get-a-quote/`) and contains a single monolithic form that cannot capture the specific technical attributes needed for different commercial decorating disciplines. Digitizers need machine file formats (DST, PES) and fabric substrates; patch customers need border and backing specifications; apparel decorators need decoration methods and blank sourcing details.

### Solution
Overhaul `src/components/QuoteForm.astro` and create canonical `src/pages/get-a-quote.astro` (with 301 redirect from `/quote`). The upgraded form provides three accessible tab-selectable workflows:
1. **Embroidery Digitizing** (Technique, placement, garment fabric, DST/PES/EXP/EMB format, turnaround)
2. **Custom Patches** (Embroidered, woven, PVC, chenille; border types; backing types; quantity tiers)
3. **Printing & Apparel** (Screen print, DTF, garment embroidery, blank sourcing, print locations, quantity)
All workflows share a drag-and-drop artwork uploader, dimensions, production notes, and B2B contact inputs, terminating in an interactive simulated confirmation modal.

### Impact
- Eliminates quoting friction and back-and-forth email clarification by capturing 100% of required production parameters upfront.
- Increases commercial inquiry conversion rate by an estimated 25–40%.
- Consolidates organic search authority on canonical `/get-a-quote/`.

---

## 4. User Personas
- **Dave (Commercial Embroidery Shop Owner)**: Needs to order cap or left chest digitizing with exact DST files and 24-hour delivery.
- **Sarah (Promotional Products Distributor)**: Needs to order 250 PVC or embroidered patches with velcro backings and merrowed borders.
- **Marcus (Apparel Decorator / Brand Founder)**: Needs hybrid direct garment embroidery and DTF transfers on customer-supplied blanks.

---

## 5. User Stories
- **US-QE-1**: As a commercial embroidery shop owner, I want to select the "Embroidery Digitizing" tab so that I can specify my machine file format (DST/PES), fabric substrate, and embroidery technique.
- **US-QE-2**: As a custom patch buyer, I want to select the "Custom Patches" tab so that I can configure patch style, border finish (merrowed vs. laser cut), backing type (velcro/iron-on), and quantity tiers (50 to 1,000+).
- **US-QE-3**: As an apparel brand owner, I want to select the "Printing & Apparel" tab so that I can specify my decoration method (DTF, screen print, embroidery) and blank sourcing options.
- **US-QE-4**: As a commercial buyer, I want to drag and drop artwork files (.ai, .eps, .pdf, .svg, .png) and see instant confirmation of file attachment with file size.
- **US-QE-5**: As a visitor arriving from a service page (e.g. `/cap-digitizing/`), I want the quoting page to automatically open with the relevant tab pre-selected via URL query parameter.
- **US-QE-6**: As a user submitting a quote, I want to see an interactive confirmation card with a simulated reference number and clear expectations of turnaround.

---

## 6. Requirements

### Functional Requirements
- **FR-QE-1**: Canonical URL `/get-a-quote/` must render as static HTML with a 301 permanent redirect from `/quote`.
- **FR-QE-2**: Accessible tab bar allowing users to switch between "Embroidery Digitizing", "Custom Patches", and "Printing & Apparel".
- **FR-QE-3 (Workflow 1: Digitizing)**:
  - Technique: 3D Puff, Left Chest, Cap / Hat, Flat Embroidery, Jacket Back, Chenille, Patch Digitizing.
  - Placement: Cap Center / Front, Left Chest, Full Back, Sleeve, Custom.
  - Fabric Substrate: Pique Polo, Cotton Twill, Structured Canvas / Cap, Performance Poly, Fleece / Hoodies, Leather / Heavy Material.
  - Machine Output Format: Tajima (.DST), Brother / Baby Lock (.PES), Melco (.EXP), Wilcom (.EMB), Barudan (.DAT).
  - Turnaround: Standard (24 Hours), Rush (8–12 Hours).
- **FR-QE-4 (Workflow 2: Patches)**:
  - Patch Style: Custom Embroidered, Custom Woven, Molded PVC / Rubber, Chenille Varsity, Leather / Faux Leather.
  - Border Style: Classic Merrowed Overlock (standard shapes), Precision Laser / Hot-Cut (custom shapes).
  - Backing Style: Iron-On Heat Seal, Hook & Loop (Velcro - Hook & Loop / Hook Only), Traditional Sew-On, Peel & Stick Adhesive.
  - Quantity Tiers: 50 pcs (Minimum), 100 pcs, 250 pcs, 500 pcs, 1,000+ pcs.
- **FR-QE-5 (Workflow 3: Apparel & Printing)**:
  - Decoration Method: Direct Garment Embroidery, High-Definition DTF Transfer, Contract Screen Printing, Hybrid (Embroidery + Print).
  - Blank Garment Sourcing: Customer Supplies Garments (Contract Decorating), Meridian Sources Blanks (SanMar, S&S, AlphaBroder).
  - Decoration Locations: Left Chest, Center Front, Full Back, Left Sleeve, Right Sleeve, Multi-Location.
  - Estimated Garment Quantity: 24–48 pcs, 49–96 pcs, 97–288 pcs, 289+ pcs.
- **FR-QE-6 (Shared Fields)**:
  - Artwork File Upload: Drag-and-drop zone accepting `.ai`, `.eps`, `.pdf`, `.svg`, `.png`, `.jpg` (up to 25MB preview indication).
  - Dimensions: Width (inches) and Height (inches).
  - Color Instructions: Specific Madeira/Isacord thread codes, Pantone PMS colors, or color matching notes.
  - Special Instructions / Production Notes textarea.
  - Contact Information: Full Name, Business / Shop Name (Required for B2B), Work Email (Required), Phone Number (Required), State / City.
- **FR-QE-7 (Query Parameter Support)**:
  - Support `?tab=digitizing`, `?tab=patches`, `?tab=apparel` or `?service=...` to automatically activate the respective tab on page load.
- **FR-QE-8 (Interactive Submission)**:
  - Validate required fields client-side.
  - Prevent default page reload on submission and display an inline confirmation card with simulated Quote Reference Number (`MSQ-#####`), summary of selected options, and estimated quote delivery timeline (2 to 4 business hours).

### Non-Functional Requirements
- **Performance**: Zero external runtime library dependencies. Implementation in lightweight vanilla TypeScript / JavaScript within Astro client script.
- **Accessibility**: WCAG 2.1 AA compliant. Tabs implemented using ARIA roles (`role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-selected`, `aria-controls`), keyboard navigation with Arrow keys.
- **Mobile Responsiveness**: 100% fluid responsive design down to 320px viewport width with thumb-friendly tap targets (minimum 44x44px).
- **SEO & Metadata**: Page includes unique title "Get a Quote | Precision Digitizing & Custom Patches | Meridian Stitchworks", meta description, canonical URL, and Schema.org `Service` and `BreadcrumbList` JSON-LD.

---

## 7. Acceptance Criteria

- [ ] **AC-1 (URL & Redirect)**:
  - `GET https://meridianstitchworks.com/get-a-quote/` returns status 200 with complete quoting page.
  - `GET https://meridianstitchworks.com/quote/` redirects to `/get-a-quote/`.
  - Canonical link matches `https://meridianstitchworks.com/get-a-quote/`.

- [ ] **AC-2 (Tab Switching)**:
  - Clicking "Embroidery Digitizing" displays Workflow 1 fields and hides Workflows 2 and 3.
  - Clicking "Custom Patches" displays Workflow 2 fields and hides Workflows 1 and 3.
  - Clicking "Printing & Apparel" displays Workflow 3 fields and hides Workflows 1 and 2.
  - Switching tabs does not clear already-entered contact details or uploaded file status.

- [ ] **AC-3 (Query Parameter Handling)**:
  - Loading `/get-a-quote/?tab=patches` opens directly to the Custom Patches tab.
  - Loading `/get-a-quote/?tab=apparel` opens directly to the Printing & Apparel tab.
  - Loading `/get-a-quote/?tab=digitizing` or `/get-a-quote/` defaults to the Embroidery Digitizing tab.

- [ ] **AC-4 (File Upload UX)**:
  - Dragging a file over the upload zone adds a visual drop highlight class.
  - Selecting a file displays the file name and size in KB/MB.
  - User can click a "Remove" button to clear the selected file.

- [ ] **AC-5 (Validation & Submission)**:
  - Submitting with empty required fields displays accessible error messages and highlights invalid inputs.
  - Submitting valid data displays the confirmation state card with simulated quote ID without page refresh.

- [ ] **AC-6 (Build & Check)**:
  - `npm run check` and `npm run build` pass with 0 errors.

---

## 8. Out of Scope
- Backend database storage or cloud object store (AWS S3) upload for production artwork (files are processed client-side in the mock phase).
- Live payment processing or credit card checkout.
