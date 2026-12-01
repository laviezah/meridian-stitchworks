// tests/helpers/site-manifest.mjs
// Central manifest defining the canonical 29 routes, articles, portfolio items,
// machine calibration matrix, pricing tables, redirects, and design tokens.
// Pure Node.js (zero external dependencies).

import fs from 'node:fs';
import path from 'node:path';

export const CANONICAL_DOMAIN = 'https://meridianstitchworks.com';

/**
 * 18 Commercial Launch Routes
 */
export const COMMERCIAL_ROUTES = [
  '/',
  '/embroidery-digitizing/',
  '/cap-digitizing/',
  '/3d-puff-digitizing/',
  '/left-chest-digitizing/',
  '/jacket-back-digitizing/',
  '/applique-digitizing/',
  '/chenille-digitizing/',
  '/patch-digitizing/',
  '/vector-art-services/',
  '/file-conversion-editing/',
  '/custom-patches/',
  '/embroidered-patches/',
  '/woven-patches/',
  '/chenille-patches/',
  '/pvc-patches/',
  '/wholesale-patches/',
  '/get-a-quote/',
];

/**
 * 11 Supporting Launch Routes
 */
export const SUPPORTING_ROUTES = [
  '/about/',
  '/how-it-works/',
  '/portfolio/',
  '/pricing/',
  '/contact/',
  '/resources/',
  '/resources/embroidery-digitizing/',
  '/resources/custom-patches/',
  '/resources/apparel-decoration/',
  '/privacy-policy/',
  '/terms-and-conditions/',
];

/**
 * Operational Compliance Routes
 */
export const OPERATIONAL_ROUTES = [
  '/fulfillment-policy/',
];

/**
 * All 29 Production Routes (+ operational)
 */
export const ALL_CANONICAL_29_ROUTES = [
  ...COMMERCIAL_ROUTES,
  ...SUPPORTING_ROUTES,
];

export const ALL_SITE_ROUTES = [
  ...ALL_CANONICAL_29_ROUTES,
  ...OPERATIONAL_ROUTES,
];

/**
 * Redirect Aliases & Targets (Canonical Inversions)
 */
export const REDIRECT_INVERSIONS = [
  { from: '/quote/', to: '/get-a-quote/' },
  { from: '/terms/', to: '/terms-and-conditions/' },
];

/**
 * Design Tokens & Brand Directives
 */
export const DESIGN_TOKENS = {
  palette: {
    charcoal: ['#0a0d10', '#12161b', '#1b222a', '#171c23', '#1a1a1a', '#0f172a', '#222d39'],
    ivory: ['#faf9f6', '#f5f3ed', '#faf9f5', '#f8fafc', '#ffffff'],
    gold: ['#c5a869', '#b3934b', '#9b7e3d', '#d4af37', '#eab308', '#facc15'],
  },
  typography: {
    display: 'Plus Jakarta Sans',
    body: 'Inter',
    mono: 'JetBrains Mono',
  },
  taglines: [
    'Precision in Every Stitch. Quality in Every Patch.',
    'Your Complete Embroidery, Digitizing & Custom Patch Production Partner.',
    'American Heritage & Industrial Craft Standards',
    'Built for American Workwear, Pride & Industry',
  ],
  fulfillmentDisclosure: 'hybrid Pakistan–US fulfillment model',
};

/**
 * Load and categorize all 30 articles from src/lib/articles-data.json
 */
function loadArticlesData() {
  try {
    const articlesPath = path.join(process.cwd(), 'src', 'lib', 'articles-data.json');
    if (fs.existsSync(articlesPath)) {
      const raw = fs.readFileSync(articlesPath, 'utf8');
      return JSON.parse(raw);
    }
  } catch (err) {
    // Fallback if not readable
  }
  return [];
}

export const ARTICLES = loadArticlesData();

export const ARTICLES_BY_CATEGORY = {
  'embroidery-digitizing': ARTICLES.filter(a => a.category === 'embroidery-digitizing'),
  'custom-patches': ARTICLES.filter(a => a.category === 'custom-patches'),
  'apparel-decoration': ARTICLES.filter(a => a.category === 'apparel-decoration'),
};

export const DIGITIZING_ARTICLES = ARTICLES_BY_CATEGORY['embroidery-digitizing'];
export const PATCH_ARTICLES = ARTICLES_BY_CATEGORY['custom-patches'];
export const APPAREL_ARTICLES = ARTICLES_BY_CATEGORY['apparel-decoration'];

/**
 * 6 Commercial Embroidery Machine Brands & Compatibility Matrix
 */
export const MACHINE_CALIBRATION_MATRIX = [
  {
    brand: 'Tajima',
    formats: ['.DST', '.DSB'],
    notes: 'Center-out cap sequencing, calibrated jump trims, auto-lock stitches',
  },
  {
    brand: 'Barudan',
    formats: ['.DST', '.FDR', '.DSB'],
    notes: 'Advantage cap hoops, tension calibration for high-tension arms',
  },
  {
    brand: 'Melco',
    formats: ['.EXP', '.OFS'],
    notes: 'EMT16X multi-head, Acti-Feed thread tension calibration parameters',
  },
  {
    brand: 'Brother / Baby Lock',
    formats: ['.PES', '.PEC'],
    notes: 'PR series multi-needle frame options, accurate color palette mapping',
  },
  {
    brand: 'ZSK',
    formats: ['.DST', '.ZSK'],
    notes: 'Tubular & specialty flat head, heavy underlay stabilization',
  },
  {
    brand: 'Happy / SWF',
    formats: ['.DST', '.TAP'],
    notes: 'Quick-change cap systems, pathing optimized for minimal thread tension variance',
  },
];

/**
 * Pricing Tiers Specifications
 */
export const PRICING_SPECS = {
  digitizingTiers: [
    {
      name: 'Left Chest & Cap Front',
      stitchLimit: 10000,
      priceRange: '$15 – $25',
      turnaround: '12–24h Standard',
    },
    {
      name: 'Mid-Size & Specialty 3D Puff',
      stitchLimit: 25000,
      priceRange: '$30 – $55',
      turnaround: '12–24h Standard',
    },
    {
      name: 'Jacket Back & Large Format',
      stitchLimit: 75000,
      priceRange: '$65 – $110',
      turnaround: '24–36h Standard',
    },
  ],
  patchVolumeTiers: [
    { quantity: 50, label: '50 pcs (MOQ)', embroideredUnit: '$3.45', wovenUnit: '$3.25' },
    { quantity: 100, label: '100 pcs', embroideredUnit: '$2.55', wovenUnit: '$2.40' },
    { quantity: 250, label: '250 pcs', embroideredUnit: '$1.95', wovenUnit: '$1.80' },
    { quantity: 500, label: '500 pcs', embroideredUnit: '$1.45', wovenUnit: '$1.35' },
    { quantity: 1000, label: '1,000+ pcs', embroideredUnit: '$1.15', wovenUnit: '$1.05' },
  ],
  vectorTiers: [
    { name: 'Simple Clean-Up / Redraw', priceRange: '$15 – $20', turnaround: 'Same-Day / 12h' },
    { name: 'Complex Multicolor Redraw', priceRange: '$25 – $45', turnaround: '12–24h' },
    { name: 'Screen Print Color Separations', priceRange: '$30 – $60', turnaround: '24h' },
  ],
};

/**
 * 12 Production Portfolio Case Studies
 */
export const PORTFOLIO_SPECS = [
  { id: 'portfolio-01', category: 'digitizing', title: 'Highland Athletic Club', featured: true },
  { id: 'portfolio-02', category: 'patches', title: 'Iron Ridge Heavy Equipment', featured: true },
  { id: 'portfolio-03', category: 'digitizing', title: 'Cascadia Craft Brewing Co.', featured: false },
  { id: 'portfolio-04', category: 'chenille', title: 'Vanguard Varsity Athletics', featured: false },
  { id: 'portfolio-05', category: 'pvc', title: 'Apex Expedition Search & Rescue', featured: true },
  { id: 'portfolio-06', category: 'digitizing', title: 'Northstar Transport Logistics', featured: false },
  { id: 'portfolio-07', category: 'patches', title: 'Redwood Heritage Coffee Roasters', featured: false },
  { id: 'portfolio-08', category: 'vector-art', title: 'Black Bear Moto Supply', featured: false },
  { id: 'portfolio-09', category: 'digitizing', title: 'Silverline Luxury Coach Charters', featured: false },
  { id: 'portfolio-10', category: 'patches', title: 'Great Lakes Sailing Association', featured: false },
  { id: 'portfolio-11', category: 'vector-art', title: 'Outlaw Screenprint & Apparel', featured: false },
  { id: 'portfolio-12', category: 'patches', title: 'State Troopers Association', featured: false },
];
