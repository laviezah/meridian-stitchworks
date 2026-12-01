import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SERVICES_LIST, type ServiceItem } from '../data/catalog';
import { AmericanFlagMark } from './AmericanFlagMark';

interface ServicesSectionProps {
  onSelectService: (service: ServiceItem) => void;
}

const PRICING_MODELS = [
  {
    tier: 'Logo & Left Chest Digitizing',
    rate: '$18 flat',
    turnaround: '12 hrs standard · 4 hrs rush (+$12)',
    formats: 'DST, PES, EXP, JEF, VP3 + EMB',
  },
  {
    tier: 'Jacket Back & Full Crest',
    rate: '$58 flat',
    turnaround: '12–24 hrs · Free resize & edits',
    formats: 'All industrial & home formats + PDF run sheet',
  },
  {
    tier: 'File Conversion & Vector Redraw',
    rate: '$22 flat',
    turnaround: '2–6 hrs · Manual pen-tool redraw',
    formats: 'Accepts JPG, PNG, PDF, Sketch → AI, EPS, SVG, DST',
  },
  {
    tier: 'Custom Patch Manufacturing',
    rate: 'From $1.39 / pc',
    turnaround: '6–14 business days · Free digital sew-out',
    formats: '25 pc min · Setup waived at 100+ twill/woven pcs',
  },
];

export function ServicesSection({ onSelectService }: ServicesSectionProps) {
  return (
    <section id="services" className="py-16 lg:py-24 bg-[#F6F7F9] border-b border-[#0F233F]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#B22234] mb-2">Services &amp; Pricing Architecture</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1B2D] [text-wrap:balance]">
              Four American production disciplines under one roof.
            </h2>
          </div>
          <p className="text-sm sm:text-base text-[#425166] max-w-md leading-relaxed">
            Honest flat-rate digitizing and tiered patch manufacturing with zero hidden stitch-count
            penalties on standard left-chest or cap placements.
          </p>
        </div>

        {/* Asymmetric Editorial Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-10">
          {SERVICES_LIST.map((service, idx) => {
            const isFeaturedSpan = idx === 0 || idx === 3;
            return (
              <article
                key={service.index}
                className={`${
                  isFeaturedSpan ? 'lg:col-span-7' : 'lg:col-span-5'
                } bg-white border border-[#0F233F]/12 rounded-lg p-7 sm:p-8 flex flex-col justify-between`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-4 mb-4">
                    <span className="font-mono text-xs font-semibold text-[#B22234] tabular-nums">
                      {service.index}.
                    </span>
                    <span className="text-xs text-[#425166]">{service.meta}</span>
                  </div>

                  <h3 className="font-display text-2xl sm:text-[1.65rem] font-bold text-[#0F1B2D] tracking-tight mb-3">
                    {service.title}
                  </h3>

                  <p className="text-sm sm:text-base text-[#425166] leading-relaxed mb-6">
                    {service.description}
                  </p>
                </div>

                <div className="pt-5 border-t border-[#0F233F]/10 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
                  <ul className="space-y-1.5 text-xs sm:text-sm text-[#0F1B2D]/90">
                    {service.deliverables.map((line) => (
                      <li key={line} className="flex items-baseline gap-2">
                        <span className="text-[#B22234] font-mono text-xs" aria-hidden="true">
                          —
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => onSelectService(service)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F233F] bg-[#ECEFF4] hover:bg-[#B22234] hover:text-white rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-end cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B22234]"
                  >
                    <span>{service.actionLabel}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Domestic Work Commitment with Embroidered American Flag Emblem */}
        <div
          data-testid="domestic-work-pledge"
          className="bg-white border border-[#0F233F]/12 rounded-lg p-7 sm:p-8 mb-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
        >
          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-start gap-4">
            <div className="p-3 bg-[#0F233F] rounded-md border border-[#0F233F] shadow-xs">
              <AmericanFlagMark
                stitched
                decorative={false}
                className="w-40 sm:w-44 h-auto rounded-[2px]"
              />
            </div>
            <p className="font-mono text-xs text-[#425166]">
              US Flag Spec · 3.50&quot; × 1.85&quot; · Satin Stars &amp; Merrowed Twill
            </p>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#B22234] mb-1.5">
                Our First Commitment · Paving the Way for Domestic Work
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#0F1B2D] tracking-tight [text-wrap:balance]">
                Strong American apparel shops keep skilled work at home.
              </h3>
            </div>
            <p className="text-sm sm:text-base text-[#425166] leading-relaxed">
              Making America great again starts with putting real tools and reliable margin back in
              the hands of domestic print shops, uniform outfitters, and working trades. When local
              machines run break-free files and domestic blanks ship on time, shops win contracts back
              from overseas wholesalers.
            </p>
            <div className="pt-3 border-t border-[#0F233F]/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-semibold text-[#0F1B2D]">US-Calibrated Files</p>
                <p className="text-[#425166] mt-0.5">Tuned for American fleece, duck canvas, and cap crowns</p>
              </div>
              <div>
                <p className="font-semibold text-[#0F1B2D]">Zero Auto-Trace Garbage</p>
                <p className="text-[#425166] mt-0.5">Manual underlay &amp; pull comp saves machine operator hours</p>
              </div>
              <div>
                <p className="font-semibold text-[#0F1B2D]">Shop-Direct Margin</p>
                <p className="text-[#425166] mt-0.5">Transparent USD rate card with duties-cleared North America shipping</p>
              </div>
            </div>
          </div>
        </div>

        {/* Pricing Models, Turnaround & Accepted Formats Ledger */}
        <div className="bg-white border border-[#0F233F]/12 rounded-lg overflow-hidden">
          <div className="px-6 sm:px-8 py-5 bg-[#0F233F] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold tracking-tight text-white">
              Published Rate Card &amp; Turnaround Schedule (USD)
            </h3>
            <p className="text-xs text-[#D5DCE6]">
              Free US &amp; Canada shipping on patches · Accepts PNG, JPG, PDF, AI, EPS, SVG, DST, EMB
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#0F233F]/10">
            {PRICING_MODELS.map((item) => (
              <div key={item.tier} className="p-6 space-y-2">
                <p className="text-xs font-medium text-[#425166]">{item.tier}</p>
                <p className="font-mono text-xl font-semibold text-[#B22234] tabular-nums">
                  {item.rate}
                </p>
                <p className="text-xs text-[#0F1B2D]">{item.turnaround}</p>
                <p className="font-mono text-[11px] text-[#425166] pt-1">{item.formats}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

