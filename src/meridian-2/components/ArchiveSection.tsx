import React from 'react';
import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ARCHIVE_WORKS, type ArchiveCategory, type ArchiveWorkItem } from '../data/catalog';

interface ArchiveSectionProps {
  onInspectWork: (work: ArchiveWorkItem) => void;
}

const FILTER_TABS: Array<{ id: ArchiveCategory; label: string }> = [
  { id: 'all', label: 'All Work' },
  { id: '3d-puff', label: '3D Puff' },
  { id: 'left-chest', label: 'Left Chest' },
  { id: 'patches', label: 'Custom Patches' },
  { id: 'chenille', label: 'Chenille & Varsity' },
];

export function ArchiveSection({ onInspectWork }: ArchiveSectionProps) {
  const [activeCategory, setActiveCategory] = useState<ArchiveCategory>('all');

  const visibleWorks =
    activeCategory === 'all'
      ? ARCHIVE_WORKS
      : ARCHIVE_WORKS.filter((item) => item.category === activeCategory);

  return (
    <section id="archive" className="py-16 lg:py-24 bg-[#F6F7F9] border-b border-[#0F233F]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#B22234] mb-2">Portfolio &amp; Sew-Out Archive</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1B2D] [text-wrap:balance]">
              Macro sew-outs inspected under studio light.
            </h2>
          </div>

          {/* Interactive Filter Tabs (Segmented Control) */}
          <div
            role="tablist"
            aria-label="Filter portfolio by embroidery category"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E7F0] rounded-lg self-start lg:self-end"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#0F233F] text-white shadow-xs'
                      : 'text-[#425166] hover:text-[#0F1B2D]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Portfolio Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8" data-testid="archive-grid">
          {visibleWorks.map((work) => (
            <article
              key={work.id}
              className="group bg-white border border-[#0F233F]/12 rounded-lg overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div>
                <div className="aspect-[4/3] w-full bg-[#ECEFF4] overflow-hidden border-b border-[#0F233F]/10">
                  <img
                    src={work.imageSrc}
                    alt={work.imageAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>

                <div className="p-6 sm:p-7">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#425166] mb-2.5">
                    <span className="font-semibold text-[#B22234]">{work.categoryLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{work.stitchCount}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{work.dimensions}</span>
                  </div>

                  <h3 className="font-display text-2xl font-bold text-[#0F1B2D] tracking-tight mb-2.5">
                    {work.title}
                  </h3>

                  <p className="text-sm text-[#425166] leading-relaxed">{work.summary}</p>
                </div>
              </div>

              <div className="px-6 sm:px-7 pb-6 pt-4 border-t border-[#0F233F]/8 flex items-center justify-between gap-4">
                <span className="text-xs text-[#425166] truncate">{work.substrate}</span>

                <button
                  type="button"
                  onClick={() => onInspectWork(work)}
                  aria-label={`Inspect stitch sheet for ${work.title}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F233F] hover:text-[#B22234] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B22234]"
                >
                  <span>Inspect Stitch Sheet</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

