import React from 'react';
import { MACHINE_FORMATS, PRODUCTION_TESTIMONIALS } from '../data/catalog';

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function SpecsAndProofSection() {
  return (
    <section id="specifications" className="py-16 lg:py-24 bg-[#F6F7F9] border-b border-[#0F233F]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10 space-y-16">
        {/* Machine Compatibility Matrix */}
        <div>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#B22234] mb-2">
                Machine &amp; Format Compatibility
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1B2D] [text-wrap:balance]">
                Clean stitch formats for industrial and studio hoops.
              </h2>
            </div>
            <p className="text-sm text-[#425166] max-w-md">
              Every digitizing order ships with your requested machine format alongside editable
              source masters and a color-stop PDF worksheet.
            </p>
          </div>

          <div className="bg-white border border-[#0F233F]/12 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-[#0F233F] text-white text-xs font-medium">
                  <th className="py-3.5 px-6">Format</th>
                  <th className="py-3.5 px-6">Machine Ecosystem</th>
                  <th className="py-3.5 px-6">Standard</th>
                  <th className="py-3.5 px-6">Production Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F233F]/10 text-sm">
                {MACHINE_FORMATS.map((row) => (
                  <tr key={row.format} className="hover:bg-[#F6F7F9] transition-colors">
                    <td className="py-4 px-6 font-mono font-semibold text-[#B22234] whitespace-nowrap">
                      {row.format}
                    </td>
                    <td className="py-4 px-6 font-medium text-[#0F1B2D]">{row.platform}</td>
                    <td className="py-4 px-6 text-[#425166]">{row.compatibility}</td>
                    <td className="py-4 px-6 text-[#425166]">{row.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Client Testimonials & Verified Production Outcomes */}
        <div id="testimonials">
          <div className="max-w-2xl mb-8">
            <p className="text-xs font-semibold text-[#B22234] mb-2">Client Testimonials</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1B2D]">
              Verified outcomes from commercial embroidery shops.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {PRODUCTION_TESTIMONIALS.map((item) => (
              <figure
                key={item.author}
                className="bg-white border border-[#0F233F]/12 rounded-lg p-7 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="space-y-4">
                  <p className="font-mono text-xs font-semibold text-[#B22234]">{item.metric}</p>
                  <blockquote className="text-base sm:text-lg leading-relaxed text-[#0F1B2D]">
                    &ldquo;{item.quote}&rdquo;
                  </blockquote>
                </div>

                <figcaption className="pt-5 border-t border-[#0F233F]/10 flex items-center gap-3.5">
                  <div
                    aria-hidden="true"
                    className="w-10 h-10 rounded-full bg-[#0F233F] text-white flex items-center justify-center font-display text-sm font-bold shrink-0"
                  >
                    {getInitials(item.author)}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#0F1B2D]">{item.author}</div>
                    <div className="text-xs text-[#425166]">
                      {item.role} · {item.company}
                    </div>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

