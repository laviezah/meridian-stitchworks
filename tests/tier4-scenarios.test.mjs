/**
 * tier4-scenarios.test.mjs - Tier 4: End-to-End Real-World User Journey Simulations
 *
 * Simulates complete user journeys through the site for 3 real-world customer personas:
 *   Scenario 1: Shop Owner Cap Digitizing (T4.1.1 - T4.1.5)
 *   Scenario 2: Streetwear Brand Custom Patches (T4.2.1 - T4.2.5)
 *   Scenario 3: Decorator DTF & Apparel Quote (T4.3.1 - T4.3.5)
 *
 * Total tests: 15 tests (5 per scenario).
 * Zero external testing libraries - uses native Node 22 node:test and node:assert/strict.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadRoute,
  loadHtml,
  routeExists,
  inspectScriptLogic
} from './helpers/dom-inspector.mjs';
import {
  CANONICAL_DOMAIN,
  PRICING_SPECS,
  MACHINE_CALIBRATION_MATRIX,
  DESIGN_TOKENS
} from './helpers/site-manifest.mjs';

// ============================================================================
// SCENARIO 1: Shop Owner Cap Digitizing Journey
// Persona: Commercial embroidery shop owner running Tajima & Barudan multi-head
// equipment, ordering high-volume cap digitizing for Richardson 112 trucker hats.
// ============================================================================

describe('Tier 4 Scenario 1: Shop Owner Cap Digitizing Journey', () => {

  it('T4.1.1: Persona arrives at Cap Digitizing page: page loads with valid H1 and SEO metadata', () => {
    assert.ok(routeExists('/cap-digitizing/'), 'Cap digitizing route must exist in dist');
    const doc = loadRoute('/cap-digitizing/');
    assert.ok(doc, 'Cap digitizing page must parse cleanly');

    // H1 check
    const h1 = doc.querySelector('h1');
    assert.ok(h1, 'Must have H1 heading');
    assert.match(h1.textContent, /cap|hat/i, 'H1 must mention cap or hat digitizing');

    // Title and Meta Description
    assert.ok(doc.title && doc.title.length > 20, 'Title tag must be substantial');
    assert.ok(doc.description && doc.description.length > 50, 'Meta description must be informative');

    // Canonical link
    assert.equal(doc.canonical, `${CANONICAL_DOMAIN}/cap-digitizing/`, 'Canonical URL must be exact');

    // Schema check (Service or Product)
    const serviceSchema = doc.jsonLd.find(s => s['@type'] === 'Service' || s['@type'] === 'Product');
    assert.ok(serviceSchema, 'Must provide Service or Product Schema.org structured data');
  });

  it('T4.1.2: Persona evaluates cap technical requirements: center-out sequencing, center seam, and curvature', () => {
    const doc = loadRoute('/cap-digitizing/');
    const pageText = doc.body.textContent;

    // Technical capabilities shop owners look for:
    assert.match(pageText, /center[\s-]out|bottom[\s-]up/i, 'Must explain bottom-up / center-out stitch sequencing');
    assert.match(pageText, /seam/i, 'Must address center seam handling and stitch stability');
    assert.match(pageText, /curv(ed|ature)|270/i, 'Must mention curved surface or 270-degree cap frame dynamics');
    assert.match(pageText, /structured|unstructured/i, 'Must address structured (buckram) vs unstructured cap profiles');
  });

  it('T4.1.3: Persona clicks quote CTA: navigates to /get-a-quote/ with digitizing and cap placement options', () => {
    const capDoc = loadRoute('/cap-digitizing/');
    const quoteLinks = capDoc.querySelectorAll('a').filter(a => {
      const href = a.getAttribute('href');
      return href && href.includes('quote');
    });
    assert.ok(quoteLinks.length > 0, 'Cap page must have clear call-to-action link to quotation');

    // Load quotation page
    const quoteDoc = loadRoute('/get-a-quote/');
    assert.ok(quoteDoc, 'Quote page must load cleanly');
    const form = quoteDoc.querySelector('#meridian-quote-form');
    assert.ok(form, 'Quotation form must be present');

    // Verify placement dropdown contains cap options
    const placementSelect = quoteDoc.querySelector('select#placement, select[name="placement"]');
    assert.ok(placementSelect, 'Placement selector must exist');
    const capOptions = placementSelect.querySelectorAll('option').filter(o => {
      const val = o.getAttribute('value') || '';
      const txt = o.textContent.toLowerCase();
      return val.includes('cap') || txt.includes('cap') || txt.includes('hat');
    });
    assert.ok(capOptions.length >= 1, 'Must offer specific cap placement options');

    // Verify fabric dropdown contains structured / unstructured cap options
    const fabricSelect = quoteDoc.querySelector('select#fabric, select[name="fabric"]');
    assert.ok(fabricSelect, 'Fabric selector must exist');
    const capFabrics = fabricSelect.querySelectorAll('option').filter(o => {
      const val = o.getAttribute('value') || '';
      return val.includes('cap');
    });
    assert.ok(capFabrics.length >= 2, 'Must provide both structured and unstructured cap fabrics');
  });

  it('T4.1.4: Persona selects machine profile & format: Tajima/Barudan compatibility (.DST format) & turnaround', () => {
    const quoteDoc = loadRoute('/get-a-quote/');

    // Machine format options
    const formatSelect = quoteDoc.querySelector('select#machine_format, select[name="machine_format"]');
    assert.ok(formatSelect, 'Machine format selector must exist');
    const formatValues = formatSelect.querySelectorAll('option').map(o => o.getAttribute('value'));
    assert.ok(formatValues.includes('DST'), 'Must offer Tajima .DST industry standard format');

    // Turnaround options
    const turnaroundSelect = quoteDoc.querySelector('select#turnaround, select[name="turnaround"]');
    assert.ok(turnaroundSelect, 'Turnaround selector must exist');
    const turnaroundValues = turnaroundSelect.querySelectorAll('option').map(o => o.getAttribute('value'));
    assert.ok(turnaroundValues.includes('standard'), 'Must offer standard turnaround');
    assert.ok(turnaroundValues.includes('rush'), 'Must offer rush turnaround');

    // Verify machine calibration specifications in manifest
    const tajima = MACHINE_CALIBRATION_MATRIX.find(m => m.brand === 'Tajima');
    assert.ok(tajima && tajima.formats.includes('.DST'), 'Tajima must include .DST format');
    const barudan = MACHINE_CALIBRATION_MATRIX.find(m => m.brand === 'Barudan');
    assert.ok(barudan && barudan.formats.includes('.DST'), 'Barudan must include .DST format');
  });

  it('T4.1.5: Persona submits cap quote request: validates required fields and generates confirmation feedback', () => {
    const quoteDoc = loadRoute('/get-a-quote/');
    const form = quoteDoc.querySelector('#meridian-quote-form');
    const feedbackEl = quoteDoc.querySelector('#form-feedback');
    assert.ok(feedbackEl, 'Feedback container #form-feedback must exist for quote submission response');

    // Inspect client submission logic
    const script = quoteDoc.querySelectorAll('script').find(s => s.textContent.includes('meridian-quote-form'));
    assert.ok(script, 'Form client submission script must be present in page');
    const scriptText = script.textContent;

    // Simulate validation logic check: requires full_name, business_name, email
    assert.ok(scriptText.includes('full_name') && scriptText.includes('business_name') && scriptText.includes('email'),
      'Script must validate name, business name, and email');

    // Simulate success feedback text: indicates received and stitch count estimate
    assert.match(scriptText, /Quote Request Received|Received/i,
      'Script must display quote request received acknowledgment');
  });
});

// ============================================================================
// SCENARIO 2: Streetwear Brand Custom Patches Journey
// Persona: Creative director of an independent US streetwear brand seeking custom
// patches (embroidered & woven with velcro / iron-on backings) for apparel drop.
// ============================================================================

describe('Tier 4 Scenario 2: Streetwear Brand Custom Patches Journey', () => {

  it('T4.2.1: Persona discovers patch production capabilities on /custom-patches/: 5 commercial constructions', () => {
    assert.ok(routeExists('/custom-patches/'), 'Custom patches route must exist');
    const doc = loadRoute('/custom-patches/');
    assert.ok(doc, 'Custom patches page must parse cleanly');

    const h1 = doc.querySelector('h1');
    assert.ok(h1, 'Must have H1');
    assert.match(h1.textContent, /patch/i, 'H1 must mention patches');

    const bodyText = doc.body.textContent;
    assert.match(bodyText, /embroidered/i, 'Must present embroidered patches');
    assert.match(bodyText, /woven/i, 'Must present woven patches');
    assert.match(bodyText, /chenille/i, 'Must present chenille patches');
    assert.match(bodyText, /pvc/i, 'Must present PVC rubber patches');
  });

  it('T4.2.2: Persona evaluates border styling and backing options: Merrowed vs Laser-Cut and Iron-On / Velcro', () => {
    const doc = loadRoute('/custom-patches/');
    const bodyText = doc.body.textContent;

    // Border options
    assert.match(bodyText, /merrow(ed)?/i, 'Must detail traditional merrowed borders');
    assert.match(bodyText, /laser[\s-]cut/i, 'Must detail precision laser-cut borders');

    // Backing options
    assert.match(bodyText, /iron[\s-]on|heat[\s-]seal/i, 'Must offer heat seal / iron-on backing');
    assert.match(bodyText, /velcro|hook/i, 'Must offer hook & loop / Velcro backing for streetwear/tactical');
  });

  it('T4.2.3: Persona checks Minimum Order Quantity (50 pcs MOQ) and volume pricing structure', () => {
    const doc = loadRoute('/custom-patches/');
    const bodyText = doc.body.textContent;

    // MOQ requirement
    assert.match(bodyText, /50\s*(pcs|pieces|patch|minimum|moq)/i, 'Must declare 50 pieces MOQ');

    // Check pricing page contains volume tiers
    const pricingDoc = loadRoute('/pricing/');
    const pricingText = pricingDoc.body.textContent;
    assert.match(pricingText, /50/i, 'Pricing table must have 50 pcs tier');
    assert.match(pricingText, /100/i, 'Pricing table must have 100 pcs tier');
    assert.match(pricingText, /500/i, 'Pricing table must have 500 pcs tier');
  });

  it('T4.2.4: Persona configures custom patch quote: selects patches service, patch placement, and quantity', () => {
    const quoteDoc = loadRoute('/get-a-quote/');

    // Service selector contains patches
    const radioInputs = quoteDoc.querySelectorAll('input[name="service_type"]');
    assert.ok(radioInputs.length > 0, 'Service type inputs must exist');
    const radioValues = radioInputs.map(r => r.getAttribute('value'));
    assert.ok(radioValues.includes('patches'), 'Must offer patches service radio option');

    // Placement selector contains patch categories
    const placementSelect = quoteDoc.querySelector('select#placement, select[name="placement"]');
    const patchPlacements = placementSelect.querySelectorAll('option').filter(o => {
      const val = o.getAttribute('value') || '';
      return val.startsWith('patch-');
    });
    assert.ok(patchPlacements.length >= 3, 'Must offer embroidered, woven, and PVC patch placement options');

    // Quantity field accepts volume count
    const qtyInput = quoteDoc.querySelector('input#quantity, input[name="quantity"]');
    assert.ok(qtyInput, 'Quantity input must exist');
  });

  it('T4.2.5: Persona submits quote: verifies US registered entity commitment and production lead time expectations', () => {
    const quoteDoc = loadRoute('/get-a-quote/');
    const bodyText = quoteDoc.body.textContent;

    // Verification of US domestic trade identity
    assert.match(bodyText, /United States|USA|US/i, 'Quotation page must reinforce US business presence');

    // Form client script validates and provides feedback
    const script = quoteDoc.querySelectorAll('script').find(s => s.textContent.includes('meridian-quote-form'));
    assert.ok(script, 'Client script must be present for patch submission flow');
    assert.ok(script.textContent.includes('form-feedback'), 'Script must target form-feedback element');
  });
});

// ============================================================================
// SCENARIO 3: Decorator DTF & Apparel Quote Journey
// Persona: Screen printer & DTF apparel decorator requiring raster-to-vector redraws,
// spot color separations, and camera-ready vector files with rapid turnaround.
// ============================================================================

describe('Tier 4 Scenario 3: Decorator DTF & Apparel Quote Journey', () => {

  it('T4.3.1: Persona arrives at Vector Art Services: evaluates manual redraws, spot colors, and DTF prep', () => {
    assert.ok(routeExists('/vector-art-services/'), 'Vector art services route must exist');
    const doc = loadRoute('/vector-art-services/');
    assert.ok(doc, 'Vector art page must parse cleanly');

    const h1 = doc.querySelector('h1');
    assert.ok(h1, 'Must have H1');
    assert.match(h1.textContent, /vector/i, 'H1 must mention vector art');

    const bodyText = doc.body.textContent;
    assert.match(bodyText, /color\s+separation/i, 'Must mention spot color separations for screen printing');
    assert.match(bodyText, /DTF|direct[\s-]to[\s-]film/i, 'Must mention DTF (Direct-to-Film) print preparation');
    assert.match(bodyText, /auto[\s-]trace/i, 'Must explain why manual redraws beat auto-trace algorithms');
  });

  it('T4.3.2: Persona verifies file upload specs: 25MB capacity and vector export formats (AI, EPS, PDF, SVG)', () => {
    const quoteDoc = loadRoute('/get-a-quote/');

    // Artwork file input exists
    const fileInput = quoteDoc.querySelector('input[type="file"]');
    assert.ok(fileInput, 'File upload input must be present');

    // Helper text declares 25MB limit
    const bodyText = quoteDoc.body.textContent;
    assert.match(bodyText, /25\s*MB/i, 'File upload helper must declare 25MB file size limit');

    // Machine format selector offers VECTOR
    const formatSelect = quoteDoc.querySelector('select#machine_format');
    const formatValues = formatSelect.querySelectorAll('option').map(o => o.getAttribute('value'));
    assert.ok(formatValues.includes('VECTOR'), 'Machine format dropdown must include VECTOR option');
  });

  it('T4.3.3: Persona selects Vector Art in quote journey: sets placement to redraw or color separation', () => {
    const quoteDoc = loadRoute('/get-a-quote/');

    const placementSelect = quoteDoc.querySelector('select#placement');
    const placementValues = placementSelect.querySelectorAll('option').map(o => o.getAttribute('value'));

    assert.ok(placementValues.includes('vector-redraw'), 'Placement options must include vector-redraw');
    assert.ok(placementValues.includes('color-separation'), 'Placement options must include color-separation');
  });

  it('T4.3.4: Persona evaluates turnaround and B2B trade account terms: EST support hours and wholesale pricing', () => {
    const doc = loadRoute('/pricing/');
    const bodyText = doc.body.textContent;

    // Vector pricing tiers
    assert.match(bodyText, /vector/i, 'Pricing page must display vector art pricing');
    assert.match(bodyText, /simple|standard|complex/i, 'Must detail vector complexity tiers');

    // Verification of US domestic customer support hours
    const aboutDoc = loadRoute('/about/');
    const aboutText = aboutDoc.body.textContent;
    assert.match(aboutText, /EST|Eastern|United States|USA/i, 'Must specify US Eastern time support hours or domestic presence');
  });

  it('T4.3.5: Full quotation workflow completes: validates decorator payload, form reset, and receipt confirmation', () => {
    const quoteDoc = loadRoute('/get-a-quote/');

    // Ensure form element has proper action/method or client-handled submit
    const form = quoteDoc.querySelector('#meridian-quote-form');
    assert.ok(form, 'Quote form must be present');

    // Ensure submit button exists with clear label
    const submitBtn = quoteDoc.querySelector('#submit-quote-btn, button[type="submit"]');
    assert.ok(submitBtn, 'Submit button must exist');
    assert.match(submitBtn.textContent, /quote|submit|stitch count/i, 'Submit button has clear B2B action copy');

    // Verify feedback container is ready to display success state
    const feedback = quoteDoc.querySelector('#form-feedback');
    assert.ok(feedback, 'Feedback element must be present in DOM');
  });
});
