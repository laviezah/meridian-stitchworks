# AGENTS.md — Meridian Stitchworks

## Project Mission

Build and maintain **Meridian Stitchworks**, a premium embroidery digitizing, custom patches and apparel production brand targeting the United States.

Official domain: https://meridianstitchworks.com/

The website must become a professional, SEO-driven customer acquisition platform that attracts American customers, generates qualified enquiries and develops recurring B2B relationships.

Primary customers:
- Embroidery shops and digitizing businesses.
- Screen printers and apparel decorators.
- Clothing and apparel brands.
- Uniform suppliers and manufacturers.
- Promotional product companies.
- Wholesale buyers and individual customers.

**Primary objective:** Build a brand customers trust, a website search engines understand, and a business platform that turns organic visibility into profitable, recurring revenue.

## Project Rules

1. Treat SEO, performance, accessibility and conversion optimization as core development requirements, not optional additions.
2. Build production-quality functionality, not disposable mockups.
3. Prioritize mobile-first responsive design and premium visual presentation.
4. Every commercial page must target a defined search intent and have unique SEO metadata.
5. Avoid keyword stuffing, duplicate landing pages and low-value automated content.
6. Use original, useful and technically accurate content.
7. Never fabricate customers, testimonials, reviews, certifications, addresses or completed projects.
8. Clearly distinguish in-house services from partner-manufactured and outsourced products.
9. Never advertise unverified production capabilities, shipping guarantees or manufacturing locations.
10. Prioritize qualified US enquiries and repeat B2B customers over vanity traffic.
11. Maintain a consistent Meridian Stitchworks brand identity throughout the website.
12. Never make purchases, deploy publicly, modify DNS or change domain configuration without explicit authorization.

## Layout

Inspect the actual repository before making changes. Document and maintain its real directory structure and application entry points.

For an Astro-based implementation, the expected organization is:

- `src/pages/` — Website routes and page templates.
- `src/components/` — Reusable UI components.
- `src/layouts/` — Shared website layouts.
- `src/content/` — Service pages, articles and structured content.
- `src/styles/` — Global styles and design tokens.
- `src/lib/` — SEO utilities, validation and shared functionality.
- `public/` — Images, fonts, icons, robots.txt and static assets.
- `public/images/` — Brand and production imagery.
- `scripts/` — Development and validation utilities.
- `tests/` — Automated tests.
- `astro.config.*` — Framework configuration.
- `package.json` — Dependencies and executable scripts.

If the repository uses another framework, preserve its established structure and document the equivalent directories and entry points. Do not restructure a working application merely to match this example.

## Commands

Inspect `package.json` and the existing lockfile before running commands. Use the existing package manager and established project scripts.

Required development operations:

- Dev: Run the project's configured development server.
- Build: Run the production build.
- Lint: Run the configured linting and static analysis.
- Test: Run unit, integration and relevant application tests.
- Typecheck: Run TypeScript validation where applicable.

For npm projects, typical commands are:

```bash
npm install
npm run dev
npm run build
npm run lint
npm run test
npm run typecheck
```

Only use commands that actually exist in the project. Do not invent successful test results.

## Website Architecture

The canonical domain is:

`https://meridianstitchworks.com/`

The initial website must include these 18 commercial launch pages:

1. Homepage
2. Embroidery Digitizing
3. Cap & Hat Digitizing
4. 3D Puff Digitizing
5. Left Chest Digitizing
6. Jacket Back Digitizing
7. Appliqué Digitizing
8. Chenille Digitizing
9. Patch Digitizing
10. Vector Art Services
11. File Conversion & Editing
12. Custom Patches
13. Embroidered Patches
14. Woven Patches
15. Chenille Patches
16. PVC Patches
17. Wholesale Patches
18. Get a Quote

Additional pages must include About, Portfolio, Pricing, How It Works, Contact, Resources and appropriate legal information.

## SEO Requirements

Use the Meridian SEO Control Center workbook as the initial SEO specification when available.

It contains the keyword map, page briefs, service roadmap, competitor benchmark, content calendar and technical checklist.

Mandatory SEO standards:

- One primary search intent per commercial page.
- Unique title tags and meta descriptions.
- One clear primary H1 per page.
- Descriptive, clean URLs.
- Canonical URLs.
- XML sitemap.
- Correct robots.txt.
- Search-engine-readable HTML.
- Relevant internal links.
- Descriptive image alt text.
- Optimized images and page performance.
- Appropriate Schema.org structured data.
- Responsive mobile-first implementation.
- No fabricated SEO metrics or search rankings.

Prioritize US commercial keywords around embroidery digitizing, custom patches, cap digitizing, 3D puff, chenille, vector art and wholesale production.

Do not claim search volumes or keyword difficulty without actual research data.

## Brand and Design Conventions

Brand identity: MERIDIAN STITCHWORKS.

Brand positioning: Your Complete Embroidery, Digitizing & Custom Patch Production Partner.

Brand message: Precision in Every Stitch. Quality in Every Patch.

Visual direction:
- Premium industrial-craft aesthetic.
- Deep charcoal, warm ivory and muted metallic gold.
- Strong typography and visual hierarchy.
- Professional embroidery and patch photography.
- Consistent spacing, components and interactions.
- Accessible color contrast.
- Refined, subtle animations.

Avoid generic templates, excessive gradients, unnecessary animations and inconsistent design patterns.

Never present stock or AI-generated images as actual customer projects.

## Service and Fulfillment Conventions

Core digitizing:
- Logo and left chest.
- Cap and hat.
- 3D puff.
- Jacket backs.
- Appliqué.
- Chenille.
- Patch digitizing.
- Small lettering.
- Photo embroidery.
- Towel and specialty digitizing.
- Vector art.
- File conversion and editing.

Physical products:
- Embroidered patches.
- Woven patches.
- Chenille patches.
- PVC and rubber patches.
- Leather patches.
- Sublimated and printed patches.
- Screen-printed patches.
- Metal and specialty patches.

Additional production:
- Screen printing.
- DTF transfers.
- Garment embroidery.
- Custom apparel manufacturing.

Operations follow a planned hybrid Pakistan–US fulfillment model.

Clearly disclose actual production and fulfillment arrangements. Only publish services after their production capabilities, suppliers, quality and delivery arrangements have been verified.

## Conventions

- Prefer small, reviewable changes.
- Match existing code style and architecture.
- Use reusable components and maintainable abstractions.
- Avoid unnecessary dependencies.
- Keep content separate from reusable presentation components.
- Use TypeScript where supported.
- Validate user inputs.
- Handle errors explicitly.
- Use semantic HTML and accessible controls.
- Optimize for Core Web Vitals.
- Preserve existing working functionality.
- Avoid unrelated refactors.
- Keep documentation synchronized with implementation.

## Security and Credentials

- Never commit secrets, authentication tokens, API keys or local credentials.
- Never expose environment variables in client-side code.
- Use environment variables for sensitive configuration.
- Provide `.env.example` without real credentials.
- Validate and sanitize user inputs.
- Secure future artwork-upload functionality.
- Do not collect unnecessary customer information.
- Never overwrite existing environment files without inspecting them.

## Testing and Quality Assurance

Before declaring any task complete:

1. Run the relevant tests.
2. Run the production build.
3. Run linting and type checks.
4. Check responsive layouts.
5. Verify navigation and internal links.
6. Verify quotation form validation.
7. Check missing metadata and broken images.
8. Verify canonical URLs and structured data.
9. Review accessibility.
10. Document failures and unresolved dependencies.

Do not claim a feature works unless it has been tested.

## Performance and Success Targets

Development targets:
- Lighthouse mobile performance: aim for 90+.
- Good Core Web Vitals.
- Accessible, responsive layouts.
- Complete metadata coverage.
- Functional quotation journeys.
- No critical build or console errors.

Business growth objectives:
- First 90 days: publish 8–12 quality articles and establish organic indexing.
- First 6 months: target 300+ monthly US organic visits and 10–15 qualified monthly enquiries.
- First 12 months: target 1,000–2,000 monthly organic visits and 10–20 recurring B2B accounts.

These are planning objectives, not guarantees. Never represent them as achieved results.

## Agent Reporting Requirements

At the end of each implementation task, report:

1. What was implemented.
2. Files created or modified.
3. SEO changes.
4. Tests and commands executed.
5. Actual test results.
6. Known issues and outstanding dependencies.
7. Recommended next implementation task.

Work autonomously within the project scope, make sensible decisions and keep changes reviewable.

**Final principle:** Every development, design, SEO and content decision must help Meridian Stitchworks become a credible, discoverable and commercially successful American-facing embroidery and custom patch production brand.


## Round 41 — production/revision/identity journey test (implemented; verified; no commit/push/deploy)

- `node tests/production-journey.test.mjs` (or `npm run test:production:journey`) covers Journey E (Digitizing/Vector/Patches through production, Leader check, Manager approval, Support publish, delivery/completion), F (customer revision with a unique RE, original order/quote intact, no replacement order), and G (77 identity/access assertions across roles, direct API/RLS/files/workflow events, revoked staff/membership, public signup privileges).
- Migrations 0053–0059 are forward-only and applied/recorded; `src/lib/storage.ts` resolves `job_submission` parents for customer file signing.
- Full regression suites are green (see `docs/activity-log.md` Round 41 for exact counts). `npm run check` 0 errors/0 warnings (64 hints); `npm run build` Complete.
- Preserve the no-commit, no-push and no-deployment state unless explicitly authorized; test/dev database only.
