# PRD: Meridian Stitchworks 29-Page B2B Commercial Platform

## Current scope authority — 18 December 2026

This PRD began as a public marketing and lead-generation website specification. Its earlier statement that a database-backed customer portal was a non-goal is **superseded** by the integrated CRM scope in `docs/architecture.md`, `docs/security.md` and `docs/implementation-plan.md`.

The current product is one integrated application: preserve the established public website and add authenticated Customer, Support/Manager, Admin and Production workspaces. Every project starts as a **Quote Request**, never directly as an Order. MVP has exactly three top-level quote categories: **Digitizing, Vector Artwork and Patches**. Printing, screen-printing, DTF/DTG and related artwork preparation are captured as relevant Vector Artwork task or intended-use options—not as an extra top-level category unless the owner later approves a separate workflow.

Customers submit category-specific details and artwork. Authorized support staff review the request, contact the customer when needed, record the discussion, set the price manually and send an immutable quote version. Only acceptance of that sent version creates one official Order. Production jobs follow from confirmed order items. No automated/customer-entered final pricing, payment gateway or production promise is implied.

The three CRM planning documents are authoritative for the new authenticated workflow, data model, security and implementation phases. This PRD remains relevant for the public website, service content, SEO and design, where it does not conflict with that scope. The shared domain services, versioned form contract and one database per environment are the only business write path/source of truth; legacy forms and estimator components must delegate to them. Bracketed or otherwise unconfirmed prices, turnaround times, MOQs, capabilities and competitor references in this older PRD/service catalog are not approved customer promises and must not be hard-coded or published as guarantees.

## 1. Product overview

### 1.1 Document title and version
- PRD: Meridian Stitchworks 29-Page B2B Commercial Platform
- Version: 1.0.0

### 1.2 Product summary
Meridian Stitchworks is a premium B2B embroidery digitizing, custom patch manufacturing, and apparel decoration brand serving commercial apparel decorators, uniform suppliers, promotional product companies, and clothing brands across the United States. The platform is engineered with Astro 5 and TailwindCSS to deliver high-performance static rendering, accessible user journeys, and technical authority.

This release expands the current 22-page implementation into a complete, canonical 29-page commercial and educational architecture. It establishes canonical URLs, introduces seven missing decision-stage routes (How It Works, Portfolio, Pricing, and three categorized Resource Hubs), upgrades the central quoting engine into a specialized 3-workflow tabbed experience, and integrates American industrial craft heritage standards while maintaining strict compliance with honest hybrid fulfillment disclosures.

By pairing exact commercial search intent targeting with specialized trade quoting workflows, the platform transforms organic search visibility into qualified commercial inquiries and repeat B2B accounts.

## 2. Goals

### 2.1 Business goals
- Establish Meridian Stitchworks as a top-tier B2B digitizing and custom patch production partner for US commercial shops.
- Expand organic search footprint to 29 target commercial and informational search clusters with 100% unique metadata and Schema.org structured data.
- Convert organic and direct traffic into qualified trade quotation submissions through specialized, technique-specific inquiry flows.
- Foster recurring B2B trade partnerships with contract embroidery shops, screen printers, uniform suppliers, and apparel brands.
- Maintain total compliance with project trade rules through transparent Pakistan–US hybrid fulfillment disclosure and zero fabricated claims.

### 2.2 User goals
- Enable commercial embroidery shop owners to quickly submit vector or raster artwork and receive machine-calibrated digitizing files (DST, PES, EXP, EMB) within 24 hours.
- Enable promotional decorators and brand managers to configure patch orders with exact technical options (embroidered, woven, PVC, chenille; merrowed vs. laser cut; velcro, iron-on, adhesive backings) across volume tiers.
- Enable apparel decorators to evaluate transparent digitizing brackets and patch pricing matrices without hidden stitch fees.
- Provide trade buyers with complete visibility into the 4-stage B2B production pipeline and machine hoop tolerances before ordering.
- Provide decorators with access to 30 technical guides covering digitizing best practices, stitch densities, and patch durability.

### 2.3 Non-goals
- Full self-service e-commerce checkout with live credit card processing (transactions are handled via B2B trade invoicing and proof approvals).
- Client-authenticated portal with database-backed order history (inquiries are captured and routed directly to commercial sales).
- Generic automated consumer retail apparel customization.
- Public deployment, DNS modification, or third-party paid tool integrations without explicit authorization.

## 3. User personas

### 3.1 Key user types
- Commercial embroidery shop owners and contract machine operators.
- Screen printers and apparel decorators offering multi-process services.
- Promotional product distributors and marketing agency buyers.
- Workwear, tactical gear, and uniform suppliers.
- Independent apparel brand founders.

### 3.2 Basic persona details
- **Commercial Shop Owner Dave**: 48-year-old owner of an Ohio embroidery house running 16 Tajima and Barudan embroidery heads. Dave requires reliable 24-hour turnaround, center-out cap sequencing, and exact DST files calibrated to fabric substrate to eliminate thread breaks and machine downtime.
- **Promotional Products Distributor Sarah**: 36-year-old promotional distributor in Texas supplying corporate clients, public safety departments, and clubs. Sarah needs volume patch discount tiers (50 to 1,000+ units), clear border/backing selections, and turnkey sample proofing.
- **Workwear Brand Founder Marcus**: 29-year-old apparel brand creator in North Carolina building rugged industrial workwear. Marcus seeks high stitch density, authentic American craft heritage styling, and direct garment embroidery with DTF transfer integration.

### 3.3 Role-based access
- **Anonymous Visitor / B2B Trade Buyer**: Full access to explore all 29 commercial and educational pages, view portfolio items, examine pricing tables, read technical resources, and submit quotation inquiries through the interactive quoting engine.
- **Meridian Commercial Operations / Sales**: Receives structured quotation submissions, validates artwork specifications, prepares digital stitch simulations, and issues commercial B2B invoices.

## 4. Functional requirements

- **Canonical URL & Redirect Inversion** (Priority: Critical)
  - Invert quoting URL configuration so `/get-a-quote/` is the canonical page and `/quote` permanently redirects (301) to `/get-a-quote/`.
  - Invert terms URL configuration so `/terms-and-conditions/` is the canonical page and `/terms` permanently redirects (301) to `/terms-and-conditions/`.
  - Update all internal links across navigation headers, footers, mobile drawers, and in-page CTA buttons to use canonical URLs.
  - Update `@astrojs/sitemap` filter to index canonical pages and omit legacy redirect routes.

- **Unified 3-Category Quote Request Engine** (Priority: Critical)
  - Category 1 (Embroidery Digitizing): Captures digitizing type/technique, placement, fabric/substrate, final dimensions and units, required machine output formats, and requested turnaround preference. Category-specific conditional questions are defined in docs/architecture.md.
  - Category 2 (Vector Artwork): Captures task (raster-to-vector, cleanup, recreation, conversion, separations, DTF/DTG preparation), intended use, dimensions/application and requested output formats.
  - Category 3 (Custom Patches): Captures patch construction, dimensions, shape, per-design quantities, compatible border and backing, colours/materials, proof/sample requirements and delivery details needed for a meaningful quote.
  - Shared Input Module: Accessible multi-file artwork/reference uploader (AI, EPS, PDF, SVG, PNG/JPG and other approved types) with file name/size/progress feedback, project-level notes/deadline and B2B contact information. Support multiple design items within one category request, with each design's specifications and files kept distinct.
  - The selected category determines the visible form. Do not show unrelated questions or create a fourth top-level Printing & Apparel category in MVP; screen printing, DTF/DTG and related tasks are options under Vector Artwork where applicable.
  - The customer submits a request for quotation, not an order and not a price calculation. Authorized support reviews it, contacts the customer when needed, manually sets the price and sends a versioned quotation. Only customer acceptance creates the official order.
  - Submission Confirmation: Show the real request reference generated after the server has durably saved the request, a clear confirmation, and the next step. Do not generate a simulated reference, promise an unapproved response time, calculate a final price or create an Order at quote-request submission.

- **Supporting Decision Pages** (Priority: High)
  - How It Works (`/how-it-works/`): Interactive 4-stage B2B production workflow (Artwork Intake & Digitizing -> Technical Machine Simulation & Proofing -> Physical Production / Sample Run -> Rapid Global Delivery & Quality Guarantee), machine hoop calibration specs (Tajima, Barudan, Brother, Melco), and transparent hybrid Pakistan–US fulfillment disclosure.
  - Portfolio (`/portfolio/`): Filterable gallery with category pill filters (All, Digitizing, Patches, Chenille, PVC, Vector Art), displaying 12 real-spec project cards detailing stitch count, dimensions, machines, and turnaround times.
  - Pricing (`/pricing/`): Transparent flat-rate digitizing brackets ($12-$35), custom patch volume discount matrices, vector art redrawing tiers ($15-$30), and contract trade account perks.

- **Resource Hub Architecture** (Priority: High)
  - Main Resource Directory (`/resources/`): Search and category overview indexing all 30 planned educational and technical articles.
  - Digitizing Resource Hub (`/resources/embroidery-digitizing/`): Mapped cluster indexing 16 specialized digitizing articles from `src/lib/articles-data.json`.
  - Custom Patch Resource Hub (`/resources/custom-patches/`): Mapped cluster indexing 10 patch engineering and manufacturing articles.
  - Apparel Decoration Resource Hub (`/resources/apparel-decoration/`): Mapped cluster indexing 4 apparel decoration, DTF, and contract embroidery articles.
  - Reusable Breadcrumbs and BreadcrumbList JSON-LD schema integration across all hub pages.

- **Brand & Cultural Ethos Integration** (Priority: Medium)
  - Integrate American heritage, industrial craft standards, and trade pride taglines across hero callouts, service banners, and trust badges ("Built for American Workwear, Pride & Industry", "American Industrial Craft Standards").
  - Preserve core corporate brand identity: Meridian Stitchworks ("Precision in Every Stitch. Quality in Every Patch.").
  - Maintain absolute compliance with AGENTS.md honesty rules: zero fabricated customer testimonials, accurate hybrid fulfillment disclosures, and truthful production capabilities.

## 5. User experience

### 5.1 Entry points & first-time user flow
- Organic Search Landing: User lands on a commercial service page (e.g., `/cap-digitizing/`) with targeted technical content, machine specs, and a prominent CTA button linking to `/get-a-quote/?service=embroidery-digitizing`.
- Direct Navigation: User navigates via top navigation dropdowns or header CTA "Get a Quote" directly to `/get-a-quote/`.
- Educational Discovery: User lands on a resource article cluster, learns technical differences between patch borders or puff densities, and transitions to `/how-it-works/` or `/portfolio/` before quoting.

### 5.2 Core experience
- **Service Discovery**: User reviews technical specifications, stitch tolerances, and turnaround guarantees on a dedicated commercial service route.
- **Workflow Selection**: User arrives at `/get-a-quote/`. The form selects Digitizing, Vector Artwork or Patches from the service CTA/query parameter, and allows simple switching between those three categories.
- **Specification Configuration**: User completes only the questions relevant to the selected Digitizing, Vector Artwork or Patches category, with plain-language help and “Not sure — please advise” choices.
- **Artwork Upload**: User uploads one or more files and sees clear file names, sizes, upload progress and recovery guidance.
- **Authentication and Submission**: User signs up or signs in before final submission; selected category, entered answers and pending uploads are preserved across authentication. The server saves one quote request and returns its real reference. No price or order is created at this step.

### 5.3 Advanced features & edge cases
- Deep Linking: Support URL parameter preselection (e.g., `?category=digitizing`, `?category=vector`, or `?category=patches`) to open the correct form directly from existing service pages. Legacy parameters may be mapped to the correct category during migration but must not create a second workflow.
- Client-Side Drag-and-Drop: Accessible keyboard-supported file upload fallback for non-mouse users.
- Large File Notice: Guidance for artwork files exceeding upload limits with alternative submission instructions.
- Missing Input Handling: Inline accessible validation messages highlighting missing required fields without clearing filled data.

### 5.4 UI/UX highlights
- Premium industrial-craft visual palette: Deep charcoal (`#0A0D10`), warm ivory (`#FAF9F6`), and muted metallic gold accents (`#C5A869`).
- Responsive mobile-first layouts with touch-friendly 48px tap targets on all tabs and buttons.
- Fully accessible keyboard navigation with visible focus rings and ARIA tab attributes.

## 6. Narrative
A commercial embroidery shop operator experiencing frequent thread breaks on structured snapback hats searches for cap digitizing specialists and lands on Meridian Stitchworks' Cap Digitizing page. Impressed by the technical breakdown of center-out sequencing and 2.5-inch crown constraints, the operator clicks "Get a Cap Digitizing Quote". The quoting interface immediately activates the Embroidery Digitizing workflow with structured cap options pre-configured. Within two minutes, the operator uploads vector artwork, specifies Tajima DST format on structured twill, and submits the request. The operator receives an instant confirmation and reference number, confident that their production file will be engineered to exact industrial machine tolerances.

## 7. Success metrics

### 7.1 User-centric metrics
- Form completion rate on `/get-a-quote/` exceeding 25% of unique page visits.
- Average quotation completion time under 2.5 minutes.
- Mobile usability score of 100 on Google Mobile-Friendly audit.

### 7.2 Business metrics
- 29 out of 29 target routes indexed by search engines.
- Zero broken internal links or 404 errors across all navigation journeys.
- 10 to 15 qualified monthly B2B trade inquiries generated within the first 6 months.

### 7.3 Technical metrics
- Mobile Lighthouse performance score of 90 or higher across all pages.
- Cumulative Layout Shift (CLS) of 0.0 and First Contentful Paint (FCP) under 1.2 seconds.
- Zero errors and zero warnings on `npm run check` and `npm run build`.
- 100% compliance on automated SEO test scripts (`npm run test:seo` and `node scripts/verify-seo.mjs`).

## 8. Technical considerations

### 8.1 Integration points
- Client-side browser APIs for drag-and-drop file ingestion and URL parameter parsing.
- Schema.org JSON-LD generation utility (`src/lib/seo.ts`) for Organization, WebSite, Service, BreadcrumbList, and FAQPage schemas.
- Astro static route generator consuming data collections from `src/lib/site-data.ts` and `src/lib/articles-data.json`.

### 8.2 Data storage & privacy
- Fully static client-side generation without persistence of sensitive personal data in client bundles.
- Transparent privacy policy (`/privacy-policy/`) detailing artwork confidentiality and inquiry handling.
- Zero client-side storage of confidential artwork files.

### 8.3 Scalability & performance
- Static site generation (SSG) via Astro 5 for near-instant global CDN edge delivery.
- Preconnected font links and optimized SVG icon assets to eliminate layout shifts and minimize render-blocking resources.
- Clean CSS bundling via TailwindCSS purge removing unused utility classes.

### 8.4 Potential challenges
- Inverting URLs from `/quote` to `/get-a-quote` and `/terms` to `/terms-and-conditions` requires updating internal links across 22 existing files to avoid internal redirect hops.
- Preserving full WCAG 2.1 AA accessibility while implementing custom tab switching without heavy client-side JavaScript frameworks.

## 9. Milestones & sequencing

### 9.1 Project estimate
- Medium: 3 to 4 engineering days for complete implementation, QA, and validation.

### 9.2 Team size & composition
- 1 Senior Frontend / Astro Engineer.
- 1 SEO / Technical Content Specialist.
- 1 Quality Assurance & Compliance Reviewer.

### 9.3 Suggested phases
- **Phase 1**: Routing & Canonical URL Alignment (0.5 day)
  - Invert redirects in `astro.config.mjs`, create `/get-a-quote/` and `/terms-and-conditions/`, update header, footer, mobile nav, and service page CTA links.
- **Phase 2**: Quoting Engine Overhaul (1.0 day)
  - Refactor `QuoteForm.astro` into 3-workflow tabbed architecture with technique-specific inputs, drag-and-drop artwork upload, and validation.
- **Phase 3**: Core Supporting Decision Pages (1.0 day)
  - Build `src/pages/how-it-works.astro`, `src/pages/portfolio.astro`, and `src/pages/pricing.astro` with full data binding and schemas.
- **Phase 4**: Educational Resource Hub Architecture (1.0 day)
  - Build `/resources/` main directory and 3 cluster hub pages mapping all 30 planned articles from `src/lib/articles-data.json`.
- **Phase 5**: Quality Assurance, Brand Ethos & Build Verification (0.5 day)
  - Inject heritage craft badges, execute `npm run check`, `npm run build`, `npm run test:seo`, and verify zero defects.

## 10. User stories

### 10.1. Canonical Quoting URL Inversion
- **ID**: GH-001
- **Description**: As a search engine bot and website visitor, I want `/get-a-quote/` to be the primary canonical quoting URL, and `/quote` to redirect to it, so that search rankings consolidate on the target URL.
- **Acceptance criteria**:
  - Visiting `/get-a-quote/` serves a 200 OK static HTML page.
  - Visiting `/quote/` redirects via 301 to `/get-a-quote/`.
  - The canonical `<link rel="canonical" href="https://meridianstitchworks.com/get-a-quote/">` is present on the page.
  - XML sitemap includes `/get-a-quote/` and excludes `/quote/`.

### 10.2. Canonical Terms URL Inversion
- **ID**: GH-002
- **Description**: As a legal compliance reviewer and website visitor, I want `/terms-and-conditions/` to be the canonical terms URL, with `/terms` redirecting to it, so that brand terms comply with canonical standards.
- **Acceptance criteria**:
  - Visiting `/terms-and-conditions/` serves a 200 OK static HTML page.
  - Visiting `/terms/` redirects via 301 to `/terms-and-conditions/`.
  - Canonical tag references `https://meridianstitchworks.com/terms-and-conditions/`.
  - XML sitemap includes `/terms-and-conditions/` and excludes `/terms/`.

### 10.3. Tabbed Multi-Workflow Quoting Form
- **ID**: GH-003
- **Description**: As a commercial B2B customer, I want to switch between Embroidery Digitizing, Custom Patches, and Printing & Apparel tabs on the quote form so that I provide relevant technical parameters for my specific production job.
- **Acceptance criteria**:
  - Three distinct tabs are visible and accessible via keyboard navigation.
  - Switching to Embroidery Digitizing reveals fields for technique, placement, fabric type, machine format (DST, PES, EXP, EMB), and turnaround.
  - Switching to Custom Patches reveals fields for patch type, border style, backing type, and quantity tiers.
  - Switching to Printing & Apparel reveals fields for decoration method, blank sourcing, print locations, and quantity.
  - Selecting any tab preserves entered contact details and uploaded artwork.

### 10.4. Interactive Artwork Uploader
- **ID**: GH-004
- **Description**: As an apparel decorator requesting a quote, I want to drag and drop artwork files onto the form and see the filename and size confirmed so that I know my artwork is attached.
- **Acceptance criteria**:
  - Form displays an intuitive drop zone accepting `.ai`, `.eps`, `.pdf`, `.svg`, `.png`, and `.jpg` files.
  - Dropping or selecting a file displays the filename and formatted file size.
  - Users can remove or replace the attached file before submission.

### 10.5. How It Works Production Workflow Page
- **ID**: GH-005
- **Description**: As an embroidery shop owner, I want to inspect Meridian's 4-stage production process and machine calibration specs so that I can verify file quality and stitch reliability before placing an order.
- **Acceptance criteria**:
  - Route `/how-it-works/` is accessible and renders with valid layout, header, and footer.
  - Displays the 4 stages: Artwork Intake, Machine Simulation & Proofing, Production/Sample Run, and Global Delivery.
  - Lists supported machine formats and calibration tolerances for Tajima, Barudan, Brother, and Melco.
  - Explicitly details the Pakistan–US hybrid fulfillment model in compliance with AGENTS.md.

### 10.6. Filterable B2B Portfolio Gallery
- **ID**: GH-006
- **Description**: As a commercial buyer, I want to view and filter portfolio items across Digitizing, Patches, Chenille, PVC, and Vector Art so that I can inspect real craftsmanship examples.
- **Acceptance criteria**:
  - Route `/portfolio/` is accessible and displays category filter buttons.
  - Clicking a category filter updates the displayed cards without full page reload.
  - Each portfolio card displays stitch count, dimensions, equipment used, and turnaround time.
  - Contains at least 12 detailed case cards populated from verified site data.

### 10.7. Transparent B2B Pricing Page
- **ID**: GH-007
- **Description**: As an apparel decorator, I want to view flat-rate digitizing brackets and patch volume discount tiers so that I can estimate project costs accurately.
- **Acceptance criteria**:
  - Route `/pricing/` is accessible with single H1 and unique SEO metadata.
  - Displays digitizing flat rates (Left Chest/Hat: $15, Medium: $25, Jacket Back: $45-$65).
  - Displays patch volume discount tables for 50, 100, 250, 500, and 1,000+ units.
  - Displays vector art conversion rates ($15-$30).
  - Includes a direct CTA button leading to `/get-a-quote/`.

### 10.8. Resource Directory & Category Hubs
- **ID**: GH-008
- **Description**: As an embroidery technician or patch buyer, I want to browse technical guides categorized by embroidery digitizing, custom patches, and apparel decoration so that I can solve production challenges.
- **Acceptance criteria**:
  - Routes `/resources/`, `/resources/embroidery-digitizing/`, `/resources/custom-patches/`, and `/resources/apparel-decoration/` are created and accessible.
  - All 30 articles from `src/lib/articles-data.json` are mapped into their respective hub pages (16 digitizing, 10 patches, 4 apparel).
  - Each article card includes title, description, read time, and difficulty/category tags.
  - Breadcrumbs display correct parent-child hierarchy on all resource subpages.

### 10.9. Global Navigation and Header/Footer Synchronization
- **ID**: GH-009
- **Description**: As a site visitor, I want the header, mobile navigation, and footer to link to all commercial, supporting, and resource pages using canonical URLs so that I can navigate seamlessly.
- **Acceptance criteria**:
  - Header includes navigation links for How It Works, Portfolio, Pricing, and Resources, with primary CTA pointing to `/get-a-quote/`.
  - Footer includes complete links to all 29 pages, pointing to `/get-a-quote/` and `/terms-and-conditions/`.
  - Mobile drawer navigation mirrors all desktop navigation links.
  - Zero internal links point to legacy `/quote/` or `/terms/`.

### 10.10. SEO Metadata, Structured Data & Build Verification
- **ID**: GH-010
- **Description**: As a site owner, I want all 29 pages to pass strict automated SEO and build checks with zero errors so that the site launches in an indexable, production-ready state.
- **Acceptance criteria**:
  - `npm run check` runs with 0 errors and 0 warnings.
  - `npm run build` builds all 29 static HTML pages + 2 redirects in `dist/`.
  - `npm run test:seo` and `node scripts/verify-seo.mjs` validate that every page has exact 1 H1, unique title and description, canonical URL, and valid Schema.org JSON-LD.
