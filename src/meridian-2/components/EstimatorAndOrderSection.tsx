import React from 'react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Check, Upload } from 'lucide-react';
import {
  calculateDigitizingEstimate,
  calculatePatchEstimate,
  formatCurrency,
  validateQuoteForm,
  type DigitizingPlacement,
  type DigitizingTurnaround,
  type PatchBacking,
  type PatchBorder,
  type PatchStyle,
  type QuoteValidationErrors,
  type ServiceMode,
  type StitchFormat,
} from '../utils/pricing';

export interface SubmittedQuoteRecord {
  id: string;
  submittedAt: string;
  fullName: string;
  email: string;
  company: string;
  serviceMode: ServiceMode;
  specSummary: string;
  formatOrBacking: string;
  estimatedTotal: string;
  artworkFileName?: string;
}

interface EstimatorAndOrderSectionProps {
  mode: ServiceMode;
  onModeChange: (mode: ServiceMode) => void;
  placement: DigitizingPlacement;
  onPlacementChange: (p: DigitizingPlacement) => void;
  patchStyle: PatchStyle;
  onPatchStyleChange: (s: PatchStyle) => void;
}

const QUANTITY_PRESETS = [25, 50, 100, 250, 500, 1000];

export function EstimatorAndOrderSection({
  mode,
  onModeChange,
  placement,
  onPlacementChange,
  patchStyle,
  onPatchStyleChange,
}: EstimatorAndOrderSectionProps) {
  // Digitizing estimator state
  const [turnaround, setTurnaround] = useState<DigitizingTurnaround>('standard-12h');
  const [include3DPuff, setInclude3DPuff] = useState<boolean>(false);
  const [includeSewOutPhoto, setIncludeSewOutPhoto] = useState<boolean>(false);
  const [primaryFormat, setPrimaryFormat] = useState<StitchFormat>('DST');

  // Patch estimator state
  const [widthInches, setWidthInches] = useState<number>(3.5);
  const [heightInches, setHeightInches] = useState<number>(2.5);
  const [quantity, setQuantity] = useState<number>(100);
  const [backing, setBacking] = useState<PatchBacking>('heat-seal');
  const [border, setBorder] = useState<PatchBorder>('merrowed');

  // Quote Form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [region, setRegion] = useState<'United States' | 'Canada'>('United States');
  const [specSummary, setSpecSummary] = useState('');
  const [formatOrBacking, setFormatOrBacking] = useState('DST + EMB Master');
  const [notes, setNotes] = useState('');
  const [artworkFileName, setArtworkFileName] = useState<string>('');
  const [loadedFlash, setLoadedFlash] = useState<boolean>(false);
  const [errors, setErrors] = useState<QuoteValidationErrors>({});
  const [submittedQuotes, setSubmittedQuotes] = useState<SubmittedQuoteRecord[]>([]);

  const digiEstimate = calculateDigitizingEstimate({
    placement,
    turnaround,
    include3DPuff,
    includeSewOutPhoto,
    primaryFormat,
  });

  const patchEstimate = calculatePatchEstimate({
    style: patchStyle,
    widthInches,
    heightInches,
    quantity,
    backing,
    border,
  });

  const handleLoadIntoForm = () => {
    if (mode === 'digitizing') {
      setSpecSummary(digiEstimate.summaryLine);
      setFormatOrBacking(`${primaryFormat} + Wilcom EMB`);
    } else {
      setSpecSummary(patchEstimate.summaryLine);
      setFormatOrBacking(
        backing === 'heat-seal'
          ? 'Heat-Seal Iron-On'
          : backing === 'velcro'
            ? 'Hook & Loop Velcro'
            : backing === 'peel-stick'
              ? '3M Peel & Stick'
              : 'Plain Sew-On'
      );
    }
    setErrors((prev) => ({ ...prev, specSummary: undefined }));
    setLoadedFlash(true);
    window.setTimeout(() => setLoadedFlash(false), 1800);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const kb = Math.max(1, Math.round(file.size / 1024));
      setArtworkFileName(`${file.name} (${kb} KB)`);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateQuoteForm({
      fullName,
      email,
      company,
      serviceMode: mode,
      specSummary,
      formatOrBacking,
      notes,
      artworkFileName,
    });

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setErrors({});
    const quoteNumber = 4820 + submittedQuotes.length + 1;
    const estimatedTotal =
      mode === 'digitizing'
        ? formatCurrency(digiEstimate.totalPrice)
        : formatCurrency(patchEstimate.totalPrice);

    const newRecord: SubmittedQuoteRecord = {
      id: `MS-${quoteNumber}`,
      submittedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      fullName: fullName.trim(),
      email: email.trim(),
      company: company.trim() ? `${company.trim()} (${region})` : `Independent Order (${region})`,
      serviceMode: mode,
      specSummary: specSummary.trim(),
      formatOrBacking: formatOrBacking.trim(),
      estimatedTotal,
      artworkFileName: artworkFileName || undefined,
    };

    setSubmittedQuotes((prev) => [newRecord, ...prev]);
    setNotes('');
    setArtworkFileName('');
  };

  return (
    <section id="estimator" className="py-16 lg:py-24 bg-white border-b border-[#0F233F]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold text-[#B22234] mb-2">Interactive Pricing &amp; Order Desk</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1B2D] [text-wrap:balance]">
            Calculate production cost and submit your artwork specs.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 6 Cols: Interactive Live Estimator */}
          <div className="lg:col-span-6 bg-[#F6F7F9] border border-[#0F233F]/12 rounded-lg p-6 sm:p-8 space-y-6">
            {/* Mode Toggle */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div
                role="tablist"
                aria-label="Select Estimator Mode"
                className="inline-flex items-center gap-1 p-1 bg-[#E2E7F0] rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'digitizing'}
                  onClick={() => onModeChange('digitizing')}
                  className={`px-4 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === 'digitizing'
                      ? 'bg-[#0F233F] text-white shadow-xs'
                      : 'text-[#425166] hover:text-[#0F1B2D]'
                  }`}
                >
                  Embroidery Digitizing
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'patches'}
                  onClick={() => onModeChange('patches')}
                  className={`px-4 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === 'patches'
                      ? 'bg-[#0F233F] text-white shadow-xs'
                      : 'text-[#425166] hover:text-[#0F1B2D]'
                  }`}
                >
                  Custom Patches
                </button>
              </div>

              <span className="font-mono text-xs text-[#425166]">
                {mode === 'digitizing' ? `${digiEstimate.turnaroundHours}h delivery` : patchEstimate.productionDays}
              </span>
            </div>

            {mode === 'digitizing' ? (
              <div className="space-y-5">
                <div>
                  <label htmlFor="digi-placement" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                    Garment Placement / Complexity Tier
                  </label>
                  <select
                    id="digi-placement"
                    value={placement}
                    onChange={(e) => onPlacementChange(e.target.value as DigitizingPlacement)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  >
                    <option value="left-chest-cap">Left Chest / Cap Front (up to 4.5&quot;) — $18</option>
                    <option value="mid-crest">Sleeve / Mid-Crest (4.5&quot; – 7&quot;) — $32</option>
                    <option value="jacket-back">Full Jacket Back (up to 13&quot;) — $58</option>
                    <option value="vector-art">Vector Art Redraw &amp; Separation — $22</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="digi-format" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Primary Machine Format
                    </label>
                    <select
                      id="digi-format"
                      value={primaryFormat}
                      onChange={(e) => setPrimaryFormat(e.target.value as StitchFormat)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                    >
                      <option value="DST">Tajima (.DST + .EMB)</option>
                      <option value="PES">Brother / Babylock (.PES + .EMB)</option>
                      <option value="EXP">Melco / Bernina (.EXP + .EMB)</option>
                      <option value="EMB">Wilcom Native (.EMB)</option>
                      <option value="VP3">Husqvarna Viking (.VP3)</option>
                      <option value="JEF">Janome (.JEF)</option>
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#0F1B2D] mb-2">Turnaround Speed</span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTurnaround('standard-12h')}
                        className={`py-2.5 px-3 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                          turnaround === 'standard-12h'
                            ? 'bg-[#0F233F] text-white border-[#0F233F]'
                            : 'bg-white text-[#0F1B2D] border-[#0F233F]/15'
                        }`}
                      >
                        12h Standard
                      </button>
                      <button
                        type="button"
                        onClick={() => setTurnaround('rush-4h')}
                        className={`py-2.5 px-3 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                          turnaround === 'rush-4h'
                            ? 'bg-[#B22234] text-white border-[#B22234]'
                            : 'bg-white text-[#0F1B2D] border-[#0F233F]/15'
                        }`}
                      >
                        4h Rush (+$12)
                      </button>
                    </div>
                  </div>
                </div>

                {placement !== 'vector-art' && (
                  <div className="space-y-2.5 pt-2">
                    <label className="flex items-center gap-3 text-sm text-[#0F1B2D] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={include3DPuff}
                        onChange={(e) => setInclude3DPuff(e.target.checked)}
                        className="w-4 h-4 accent-[#B22234]"
                      />
                      <span>Add 3D Puff EVA foam stitch profile (+$10)</span>
                    </label>
                    <label className="flex items-center gap-3 text-sm text-[#0F1B2D] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSewOutPhoto}
                        onChange={(e) => setIncludeSewOutPhoto(e.target.checked)}
                        className="w-4 h-4 accent-[#B22234]"
                      />
                      <span>Include physical machine sew-out verification photo (+$8)</span>
                    </label>
                  </div>
                )}

                {/* Live Result Ledger */}
                <div className="pt-5 border-t border-[#0F233F]/12 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-[#425166]">Estimated Range</span>
                    <span className="font-mono text-xs text-[#0F1B2D] tabular-nums">
                      {digiEstimate.estimatedStitchRange}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium text-[#0F1B2D]">Flat Digitizing Total</span>
                    <span
                      data-testid="estimator-total-price"
                      className="font-display text-3xl font-bold text-[#0F233F] tabular-nums"
                    >
                      {formatCurrency(digiEstimate.totalPrice)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="patch-style" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Patch Construction
                    </label>
                    <select
                      id="patch-style"
                      value={patchStyle}
                      onChange={(e) => onPatchStyleChange(e.target.value as PatchStyle)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                    >
                      <option value="embroidered">Embroidered Twill</option>
                      <option value="woven">High-Density Woven</option>
                      <option value="pvc">Molded 3D PVC</option>
                      <option value="chenille">Varsity Chenille</option>
                      <option value="sublimated">Dye-Sublimated</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="patch-backing" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Backing Attachment
                    </label>
                    <select
                      id="patch-backing"
                      value={backing}
                      onChange={(e) => setBacking(e.target.value as PatchBacking)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                    >
                      <option value="sew-on">Plain Sew-On (Included)</option>
                      <option value="heat-seal">Heat-Seal Iron-On (+$0.25/pc)</option>
                      <option value="peel-stick">3M Peel &amp; Stick (+$0.30/pc)</option>
                      <option value="velcro">Hook &amp; Loop Velcro (+$0.65/pc)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="patch-width" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Width (in)
                    </label>
                    <input
                      id="patch-width"
                      type="number"
                      min={1}
                      max={14}
                      step={0.25}
                      value={widthInches}
                      onChange={(e) => setWidthInches(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D]"
                    />
                  </div>
                  <div>
                    <label htmlFor="patch-height" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Height (in)
                    </label>
                    <input
                      id="patch-height"
                      type="number"
                      min={1}
                      max={14}
                      step={0.25}
                      value={heightInches}
                      onChange={(e) => setHeightInches(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label htmlFor="patch-border" className="block text-xs font-medium text-[#0F1B2D] mb-2">
                      Edge Finish
                    </label>
                    <select
                      id="patch-border"
                      disabled={patchStyle === 'pvc'}
                      value={border}
                      onChange={(e) => setBorder(e.target.value as PatchBorder)}
                      className="w-full px-3.5 py-2 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] disabled:opacity-50"
                    >
                      <option value="merrowed">Merrowed</option>
                      <option value="laser-cut">Laser Hot-Cut</option>
                      <option value="satin-edge">Satin Stitch</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#0F1B2D] mb-2">
                    Production Quantity (units)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {QUANTITY_PRESETS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuantity(q)}
                        className={`px-3 py-1.5 font-mono text-xs rounded border transition-colors cursor-pointer tabular-nums ${
                          quantity === q
                            ? 'bg-[#0F233F] text-white border-[#0F233F]'
                            : 'bg-white text-[#0F1B2D] border-[#0F233F]/15 hover:border-[#0F233F]/40'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Patch Breakdown */}
                <div className="pt-5 border-t border-[#0F233F]/12 space-y-2">
                  <div className="flex items-baseline justify-between text-xs text-[#425166]">
                    <span>Effective Avg Size ((W + H) / 2)</span>
                    <span className="font-mono text-[#0F1B2D] tabular-nums">
                      {patchEstimate.effectiveSizeInches}&quot;
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-xs text-[#425166]">
                    <span>Unit Price (incl. backing &amp; border)</span>
                    <span
                      data-testid="estimator-unit-price"
                      className="font-mono text-[#0F1B2D] tabular-nums"
                    >
                      {formatCurrency(patchEstimate.effectiveUnitPrice)} / pc
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-xs text-[#425166]">
                    <span>Digitizing / Mold Setup</span>
                    <span className="font-mono text-[#0F1B2D] tabular-nums">
                      {patchEstimate.setupWaived ? 'Waived ($0 at 100+ pcs)' : formatCurrency(patchEstimate.setupFee)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between pt-2">
                    <span className="text-sm font-medium text-[#0F1B2D]">Estimated Batch Total</span>
                    <span
                      data-testid="estimator-total-price"
                      className="font-display text-3xl font-bold text-[#0F233F] tabular-nums"
                    >
                      {formatCurrency(patchEstimate.totalPrice)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLoadIntoForm}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-white bg-[#0F233F] hover:bg-[#19365E] rounded-md transition-colors cursor-pointer"
            >
              {loadedFlash ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Loaded Into Order Form</span>
                </>
              ) : (
                <>
                  <span>Load Specs Into Order Form</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>

          {/* Right 6 Cols: Validated Quote & Artwork Order Form */}
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleSubmit}
              noValidate
              className="bg-[#F6F7F9] border border-[#0F233F]/12 rounded-lg p-6 sm:p-8 space-y-5"
            >
              <div className="border-b border-[#0F233F]/12 pb-4">
                <h3 className="font-display text-xl font-bold text-[#0F1B2D]">
                  Submit Production Quote or Order
                </h3>
                <p className="text-xs text-[#425166] mt-1">
                  Serving US &amp; Canada shops · USD pricing (CAD invoicing available) · Duties-cleared patch delivery.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="quote-name" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="quote-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Elena Vance"
                    aria-invalid={Boolean(errors.fullName)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  />
                  {errors.fullName && (
                    <p className="text-xs text-[#B22234] mt-1" role="alert">
                      {errors.fullName}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="quote-email" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                    Business Email
                  </label>
                  <input
                    id="quote-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="elena@heartlandapparel.com"
                    aria-invalid={Boolean(errors.email)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  />
                  {errors.email && (
                    <p className="text-xs text-[#B22234] mt-1" role="alert">
                      {errors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="quote-company" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                    Shop or Brand Name
                  </label>
                  <input
                    id="quote-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Heartland Apparel Co."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  />
                </div>

                <div>
                  <label htmlFor="quote-region" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                    Shipping / Region
                  </label>
                  <select
                    id="quote-region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value as 'United States' | 'Canada')}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  >
                    <option value="United States">United States</option>
                    <option value="Canada">Canada</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="quote-format" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                    Target Format / Backing
                  </label>
                  <input
                    id="quote-format"
                    type="text"
                    value={formatOrBacking}
                    onChange={(e) => setFormatOrBacking(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="quote-spec" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                  Dimensions &amp; Project Specification
                </label>
                <input
                  id="quote-spec"
                  type="text"
                  value={specSummary}
                  onChange={(e) => setSpecSummary(e.target.value)}
                  placeholder='e.g. Left chest crest 3.5" wide on cotton pique, or 100x 3" woven patches'
                  aria-invalid={Boolean(errors.specSummary)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                />
                {errors.specSummary && (
                  <p className="text-xs text-[#B22234] mt-1" role="alert">
                    {errors.specSummary}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="quote-notes" className="block text-xs font-medium text-[#0F1B2D] mb-1.5">
                  Fabric Type, Thread Codes &amp; Production Notes
                </label>
                <textarea
                  id="quote-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Specify garment fabric (pique, fleece, structured twill cap), Pantone thread codes, or hoop constraints."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#0F233F]/15 rounded-md text-[#0F1B2D] focus:outline-2 focus:outline-[#0F233F]"
                />
              </div>

              {/* Artwork Upload Field */}
              <div>
                <label
                  htmlFor="artwork-upload"
                  className="flex items-center justify-between gap-4 px-4 py-3 bg-white border border-dashed border-[#0F233F]/25 rounded-md cursor-pointer hover:border-[#B22234] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-4 h-4 text-[#B22234] shrink-0" aria-hidden="true" />
                    <span className="text-xs text-[#425166] truncate">
                      {artworkFileName || 'Attach artwork reference (PNG, JPG, PDF, AI, EPS, DST)'}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#0F233F] shrink-0">Browse</span>
                </label>
                <input
                  id="artwork-upload"
                  type="file"
                  accept=".png,.jpg,.jpeg,.pdf,.ai,.eps,.svg,.dst,.emb,.pes"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#B22234] hover:bg-[#911928] rounded-md transition-colors cursor-pointer"
              >
                Submit Quote Request
              </button>
            </form>

            {/* Submitted Session Quotes Ledger */}
            {submittedQuotes.length > 0 && (
              <div
                data-testid="submitted-quotes-ledger"
                className="bg-[#F6F7F9] border border-[#0F233F]/15 rounded-lg p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-base font-bold text-[#0F1B2D]">
                    Confirmed Quote Requests ({submittedQuotes.length})
                  </h4>
                  <span className="text-xs font-medium text-[#B22234]">Production Queue Active</span>
                </div>

                <div className="divide-y divide-[#0F233F]/12">
                  {submittedQuotes.map((q) => (
                    <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-xs font-semibold text-[#0F233F]">
                          {q.id} · {q.company}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#B22234] tabular-nums">
                          Est. {q.estimatedTotal}
                        </span>
                      </div>
                      <p className="text-xs text-[#0F1B2D]">{q.specSummary}</p>
                      <p className="text-[11px] text-[#425166]">
                        {q.fullName} ({q.email}) · {q.formatOrBacking} · Logged {q.submittedAt}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

