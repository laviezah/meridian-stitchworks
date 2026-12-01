export type ServiceMode = 'digitizing' | 'patches';

export type DigitizingPlacement = 'left-chest-cap' | 'mid-crest' | 'jacket-back' | 'vector-art';
export type DigitizingTurnaround = 'standard-12h' | 'rush-4h';
export type StitchFormat = 'DST' | 'PES' | 'EMB' | 'EXP' | 'VP3' | 'JEF';

export type PatchStyle = 'embroidered' | 'woven' | 'pvc' | 'chenille' | 'sublimated';
export type PatchBacking = 'sew-on' | 'heat-seal' | 'velcro' | 'peel-stick';
export type PatchBorder = 'merrowed' | 'laser-cut' | 'satin-edge';

export interface DigitizingEstimateInput {
  placement: DigitizingPlacement;
  turnaround: DigitizingTurnaround;
  include3DPuff: boolean;
  includeSewOutPhoto: boolean;
  primaryFormat: StitchFormat;
}

export interface DigitizingEstimateResult {
  basePrice: number;
  rushFee: number;
  puffFee: number;
  sewOutFee: number;
  totalPrice: number;
  estimatedStitchRange: string;
  turnaroundHours: number;
  summaryLine: string;
}

export interface PatchEstimateInput {
  style: PatchStyle;
  widthInches: number;
  heightInches: number;
  quantity: number;
  backing: PatchBacking;
  border: PatchBorder;
}

export interface PatchEstimateResult {
  effectiveSizeInches: number;
  unitPrice: number;
  backingUnitAdder: number;
  borderUnitAdder: number;
  effectiveUnitPrice: number;
  setupFee: number;
  setupWaived: boolean;
  subtotal: number;
  totalPrice: number;
  productionDays: string;
  summaryLine: string;
}

export interface QuoteFormValues {
  fullName: string;
  email: string;
  company: string;
  serviceMode: ServiceMode;
  specSummary: string;
  formatOrBacking: string;
  notes: string;
  artworkFileName?: string;
}

export interface QuoteValidationErrors {
  fullName?: string;
  email?: string;
  specSummary?: string;
}

const DIGITIZING_BASE_RATES: Record<DigitizingPlacement, { price: number; stitches: string; label: string }> = {
  'left-chest-cap': { price: 18, stitches: '4,000 – 12,000 sts', label: 'Left Chest / Cap Front (up to 4.5")' },
  'mid-crest': { price: 32, stitches: '12,000 – 25,000 sts', label: 'Sleeve / Mid-Crest (4.5" – 7")' },
  'jacket-back': { price: 58, stitches: '28,000 – 75,000+ sts', label: 'Full Jacket Back (up to 13")' },
  'vector-art': { price: 22, stitches: 'Clean Vector Paths', label: 'Vector Redraw & Color Separation' },
};

export function calculateDigitizingEstimate(input: DigitizingEstimateInput): DigitizingEstimateResult {
  const tier = DIGITIZING_BASE_RATES[input.placement];
  const basePrice = tier.price;
  const rushFee = input.turnaround === 'rush-4h' ? 12 : 0;
  const puffFee = input.include3DPuff && input.placement !== 'vector-art' ? 10 : 0;
  const sewOutFee = input.includeSewOutPhoto && input.placement !== 'vector-art' ? 8 : 0;
  const totalPrice = basePrice + rushFee + puffFee + sewOutFee;
  const turnaroundHours = input.turnaround === 'rush-4h' ? 4 : 12;

  const extras: string[] = [];
  if (puffFee > 0) extras.push('3D Puff foam density');
  if (sewOutFee > 0) extras.push('Physical sew-out verification');

  const summaryLine = `${tier.label} · ${input.primaryFormat} + EMB source · ${turnaroundHours}h turnaround${
    extras.length > 0 ? ` · ${extras.join(', ')}` : ''
  }`;

  return {
    basePrice,
    rushFee,
    puffFee,
    sewOutFee,
    totalPrice,
    estimatedStitchRange: tier.stitches,
    turnaroundHours,
    summaryLine,
  };
}

const PATCH_BASE_MATRIX: Record<PatchStyle, { baseAt3In: number; setupFee: number; days: string; label: string }> = {
  embroidered: { baseAt3In: 3.15, setupFee: 35, days: '7–9 business days', label: 'Embroidered Twill' },
  woven: { baseAt3In: 3.35, setupFee: 40, days: '8–10 business days', label: 'High-Density Woven' },
  pvc: { baseAt3In: 4.10, setupFee: 75, days: '10–12 business days', label: 'Molded 3D PVC' },
  chenille: { baseAt3In: 5.40, setupFee: 65, days: '10–14 business days', label: 'Varsity Chenille' },
  sublimated: { baseAt3In: 2.85, setupFee: 30, days: '6–8 business days', label: 'Dye-Sublimated' },
};

const BACKING_ADDERS: Record<PatchBacking, { fee: number; label: string }> = {
  'sew-on': { fee: 0, label: 'Plain Sew-On' },
  'heat-seal': { fee: 0.25, label: 'Heat-Seal Iron-On' },
  velcro: { fee: 0.65, label: 'Hook & Loop Velcro' },
  'peel-stick': { fee: 0.30, label: '3M Peel & Stick' },
};

const BORDER_ADDERS: Record<PatchBorder, { fee: number; label: string }> = {
  merrowed: { fee: 0, label: 'Merrowed Overlock' },
  'laser-cut': { fee: 0.20, label: 'Laser Hot-Cut Edge' },
  'satin-edge': { fee: 0.15, label: 'Satin Stitch Border' },
};

export function getVolumeMultiplier(quantity: number): number {
  if (quantity >= 1000) return 0.44;
  if (quantity >= 500) return 0.52;
  if (quantity >= 250) return 0.64;
  if (quantity >= 100) return 0.78;
  if (quantity >= 50) return 0.90;
  return 1.0;
}

export function calculatePatchEstimate(input: PatchEstimateInput): PatchEstimateResult {
  const clampedW = Math.max(1, Math.min(14, Number.isFinite(input.widthInches) ? input.widthInches : 3));
  const clampedH = Math.max(1, Math.min(14, Number.isFinite(input.heightInches) ? input.heightInches : 3));
  const clampedQty = Math.max(25, Math.min(10000, Math.round(Number.isFinite(input.quantity) ? input.quantity : 50)));

  // Standard patch industry average size formula: (Width + Height) / 2
  const effectiveSizeInches = Math.round(((clampedW + clampedH) / 2) * 100) / 100;
  const sizeScale = Math.max(0.75, effectiveSizeInches / 3.0);

  const styleInfo = PATCH_BASE_MATRIX[input.style];
  const volumeMultiplier = getVolumeMultiplier(clampedQty);

  const unitPrice = Math.round(styleInfo.baseAt3In * sizeScale * volumeMultiplier * 100) / 100;
  const backingUnitAdder = BACKING_ADDERS[input.backing].fee;
  const borderUnitAdder = input.style === 'pvc' ? 0 : BORDER_ADDERS[input.border].fee;
  const effectiveUnitPrice = Math.round((unitPrice + backingUnitAdder + borderUnitAdder) * 100) / 100;

  // Mold/setup fee waived at 100+ units for embroidered, woven, and sublimated patches
  const setupWaived = clampedQty >= 100 && input.style !== 'pvc' && input.style !== 'chenille';
  const setupFee = setupWaived ? 0 : styleInfo.setupFee;

  const subtotal = Math.round(effectiveUnitPrice * clampedQty * 100) / 100;
  const totalPrice = Math.round((subtotal + setupFee) * 100) / 100;

  const summaryLine = `${clampedQty}× ${styleInfo.label} (${clampedW}" × ${clampedH}", avg ${effectiveSizeInches}") · ${BACKING_ADDERS[input.backing].label}${
    input.style === 'pvc' ? ' · Molded Channel Edge' : ` · ${BORDER_ADDERS[input.border].label}`
  }`;

  return {
    effectiveSizeInches,
    unitPrice,
    backingUnitAdder,
    borderUnitAdder,
    effectiveUnitPrice,
    setupFee,
    setupWaived,
    subtotal,
    totalPrice,
    productionDays: styleInfo.days,
    summaryLine,
  };
}

export function validateQuoteForm(values: QuoteFormValues): QuoteValidationErrors {
  const errors: QuoteValidationErrors = {};
  const nameTrimmed = values.fullName.trim();
  const emailTrimmed = values.email.trim();
  const specTrimmed = values.specSummary.trim();

  if (nameTrimmed.length < 2) {
    errors.fullName = 'Enter your full name or production contact.';
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(emailTrimmed)) {
    errors.email = 'Enter a valid business or personal email address.';
  }

  if (specTrimmed.length < 4) {
    errors.specSummary = 'Provide dimensions, placement, or load specs from the estimator.';
  }

  return errors;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
