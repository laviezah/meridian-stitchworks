import React from 'react';
import { ArrowRight } from 'lucide-react';
import { HeroFlag3D } from './HeroFlag3D';

interface HeroProps {
  onStartOrder: () => void;
}

const BENCHMARKS = [
  { metric: '100% Manual', label: 'US-calibrated stitch paths — zero outsourced auto-trace' },
  { metric: '4–12 hrs', label: 'Same-day digitizing turnaround with DST & native EMB' },
  { metric: '25 pcs', label: 'Custom patch minimums across twill, 3D PVC & chenille' },
  { metric: 'Free Edits', label: 'Unlimited resizing & stitch adjustments before sew-out' },
];

export function Hero({ onStartOrder }: HeroProps) {
  return (
    <section id="top" className="bg-[#0F233F] text-white border-b border-[#0A182B]">
      {/* Upper Split: Left Editorial Copy over Solid Navy + Right Half Waving Full-Bleed Flag Background */}
      <div className="relative overflow-hidden">
        {/* Background 3D Waving Flag (full-bleed right half on desktop, full background behind scrim on mobile) */}
        <div className="absolute inset-0 lg:left-[43%] pointer-events-none select-none z-0">
          <HeroFlag3D />
        </div>

        {/* Mobile Scrim for legible copy over full-width waving flag */}
        <div
          aria-hidden="true"
          className="lg:hidden absolute inset-0 bg-gradient-to-b from-[#0F233F]/90 via-[#0F233F]/74 to-[#0F233F]/94 pointer-events-none z-[1]"
        />

        {/* Desktop Smooth Horizontal Feather from Navy Copy Column into Vivid Waving Flag */}
        <div
          aria-hidden="true"
          className="hidden lg:block absolute inset-y-0 left-0 w-[63%] bg-[linear-gradient(90deg,#0F233F_0%,#0F233F_75%,rgba(15,35,63,0.78)_86%,rgba(15,35,63,0.28)_95%,transparent_100%)] pointer-events-none z-[1]"
        />

        {/* Subtle Bottom Edge Blend into Benchmark Strip */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-14 bg-gradient-to-t from-[#0F233F] via-[#0F233F]/45 to-transparent pointer-events-none z-[1]"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-10 pt-12 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Editorial Statement */}
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium text-[#F2BDC4] mb-4">
                  American Craft Digitizing · Made-in-USA Patch Standards
                </p>

                <h1 className="font-display text-[clamp(2.35rem,4.3vw,3.9rem)] font-bold leading-[1.04] tracking-tight text-white [text-wrap:balance] mb-6">
                  American-engineered embroidery and patches built to work.
                </h1>

                <p className="text-base sm:text-lg leading-relaxed text-[#D5DCE6] max-w-xl mb-8">
                  No flimsy imported blanks or sloppy auto-digitized shortcuts. We manually engineer
                  every stitch path, 3D puff cap crown, and heavy merrowed patch so working-class
                  apparel shops, campaigns, and domestic brands run at full speed.
                </p>

                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    onClick={onStartOrder}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#B22234] hover:bg-[#911928] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <span>Price &amp; Start Order</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <a
                    href="#archive"
                    className="inline-flex items-center py-2.5 text-sm font-medium text-white hover:text-[#F2BDC4] border-b border-white/35 hover:border-[#B22234] transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    Inspect Stitch Archive
                  </a>
                </div>
              </div>

              <div className="pt-8 mt-8 border-t border-white/15 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-[#C4CEDC]">
                <span>Tajima DST · Wilcom EMB · Barudan U01 · Brother PES</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>US &amp; Canada Production Desk (EST–PST)</span>
              </div>
            </div>

            {/* Right Half kept open so the full-bleed background flag waves across the hero unobstructed */}
            <div className="hidden lg:block lg:col-span-6 min-h-[380px]" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Full-Width 4-Column Benchmark Strip below the hero split */}
      <div className="max-w-7xl mx-auto px-6 lg:px-10 pb-12 lg:pb-16">
        <div className="pt-8 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {BENCHMARKS.map((item) => (
            <div key={item.metric} className="space-y-1.5">
              <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums">
                {item.metric}
              </div>
              <p className="text-sm leading-snug text-[#D5DCE6]">{item.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

