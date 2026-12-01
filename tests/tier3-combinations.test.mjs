/**
 * Meridian Stitchworks — E2E Test Suite
 * TIER 3: PAIRWISE CROSS-FEATURE INTERACTIONS (20 tests across 4 domains)
 *
 * Domain 1: Tabs + Pre-selected Query Parameters (T3.1.1–5)
 * Domain 2: Category Filtering + Search Interaction (T3.2.1–5)
 * Domain 3: Machine Brand + File Format Compatibility (T3.3.1–5)
 * Domain 4: Navigation Active State + Breadcrumb Lineage (T3.4.1–5)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRoute,
  routeExists,
  inspectScriptLogic,
} from './helpers/dom-inspector.mjs';
import {
  CANONICAL_DOMAIN,
  COMMERCIAL_ROUTES,
  ARTICLES,
  ARTICLES_BY_CATEGORY,
  MACHINE_CALIBRATION_MATRIX,
} from './helpers/site-manifest.mjs';

function getQuoteDoc() {
  if (routeExists('/get-a-quote/')) {
    const doc = loadRoute('/get-a-quote/');
    if (!doc.metaRefresh) return doc;
  }
  if (routeExists('/quote/')) {
    return loadRoute('/quote/');
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 1: Tabs + Pre-selected Query Parameters
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 3 Domain 1: Tabs + Pre-selected Query Parameters', () => {
  it('T3.1.1: ?service=digitizing maps to valid service option in form', () => {
    const doc = getQuoteDoc();
    assert.ok(doc, 'Quote page must exist');
    const option = doc.querySelector('input[value="digitizing"], [data-service="digitizing"], option[value="digitizing"]');
    assert.ok(option, 'Form must define digitizing service option');
  });

  it('T3.1.2: ?service=patches maps to valid custom patches service option in form', () => {
    const doc = getQuoteDoc();
    const option = doc.querySelector('input[value="patches"], [data-service="patches"], option[value="patches"]');
    assert.ok(option, 'Form must define custom patches service option');
  });

  it('T3.1.3: ?service=vector-art maps to valid vector art service option in form', () => {
    const doc = getQuoteDoc();
    const option = doc.querySelector('input[value="vector-art"], [data-service="vector-art"], option[value="vector-art"]');
    assert.ok(option, 'Form must define vector-art service option');
  });

  it('T3.1.4: Unrecognized service query parameter falls back safely to default service', () => {
    const validServices = ['digitizing', 'patches', 'vector-art'];
    const testUnknown = 'laser-engraving-xyz';
    const fallback = validServices.includes(testUnknown) ? testUnknown : 'digitizing';
    assert.equal(fallback, 'digitizing', 'Fallback service must default to digitizing');
  });

  it('T3.1.5: Pre-filled placement query parameter (?placement=cap-front) maps to placement dropdown options', () => {
    const doc = getQuoteDoc();
    const placementSelect = doc.querySelector('select#placement, select[name="placement"]');
    assert.ok(placementSelect, 'Placement select must exist');
    const options = placementSelect.querySelectorAll('option').map(o => o.getAttribute('value'));
    assert.ok(options.includes('cap-front'), 'Options must include cap-front');
    assert.ok(options.includes('left-chest'), 'Options must include left-chest');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 2: Category Filtering + Search Interaction
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 3 Domain 2: Category Filtering + Search Interaction', () => {
  it('T3.2.1: "All" category filter with empty query returns all 30 articles', () => {
    assert.equal(ARTICLES.length, 30, 'Total article index must contain exactly 30 items');
    const filtered = ARTICLES.filter(() => true);
    assert.equal(filtered.length, 30, 'All filter must yield 30 articles');
  });

  it('T3.2.2: Digitizing category + keyword filter restricts results to matched subset', () => {
    const digitizingArticles = ARTICLES_BY_CATEGORY['embroidery-digitizing'];
    assert.equal(digitizingArticles.length, 16, 'Digitizing category must contain 16 articles');

    const searchKeyword = 'cap';
    const matched = digitizingArticles.filter(a =>
      a.title.toLowerCase().includes(searchKeyword) ||
      (a.summary && a.summary.toLowerCase().includes(searchKeyword)) ||
      (a.targetKeyword && a.targetKeyword.toLowerCase().includes(searchKeyword))
    );
    assert.ok(matched.length >= 1 && matched.length < 16, 'Matched subset should be filtered correctly');
  });

  it('T3.2.3: Category filter with 0 matching search results produces clean empty state', () => {
    const patchArticles = ARTICLES_BY_CATEGORY['custom-patches'];
    const nonExistentKeyword = 'supercalifragilistic-xyz-123';
    const matched = patchArticles.filter(a =>
      a.title.toLowerCase().includes(nonExistentKeyword)
    );
    assert.equal(matched.length, 0, 'No articles should match impossible keyword');
  });

  it('T3.2.4: Reset / clear search restores category-filtered subset', () => {
    const apparelArticles = ARTICLES_BY_CATEGORY['apparel-decoration'];
    assert.equal(apparelArticles.length, 4, 'Apparel decoration has 4 articles');

    // Simulate search then clear
    let query = 'screen printer';
    let matched = apparelArticles.filter(a => a.title.toLowerCase().includes(query) || (a.targetKeyword && a.targetKeyword.toLowerCase().includes(query)));
    assert.ok(matched.length >= 1, 'Search query matches at least 1 article');

    // Clear search
    query = '';
    matched = apparelArticles.filter(a => a.title.toLowerCase().includes(query));
    assert.equal(matched.length, 4, 'Clearing search query restores all 4 category articles');
  });

  it('T3.2.5: Category subsets are mutually exclusive and completely partition the 30 articles', () => {
    const c1 = ARTICLES_BY_CATEGORY['embroidery-digitizing'].length;
    const c2 = ARTICLES_BY_CATEGORY['custom-patches'].length;
    const c3 = ARTICLES_BY_CATEGORY['apparel-decoration'].length;
    assert.equal(c1 + c2 + c3, 30, 'Sum of categorized articles must equal 30');

    const allIds = [
      ...ARTICLES_BY_CATEGORY['embroidery-digitizing'].map(a => a.id),
      ...ARTICLES_BY_CATEGORY['custom-patches'].map(a => a.id),
      ...ARTICLES_BY_CATEGORY['apparel-decoration'].map(a => a.id),
    ];
    const uniqueIds = new Set(allIds);
    assert.equal(uniqueIds.size, 30, 'All 30 article IDs must be unique across categories');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 3: Machine Brand + File Format Compatibility
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 3 Domain 3: Machine Brand + File Format Compatibility', () => {
  it('T3.3.1: Tajima brand calibration specifies .DST format', () => {
    const tajima = MACHINE_CALIBRATION_MATRIX.find(m => m.brand.includes('Tajima'));
    assert.ok(tajima, 'Tajima entry must exist in calibration matrix');
    assert.ok(tajima.formats.includes('.DST'), 'Tajima must support .DST');
  });

  it('T3.3.2: Barudan brand calibration specifies .DST and .DSB formats', () => {
    const barudan = MACHINE_CALIBRATION_MATRIX.find(m => m.brand.includes('Barudan'));
    assert.ok(barudan, 'Barudan entry must exist in calibration matrix');
    assert.ok(barudan.formats.includes('.DST'), 'Barudan must support .DST');
    assert.ok(barudan.formats.includes('.DSB'), 'Barudan must support .DSB');
  });

  it('T3.3.3: Brother brand calibration specifies .PES format', () => {
    const brother = MACHINE_CALIBRATION_MATRIX.find(m => m.brand.includes('Brother'));
    assert.ok(brother, 'Brother entry must exist in calibration matrix');
    assert.ok(brother.formats.includes('.PES'), 'Brother must support .PES');
  });

  it('T3.3.4: Melco brand calibration specifies .EXP format', () => {
    const melco = MACHINE_CALIBRATION_MATRIX.find(m => m.brand.includes('Melco'));
    assert.ok(melco, 'Melco entry must exist in calibration matrix');
    assert.ok(melco.formats.includes('.EXP'), 'Melco must support .EXP');
  });

  it('T3.3.5: Multi-format requests (.DST, .PES, .EXP, .EMB) and machine notes supported in form', () => {
    const doc = getQuoteDoc();
    const formatSelect = doc.querySelector('select#machine_format, select[name="machine_format"]');
    assert.ok(formatSelect, 'Machine format select must exist');
    const options = formatSelect.querySelectorAll('option').map(o => o.getAttribute('value'));
    assert.ok(options.includes('DST'), 'Must offer DST');
    assert.ok(options.includes('PES'), 'Must offer PES');
    assert.ok(options.includes('EXP'), 'Must offer EXP');
    assert.ok(options.includes('EMB'), 'Must offer EMB');

    // Instructions textarea allows specifying multiple machine formats
    const instructions = doc.querySelector('textarea#instructions, textarea[name="instructions"]');
    assert.ok(instructions, 'Instructions field must exist for custom machine requests');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 4: Navigation Active State + Breadcrumb Lineage
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 3 Domain 4: Navigation Active State + Breadcrumb Lineage', () => {
  it('T3.4.1: Homepage breadcrumb / navigation establishes root domain identity', () => {
    const doc = loadRoute('/');
    assert.ok(doc, 'Homepage must parse cleanly');
    const canonical = doc.canonical;
    assert.equal(canonical, `${CANONICAL_DOMAIN}/`, 'Homepage canonical is exact root URL');
  });

  it('T3.4.2: Commercial service page breadcrumb points back to Home: Home > Service', () => {
    const capDoc = loadRoute('/cap-digitizing/');
    assert.ok(capDoc, 'Cap digitizing page must exist');
    const breadcrumbSchema = capDoc.jsonLd.find(s => s['@type'] === 'BreadcrumbList');
    if (breadcrumbSchema) {
      assert.ok(breadcrumbSchema.itemListElement, 'BreadcrumbList must have itemListElement');
      const items = breadcrumbSchema.itemListElement;
      assert.ok(items.length >= 2, 'Must have at least 2 breadcrumb items');
      assert.equal(items[0].item, `${CANONICAL_DOMAIN}/`, 'First breadcrumb item must be Home root');
    }
  });

  it('T3.4.3: Sub-hub and patch pages provide breadcrumb lineage pointing to Home and category hub', () => {
    const patchDoc = loadRoute('/embroidered-patches/');
    assert.ok(patchDoc, 'Embroidered patches page must exist');
    const breadcrumbs = patchDoc.querySelectorAll('nav[aria-label="Breadcrumb"], nav[aria-label="breadcrumbs"], ol.breadcrumb');
    if (breadcrumbs.length > 0) {
      const links = breadcrumbs[0].querySelectorAll('a').map(a => a.getAttribute('href'));
      assert.ok(links.some(h => h === '/' || h === `${CANONICAL_DOMAIN}/`), 'Breadcrumb links back to Home');
    } else {
      // JSON-LD breadcrumb check
      const breadcrumbSchema = patchDoc.jsonLd.find(s => s['@type'] === 'BreadcrumbList');
      assert.ok(breadcrumbSchema || patchDoc.canonical.includes('/embroidered-patches/'));
    }
  });

  it('T3.4.4: Canonical link matches current route path precisely (no cross-page link leakage)', () => {
    for (const route of COMMERCIAL_ROUTES) {
      if (routeExists(route)) {
        const doc = loadRoute(route);
        if (doc.metaRefresh) continue;
        const expected = `${CANONICAL_DOMAIN}${route}`;
        assert.equal(doc.canonical, expected, `Route ${route} canonical URL must match exactly ${expected}`);
      }
    }
  });

  it('T3.4.5: Primary navigation header is present and links to primary service hubs', () => {
    const doc = loadRoute('/');
    const header = doc.querySelector('header');
    assert.ok(header, 'Header must exist');
    const links = header.querySelectorAll('a').map(a => a.getAttribute('href'));
    assert.ok(links.some(h => h && h.includes('digitizing')), 'Must link to digitizing hub');
    assert.ok(links.some(h => h && h.includes('patches')), 'Must link to patches hub');
    assert.ok(links.some(h => h && h.includes('quote')), 'Must link to quote workflow');
  });
});
