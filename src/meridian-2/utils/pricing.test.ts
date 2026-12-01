import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDigitizingEstimate,
  calculatePatchEstimate,
  getVolumeMultiplier,
  validateQuoteForm,
  formatCurrency,
} from './pricing';

test('calculateDigitizingEstimate computes standard left-chest pricing accurately', () => {
  const res = calculateDigitizingEstimate({
    placement: 'left-chest-cap',
    turnaround: 'standard-12h',
    include3DPuff: false,
    includeSewOutPhoto: false,
    primaryFormat: 'DST',
  });

  assert.equal(res.basePrice, 18);
  assert.equal(res.rushFee, 0);
  assert.equal(res.totalPrice, 18);
  assert.equal(res.turnaroundHours, 12);
  assert.match(res.summaryLine, /DST \+ EMB source/);
});

test('calculateDigitizingEstimate includes rush, 3D puff, and sew-out adders for embroidery placements', () => {
  const res = calculateDigitizingEstimate({
    placement: 'jacket-back',
    turnaround: 'rush-4h',
    include3DPuff: true,
    includeSewOutPhoto: true,
    primaryFormat: 'EMB',
  });

  assert.equal(res.basePrice, 58);
  assert.equal(res.rushFee, 12);
  assert.equal(res.puffFee, 10);
  assert.equal(res.sewOutFee, 8);
  assert.equal(res.totalPrice, 88);
  assert.equal(res.turnaroundHours, 4);
});

test('calculateDigitizingEstimate suppresses embroidery-only options for vector-art mode', () => {
  const res = calculateDigitizingEstimate({
    placement: 'vector-art',
    turnaround: 'standard-12h',
    include3DPuff: true,
    includeSewOutPhoto: true,
    primaryFormat: 'DST',
  });

  assert.equal(res.puffFee, 0);
  assert.equal(res.sewOutFee, 0);
  assert.equal(res.totalPrice, 22);
});

test('calculatePatchEstimate uses (W + H) / 2 industry sizing and waives setup at 100+ embroidered units', () => {
  const res = calculatePatchEstimate({
    style: 'embroidered',
    widthInches: 4,
    heightInches: 2,
    quantity: 100,
    backing: 'heat-seal',
    border: 'merrowed',
  });

  assert.equal(res.effectiveSizeInches, 3);
  assert.equal(res.setupWaived, true);
  assert.equal(res.setupFee, 0);
  // 3.15 * 1.0 * 0.78 = 2.457 -> 2.46 + 0.25 = 2.71
  assert.equal(res.unitPrice, 2.46);
  assert.equal(res.effectiveUnitPrice, 2.71);
  assert.equal(res.totalPrice, 271);
});

test('calculatePatchEstimate retains mold setup fee for PVC patches even at high quantity', () => {
  const res = calculatePatchEstimate({
    style: 'pvc',
    widthInches: 3,
    heightInches: 3,
    quantity: 250,
    backing: 'velcro',
    border: 'laser-cut',
  });

  assert.equal(res.setupWaived, false);
  assert.equal(res.setupFee, 75);
  // PVC ignores border adder
  assert.equal(res.borderUnitAdder, 0);
  assert.equal(res.backingUnitAdder, 0.65);
  assert.ok(res.totalPrice > res.subtotal);
});

test('getVolumeMultiplier returns decreasing multipliers across quantity brackets', () => {
  assert.equal(getVolumeMultiplier(25), 1.0);
  assert.equal(getVolumeMultiplier(50), 0.9);
  assert.equal(getVolumeMultiplier(100), 0.78);
  assert.equal(getVolumeMultiplier(250), 0.64);
  assert.equal(getVolumeMultiplier(500), 0.52);
  assert.equal(getVolumeMultiplier(1000), 0.44);
});

test('validateQuoteForm catches missing name, invalid email, and short spec summary', () => {
  const errors = validateQuoteForm({
    fullName: 'A',
    email: 'not-an-email',
    company: '',
    serviceMode: 'digitizing',
    specSummary: 'hi',
    formatOrBacking: 'DST',
    notes: '',
  });

  assert.ok(errors.fullName);
  assert.ok(errors.email);
  assert.ok(errors.specSummary);

  const valid = validateQuoteForm({
    fullName: 'Elena Vance',
    email: 'elena@northstarapparel.com',
    company: 'Northstar Apparel',
    serviceMode: 'patches',
    specSummary: '100x Embroidered Twill 3.5" x 2.5" Heat-Seal',
    formatOrBacking: 'Heat-Seal Iron-On',
    notes: 'Pantone 282C navy border',
  });

  assert.deepEqual(valid, {});
});

test('formatCurrency formats whole dollars cleanly and cents to 2 decimals', () => {
  assert.equal(formatCurrency(18), '$18');
  assert.equal(formatCurrency(271.5), '$271.50');
});
