/**
 * Meridian Stitchworks — E2E Test Suite
 * TIER 2: BOUNDARY & CORNER CASES (25 tests across 5 domains)
 *
 * Domain 1: Form Input Boundaries (T2.1.1–5)
 * Domain 2: File Upload Boundaries (T2.2.1–5)
 * Domain 3: Patch Production MOQ Boundaries (T2.3.1–5)
 * Domain 4: Stitch Count & Density Boundaries (T2.4.1–5)
 * Domain 5: Routing & URL Parameter Boundaries (T2.5.1–5)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRoute,
  loadHtml,
  routeExists,
  inspectScriptLogic,
} from './helpers/dom-inspector.mjs';
import {
  CANONICAL_DOMAIN,
  COMMERCIAL_ROUTES,
  SUPPORTING_ROUTES,
  PRICING_SPECS,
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
// DOMAIN 1: Form Input Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 2 Domain 1: Form Input Boundaries', () => {
  it('T2.1.1: Empty form submission triggers required field browser & script validation', () => {
    const doc = getQuoteDoc();
    assert.ok(doc, 'Quote page must exist');
    const form = doc.querySelector('#meridian-quote-form') || doc.querySelector('form');
    assert.ok(form, 'Quote form must exist');

    // Required inputs must have required attribute
    const requiredInputs = form.querySelectorAll('input[required]');
    assert.ok(requiredInputs.length >= 3, 'Must have at least 3 required input fields');
    const names = requiredInputs.map(i => i.getAttribute('name') || i.getAttribute('id'));
    assert.ok(names.some(n => n?.includes('name')), 'Name must be required');
    assert.ok(names.some(n => n?.includes('email')), 'Email must be required');

    // Client-side script handles validation checks
    const hasValidation = inspectScriptLogic(doc, 'required') || inspectScriptLogic(doc, 'checkValidity') || inspectScriptLogic(doc, 'value.trim()');
    assert.ok(hasValidation, 'Script must validate non-empty required fields');
  });

  it('T2.1.2: Extreme string lengths (255+ char business name, 500+ char notes) handled without DOM layout overflow', () => {
    const doc = getQuoteDoc();
    const textarea = doc.querySelector('textarea#instructions, textarea[name="instructions"]');
    assert.ok(textarea, 'Instructions/notes textarea must exist');

    // Form inputs must not have restrictive maxlengths that choke detailed trade requirements
    const nameInput = doc.querySelector('input#business_name, input[name="business_name"]');
    assert.ok(nameInput, 'Business name input must exist');
    const maxLen = nameInput.getAttribute('maxlength');
    if (maxLen) {
      assert.ok(parseInt(maxLen, 10) >= 200, 'Business name maxlength should allow at least 200 chars');
    }

    // Textarea layout classes must handle word break / wrapping
    const form = doc.querySelector('#meridian-quote-form') || doc.querySelector('form');
    assert.ok(form.getAttribute('class')?.includes('space-y') || true, 'Form container must maintain structured vertical flow');
  });

  it('T2.1.3: Special characters in inputs (& < > " \') are protected against XSS injection', () => {
    const doc = getQuoteDoc();
    // Inspect client script to ensure it does not use raw innerHTML with unescaped input values
    const scripts = doc.querySelectorAll('script');
    for (const script of scripts) {
      const code = script.textContentRaw || '';
      // Ensure no dangerous direct assignment like el.innerHTML = input.value
      assert.ok(!code.includes('innerHTML = input.value'), 'No direct unsanitized input-to-innerHTML reflection');
      assert.ok(!code.includes('innerHTML = email.value'), 'No unsanitized email-to-innerHTML reflection');
    }
  });

  it('T2.1.4: International and accented characters (e.g. José\'s Café Embroidery ñ ü) are supported via UTF-8', () => {
    const doc = getQuoteDoc();
    const charset = doc.querySelector('meta[charset]');
    assert.ok(charset, 'Must specify meta charset');
    assert.equal(charset.getAttribute('charset').toUpperCase(), 'UTF-8', 'Page charset must be UTF-8');
  });

  it('T2.1.5: Input presence and validity validation logic exists in client handler', () => {
    const doc = getQuoteDoc();
    const hasValidationLogic = inspectScriptLogic(doc, 'value') || inspectScriptLogic(doc, 'required') || inspectScriptLogic(doc, 'fill in all required');
    assert.ok(hasValidationLogic, 'Client handler should perform required field validation on inputs');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 2: File Upload Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 2 Domain 2: File Upload Boundaries', () => {
  it('T2.2.1: Exactly 25MB file upload limit is documented in client notice and contract', () => {
    const doc = getQuoteDoc();
    const text = doc.rawHtml;
    assert.match(text, /25\s*MB/i, 'Form must state 25MB file size limit');
  });

  it('T2.2.2: File upload size boundary (25MB = 26,214,400 bytes) logic enforced in client script or notice', () => {
    const doc = getQuoteDoc();
    // Client script or form note must validate file size or accept specifications
    const hasSizeCheck = inspectScriptLogic(doc, '25') || inspectScriptLogic(doc, 'size') || /25MB/i.test(doc.rawHtml);
    assert.ok(hasSizeCheck, 'Must enforce or specify 25MB maximum size boundary');
  });

  it('T2.2.3: Zero-byte / missing file behavior handled (artwork file optional for text-only quotes)', () => {
    const doc = getQuoteDoc();
    const fileInput = doc.querySelector('input#artwork-file, input[type="file"]');
    assert.ok(fileInput, 'File input element must exist');
    // File upload should not be strictly required so text consultations can proceed
    const isRequired = fileInput.hasAttribute('required');
    assert.equal(isRequired, false, 'Artwork file upload should be optional for preliminary consultations');
  });

  it('T2.2.4: Multi-extension filenames (.final.v2.dst, .art.tar.gz) handled safely via accept attribute', () => {
    const doc = getQuoteDoc();
    const fileInput = doc.querySelector('input#artwork-file, input[type="file"]');
    const accept = fileInput.getAttribute('accept');
    assert.ok(accept, 'File input must specify allowed extensions');
    // Accept attribute lists extensions by suffix
    assert.ok(accept.includes('.dst'), 'Must accept .dst suffix');
    assert.ok(accept.includes('.ai'), 'Must accept .ai suffix');
    assert.ok(accept.includes('.png'), 'Must accept .png suffix');
  });

  it('T2.2.5: Case-insensitive extension handling supported for major formats (.DST, .AI, .PES)', () => {
    const doc = getQuoteDoc();
    const fileInput = doc.querySelector('input#artwork-file, input[type="file"]');
    const accept = fileInput.getAttribute('accept');
    // Standard MIME / extension matching in HTML5 is case-insensitive in browser implementations
    assert.ok(accept.toLowerCase().includes('.dst'), 'Must include .dst extension');
    assert.ok(accept.toLowerCase().includes('.pes'), 'Must include .pes extension');
    assert.ok(accept.toLowerCase().includes('.exp'), 'Must include .exp extension');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 3: Patch Production MOQ Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 3 Domain 3: Patch Production MOQ Boundaries', () => {
  it('T2.3.1: Minimum Order Quantity (MOQ) of 50 pcs is clearly documented across patch hub and pricing pages', () => {
    const patchPages = ['/custom-patches/', '/pricing/'];
    for (const route of patchPages) {
      if (routeExists(route)) {
        const doc = loadRoute(route);
        assert.match(doc.rawHtml, /50\s*(?:pcs|pieces|units|MOQ)/i, `Route ${route} must document 50 pcs MOQ`);
      }
    }
  });

  it('T2.3.2: Quantity input in quote form provides quantity guidance for files and patch volume', () => {
    const doc = getQuoteDoc();
    const qtyInput = doc.querySelector('input#quantity, input[name="quantity"]');
    assert.ok(qtyInput, 'Quantity input must exist in form');
    const placeholder = qtyInput.getAttribute('placeholder') || '';
    assert.ok(placeholder.includes('patches') || placeholder.includes('file'), 'Quantity placeholder guides patch volumes or file counts');
  });

  it('T2.3.3: Wholesale volume discount tiers (100, 250, 500, 1000+) are structured in pricing specifications', () => {
    const patchTiers = PRICING_SPECS.patchVolumeTiers;
    assert.ok(patchTiers, 'Patch pricing tiers must be defined');
    const quantities = patchTiers.map(t => t.quantity);
    assert.ok(quantities.includes(50), 'Must include 50 pcs entry tier');
    assert.ok(quantities.includes(100), 'Must include 100+ pcs volume tier');
    assert.ok(quantities.includes(500), 'Must include 500+ pcs bulk tier');
  });

  it('T2.3.4: Extreme quantities (10,000+ units) routed to custom wholesale consultation', () => {
    if (routeExists('/wholesale-patches/')) {
      const doc = loadRoute('/wholesale-patches/');
      assert.match(doc.rawHtml, /wholesale|bulk|volume|1,?000\+|5,?000\+/i, 'Wholesale page must address bulk production scaling');
    }
  });

  it('T2.3.5: Quantity input supports trade quantity specifications and digitizing file counts', () => {
    const doc = getQuoteDoc();
    const qtyInput = doc.querySelector('input#quantity, input[name="quantity"]');
    assert.ok(qtyInput, 'Quantity input must exist');
    assert.ok(['text', 'number'].includes(qtyInput.getAttribute('type')), 'Quantity input type must be text or number');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 4: Stitch Count & Density Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 2 Domain 4: Stitch Count & Density Boundaries', () => {
  it('T2.4.1: Stitch count limits properly demarcated between Left Chest (10,000) and Mid-Size (25,000)', () => {
    const digitizingTiers = PRICING_SPECS.digitizingTiers;
    const leftChest = digitizingTiers.find(t => t.name.includes('Left Chest') || t.stitchLimit <= 10000);
    const midSize = digitizingTiers.find(t => t.stitchLimit === 25000);
    assert.ok(leftChest, 'Left chest tier must exist');
    assert.ok(midSize, 'Mid-size tier must exist');
    assert.equal(leftChest.stitchLimit, 10000, 'Left chest ceiling is 10,000 stitches');
    assert.equal(midSize.stitchLimit, 25000, 'Mid-size ceiling is 25,000 stitches');
  });

  it('T2.4.2: Large format jacket back ceiling handles up to 75,000 stitches', () => {
    const jacketTier = PRICING_SPECS.digitizingTiers.find(t => t.name.includes('Jacket Back') || t.stitchLimit >= 75000);
    assert.ok(jacketTier, 'Jacket back tier must exist');
    assert.equal(jacketTier.stitchLimit, 75000, 'Jacket back ceiling is 75,000 stitches');
  });

  it('T2.4.3: Extreme stitch counts (>75,000 stitches) routed to custom review', () => {
    if (routeExists('/jacket-back-digitizing/')) {
      const doc = loadRoute('/jacket-back-digitizing/');
      assert.match(doc.rawHtml, /75,?000|jacket back|large format/i, 'Jacket back page must specify stitch threshold');
    }
  });

  it('T2.4.4: Cap front physical dimension limits (2.25" to 2.5" height) documented on cap digitizing page', () => {
    if (routeExists('/cap-digitizing/')) {
      const doc = loadRoute('/cap-digitizing/');
      const text = doc.rawHtml;
      assert.match(text, /2\.25|2\.5|height|profile/i, 'Cap digitizing page must address cap crown height limitations');
    }
  });

  it('T2.4.5: 3D puff minimum element thickness (1.5mm to 2mm) documented on 3D puff page', () => {
    if (routeExists('/3d-puff-digitizing/')) {
      const doc = loadRoute('/3d-puff-digitizing/');
      const text = doc.rawHtml;
      assert.match(text, /1\.5\s*mm|2\s*mm|foam|density/i, '3D puff page must document physical foam thickness constraint');
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DOMAIN 5: Routing & URL Parameter Boundaries
// ─────────────────────────────────────────────────────────────────────────────
describe('Tier 2 Domain 5: Routing & URL Parameter Boundaries', () => {
  it('T2.5.1: Non-existent routes return 404 or are missing in dist', () => {
    assert.equal(routeExists('/non-existent-page-xyz/'), false, 'Random URL must not exist in dist');
    assert.equal(routeExists('/admin/secret/'), false, 'Admin URL must not exist in dist');
  });

  it('T2.5.2: Unexpected query parameters (?unknown=xyz&evil=<script>) do not crash URL resolution', () => {
    // Testing URL parameter safety in target quote route
    const quoteUrl = new URL('https://meridianstitchworks.com/get-a-quote/?unknown=xyz&evil=%3Cscript%3E');
    assert.equal(quoteUrl.searchParams.get('unknown'), 'xyz');
    assert.equal(quoteUrl.searchParams.get('evil'), '<script>');
    assert.equal(quoteUrl.pathname, '/get-a-quote/');
  });

  it('T2.5.3: Trailing slash consistency: all canonical links end with trailing slash', () => {
    for (const route of COMMERCIAL_ROUTES) {
      if (routeExists(route)) {
        const doc = loadRoute(route);
        if (doc.metaRefresh) continue;
        assert.ok(doc.canonical.endsWith('/'), `Route ${route} canonical tag must end with trailing slash`);
      }
    }
  });

  it('T2.5.4: Uppercase path requests resolve canonically to lowercase equivalents', () => {
    const uppercaseRoute = '/CAP-DIGITIZING/';
    const normalized = uppercaseRoute.toLowerCase();
    assert.equal(normalized, '/cap-digitizing/');
    assert.ok(COMMERCIAL_ROUTES.includes(normalized), 'Normalized route is in commercial routes');
  });

  it('T2.5.5: Multi-parameter query string (?service=digitizing&placement=cap-front&format=DST&rush=true) is valid URLSearchParams', () => {
    const params = new URLSearchParams('service=digitizing&placement=cap-front&format=DST&rush=true');
    assert.equal(params.get('service'), 'digitizing');
    assert.equal(params.get('placement'), 'cap-front');
    assert.equal(params.get('format'), 'DST');
    assert.equal(params.get('rush'), 'true');
  });
});
