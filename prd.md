# PRD: Meridian Stitchworks 29-Page B2B Commercial Platform

## Current scope authority — 18 December 2026

This PRD began as a public marketing and lead-generation website specification. Its earlier statement that a database-backed customer portal was a non-goal is **superseded** by the integrated CRM scope in `docs/architecture.md`, `docs/security.md` and `docs/implementation-plan.md`.

The current product is one integrated application: preserve the established public website and add authenticated Customer, Support/Manager, Admin and Production workspaces. Every project starts as a **Quote Request**, never directly as an Order. MVP has exactly three top-level quote categories: **Digitizing, Vector Artwork and Patches**. Printing, screen-printing, DTF/DTG and related artwork preparation are captured as relevant Vector Artwork task or intended-use options—not as an extra top-level category unless the owner later approves a separate workflow.

Customers submit category-specific details and artwork. Authorized support staff review the request, contact the customer when needed, record the discussion, set the price manually and send an immutable quote version. Only acceptance of that sent version creates one official Order. Production jobs follow from confirmed order items. No automated/customer-entered final pricing, payment gateway or production promise is implied.

The active documents indexed in `docs/README.md` are authoritative for the authenticated workflow, data model, security, notifications, production operations and implementation phases. This PRD remains relevant for public website, service content, SEO and design only, where it does not conflict with those documents. The shared domain services, versioned form contract and one database per environment are the only business write path/source of truth; legacy forms and estimator components must delegate to them. Bracketed or otherwise unconfirmed prices, turnaround times, MOQs, capabilities and competitor references in this older PRD/service catalog are not approved customer promises and must not be hard-coded or published as guarantees.

## 1. Product overview

### 1.1 Document title and version
- PRD: Meridian Stitchworks 29-Page B2B Commercial Platform
- Version: 1.0.0

### 1.2 Product summary
Meridian Stitchworks is a premium B2B embroidery digitizing, custom patches and artwork-preparation brand serving commercial apparel decorators, uniform suppliers, promotional product companies, and clothing brands across the United States. The public website is built with Astro 5 and TailwindCSS for high-performance rendering, accessible user journeys and technical authority. Authenticated workspaces use server-side sessions and the shared Supabase data/services defined in the active technical specifications.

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
- Enable commercial embroidery shop owners to submit artwork and receive digitized files in the formats agreed in their accepted quote. Turnaround is quoted per line after artwork review and measured in business hours; any typical internal timing is not a customer guarantee.
- Enable promotional decorators and brand managers to configure patch orders with exact technical options (embroidered, woven, PVC, chenille; merrowed vs. laser cut; velcro, iron-on, adhesive backings) across volume tiers.
- Enable apparel decorators to understand the quote-first process and request an itemized USD quote. Publish public rates or patch matrices only after the Owner approves current prices and terms.
- Explain the actual quote → customer approval → production/preparation → review → delivery journey, including the outsourced patch manufacturing and Meridian receiving/QC steps. Publish only verified machine and production capabilities.
- Provide decorators with access to 30 technical guides covering digitizing best practices, stitch densities, and patch durability.

### 2.3 Non-goals
- Full self-service e-commerce checkout with live credit card processing (transactions are handled via B2B trade invoicing and proof approvals).
- Online payment checkout or card processing in the first release. The authenticated Customer Portal, database-backed request/quote/order history and staff workspaces are in scope as defined by `docs/platform-spec.md`; this website PRD does not restate their detailed behavior.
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
- **Commercial Shop Owner Dave**: A representative B2B shop owner seeking dependable digitizing, clear machine-format compatibility, artwork-specific turnaround and reliable communication. Any named equipment, stitch tolerances or turnaround shown on public pages must reflect verified Meridian capability and must not be a guarantee.
- **Promotional Products Distributor Sarah**: A representative B2B buyer comparing patch construction, sizes, quantities, borders, backings and proofs. Any published MOQ, volume discount or sample availability must be confirmed by the Owner and current partner capability.
- **Workwear Brand Founder Marcus**: A representative brand buyer seeking suitable artwork preparation for decoration methods such as embroidery, screen printing, DTF or DTG. Scope and capabilities are confirmed per quote; the platform does not imply these physical decoration services are all produced in-house.

### 3.3 Role-based access
- **Anonymous Visitor / B2B Trade Buyer**: Can explore the public commercial and educational pages and submit a Quote Request through the quote-first entry flow.
- **Customer**: Uses the authenticated portal for their company's quote requests, sent quotes, accepted orders, messages, proofs, approved files and customer-safe progress.
- **Production Staff**: Uses the Production workspace for only assigned jobs and permitted files; skills are Digitizing, Vector Artwork and Patch Preparation.
- **Manager / Support**: Handles only Admin-assigned customer accounts, manual USD quotations, customer communication, production planning, review and patch partner fulfilment as permitted.
- **Admin / Owner**: Oversees all customers and records, role grants, client assignments, settings, audit and Admin-only partner costs. Detailed permissions are defined in `docs/security.md`.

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
  - How It Works (`/how-it-works/`): Explain the verified quote-first customer journey, in-house Digitizing/Vector/Patch Preparation, applicable proof gates, outsourced patch manufacturing, mandatory receiving/QC at Meridian, and truthful Pakistan–US fulfilment. Do not imply in-house patch manufacturing or delivery guarantees.
  - Portfolio (`/portfolio/`): Filterable gallery with verified, permission-cleared work or clearly labelled illustrative examples. Technical metadata (stitch count, dimensions, machines, turnaround) appears only when verified for the displayed project; no fabricated portfolio entries.
  - Pricing (`/pricing/`): Explain the quote-first process and factors used to prepare a manual itemized USD quote. Static rates, patch MOQs/volume matrices, discounts or trade terms may be shown only after explicit Owner approval of the exact current values.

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
- **Service Discovery**: User reviews verified service descriptions, supported file formats and clear quote expectations. Do not publish unsupported tolerances, guaranteed turnaround or unverified capabilities.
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
- Public marketing and resource pages may use Astro static generation where appropriate. Authenticated workspaces use the server/session and canonical Supabase database/services defined in `docs/architecture.md`; private customer, staff, quote and artwork data must never be shipped in public/client bundles. Store artwork in private Storage and authorize every access.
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
- The original 3–4 day estimate is historical and is not a valid estimate for the integrated customer, staff, database, security and notification scope. Use `docs/implementation-plan.md` for current phases and do not infer a delivery date from this older estimate.

### 9.2 Team size & composition
- 1 Senior Frontend / Astro Engineer.
- 1 SEO / Technical Content Specialist.
- 1 Quality Assurance & Compliance Reviewer.

### 9.3 Historical public-site phase outline

The following phases are retained as a record of the original public-site work only. They are not a plan for the integrated platform. Use `docs/implementation-plan.md` as the single current implementation sequence.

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
- **Description**: As a commercial B2B customer, I want to switch between Digitizing, Vector Artwork and Patches on the quote form so that I provide relevant technical parameters for my specific request.
- **Acceptance criteria**:
  - Three distinct tabs are visible and accessible via keyboard navigation.
  - Switching to Embroidery Digitizing reveals fields for technique, placement, fabric type, machine format (DST, PES, EXP, EMB), and turnaround.
  - Switching to Custom Patches reveals fields for patch type, border style, backing type, and quantity tiers.
  - Switching to Vector Artwork reveals fields for raster-to-vector, cleanup/recreation, conversion, separations or DTF/DTG preparation as task/intended-use choices. There is no fourth top-level Printing & Apparel category in MVP.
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
- **Description**: As an embroidery shop owner, I want to understand Meridian's real quote-first workflow, production preparation, customer approvals and delivery path before submitting a Quote Request.
- **Acceptance criteria**:
  - Route `/how-it-works/` is accessible and renders with valid layout, header, and footer.
  - Describes the quote request, manual quote and customer approval, in-house preparation/review, and delivery flow. Patches are made by an external partner, received and quality checked at Meridian before dispatch.
  - Lists only verified supported formats and production capabilities; machine calibration tolerances are published only when documented and approved.
  - Discloses the actual Pakistan–US fulfilment arrangement without unsupported factory, location or delivery-guarantee claims.

### 10.6. Filterable B2B Portfolio Gallery
- **ID**: GH-006
- **Description**: As a commercial buyer, I want to view and filter portfolio items across Digitizing, Patches, Chenille, PVC, and Vector Art so that I can inspect real craftsmanship examples.
- **Acceptance criteria**:
  - Route `/portfolio/` is accessible and displays category filter buttons.
  - Clicking a category filter updates the displayed cards without full page reload.
  - Each card displays stitch count, dimensions, equipment or turnaround only when verified for that actual project.
  - Uses real, permission-cleared case work; do not fabricate a minimum number of portfolio examples to fill the gallery.

### 10.7. Transparent B2B Pricing Page
- **ID**: GH-007
- **Description**: As an apparel decorator, I want to understand Meridian's quote process and submit the design details needed for a current, itemized USD quote.
- **Acceptance criteria**:
  - Route `/pricing/` is accessible with single H1 and unique SEO metadata.
  - Explains that authorized staff review the artwork and requirements, set the price manually in USD and send a versioned quote.
  - Displays static rates, patch volume tiers, MOQs, discounts or trade terms only after the Owner approves the exact current public values; otherwise provides a Request a Quote CTA.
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
  - `npm run build` produces the expected public routes and redirects; protected workspaces use the server/session model specified in `docs/architecture.md` and `docs/security.md`.
  - `npm run test:seo` and `node scripts/verify-seo.mjs` validate that every page has exact 1 H1, unique title and description, canonical URL, and valid Schema.org JSON-LD.


### 10.11. Round 41 — production/revision/identity journeys (implemented; verified; no commit/push/deploy)

The platform's production flow now accepts a customer revision on the existing order (unique RE, original order/quote intact, no replacement order) and completes an accepted order through production → Leader check → Manager approval → Support publication for Digitizing, Vector and Patches. Identity/role separation is covered by 77 explicit assertions (cross-account, revoked staff/membership, public signup privileges, file access, workflow events). Fixes: migrations 0053–0059 and `src/lib/storage.ts` `resolveParent` for `job_submission`; test suite `tests/production-journey.test.mjs` 77/0 with the regression suites green (workflow 35, signup 41, RLS 32, API 72, quote accept 38, signup hold 27, auth audit 20, quote immutability 24, no-RLS pass, identity-group 15, manager 22 + pure 14, both-level 11, welcome 19). Known: browser UI E2E for the production workspace is not yet driven; `workflow_events` privilege hardening is a future migration. No commit/push/deploy; test/dev only.
