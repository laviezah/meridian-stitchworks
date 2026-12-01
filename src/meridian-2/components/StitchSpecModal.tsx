import React from 'react';
import { useEffect, useState } from 'react';
import { X, ArrowRight } from 'lucide-react';
import type { ArchiveWorkItem } from '../data/catalog';

interface StitchSpecModalProps {
  work: ArchiveWorkItem | null;
  onClose: () => void;
  onUsePreset: (work: ArchiveWorkItem) => void;
}

export function StitchSpecModal({ work, onClose, onUsePreset }: StitchSpecModalProps) {
  const [viewMode, setViewMode] = useState<'photo' | 'blueprint'>('photo');

  useEffect(() => {
    setViewMode('photo');
  }, [work]);

  useEffect(() => {
    if (!work) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [work, onClose]);

  if (!work) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stitch-spec-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#0F233F]/65"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#F6F7F9] border border-[#0F233F]/15 rounded-lg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-[#0F233F] text-white border-b border-white/10">
          <div className="min-w-0">
            <p className="text-xs text-[#D5DCE6]">
              {work.categoryLabel} · {work.stitchCount}
            </p>
            <h3
              id="stitch-spec-title"
              className="font-display text-xl font-bold uppercase tracking-tight text-white truncate"
            >
              {work.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stitch specification sheet"
            className="inline-flex items-center justify-center w-9 h-9 rounded-md text-[#D5DCE6] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Visual / Blueprint Switcher */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center gap-1 p-1 bg-[#E2E7F0] rounded-md w-fit">
              <button
                type="button"
                onClick={() => setViewMode('photo')}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  viewMode === 'photo'
                    ? 'bg-[#0F233F] text-white shadow-xs'
                    : 'text-[#425166] hover:text-[#0F1B2D]'
                }`}
              >
                Macro Sew-Out
              </button>
              <button
                type="button"
                onClick={() => setViewMode('blueprint')}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  viewMode === 'blueprint'
                    ? 'bg-[#0F233F] text-white shadow-xs'
                    : 'text-[#425166] hover:text-[#0F1B2D]'
                }`}
              >
                Stitch Path Blueprint
              </button>
            </div>

            <div className="relative aspect-[4/3] rounded-lg overflow-hidden border border-[#0F233F]/15 bg-[#0F233F]">
              <img
                src={work.imageSrc}
                alt={work.imageAlt}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover transition-opacity duration-200 ${
                  viewMode === 'blueprint' ? 'opacity-20 grayscale' : 'opacity-100'
                }`}
              />

              {viewMode === 'blueprint' && (
                <svg
                  viewBox="0 0 400 300"
                  className="absolute inset-0 w-full h-full"
                  aria-label="Digitized underlay and stitch vector blueprint"
                >
                  {/* Technical hoop grid */}
                  <defs>
                    <pattern id="hoopGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                      <path
                        d="M 20 0 L 0 0 0 20"
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="0.6"
                      />
                    </pattern>
                  </defs>
                  <rect width="400" height="300" fill="url(#hoopGrid)" />

                  {/* Hoop Registration Crosshair */}
                  <line x1="200" y1="20" x2="200" y2="280" stroke="rgba(178,34,52,0.7)" strokeDasharray="4 4" strokeWidth="1.2" />
                  <line x1="40" y1="150" x2="360" y2="150" stroke="rgba(178,34,52,0.7)" strokeDasharray="4 4" strokeWidth="1.2" />

                  {/* Underlay Zigzag Path */}
                  <path
                    d="M 110 95 L 290 95 L 275 190 L 200 245 L 125 190 Z"
                    fill="none"
                    stroke="#93C5FD"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                  />

                  {/* Satin Stitch Vector Ribs */}
                  <g stroke="#FFFFFF" strokeWidth="1.4" opacity="0.95">
                    <circle cx="200" cy="150" r="56" fill="none" strokeWidth="10" strokeDasharray="2 3" />
                    <path d="M 155 150 L 245 150 M 200 105 L 200 195" stroke="#E04F5F" strokeWidth="2.2" />
                  </g>

                  {/* Entry / Exit Trim Nodes */}
                  <circle cx="200" cy="94" r="4" fill="#FFFFFF" />
                  <circle cx="200" cy="245" r="4" fill="#B22234" />
                  <text x="16" y="24" fill="#F6F7F9" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                    DENSITY: {work.density} | PULL COMP: {work.pullComp}
                  </text>
                  <text x="16" y="284" fill="#D5DCE6" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
                    WHITE: START LOCK · CRIMSON: TRIM STOP · DASHED: {work.underlay.toUpperCase()}
                  </text>
                </svg>
              )}
            </div>
          </div>

          {/* Right Technical Specifications */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <p className="text-sm text-[#425166] leading-relaxed">{work.summary}</p>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 pt-4 border-t border-[#0F233F]/12 text-xs">
                <div>
                  <dt className="text-[#425166]">Dimensions</dt>
                  <dd className="font-mono font-medium text-[#0F1B2D] mt-0.5 tabular-nums">
                    {work.dimensions}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#425166]">Stitch Density</dt>
                  <dd className="font-mono font-medium text-[#0F1B2D] mt-0.5">{work.density}</dd>
                </div>
                <div>
                  <dt className="text-[#425166]">Pull Compensation</dt>
                  <dd className="font-mono font-medium text-[#0F1B2D] mt-0.5">{work.pullComp}</dd>
                </div>
                <div>
                  <dt className="text-[#425166]">Needle Gauge</dt>
                  <dd className="font-mono font-medium text-[#0F1B2D] mt-0.5">{work.needleGauge}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#425166]">Underlay Architecture</dt>
                  <dd className="font-medium text-[#0F1B2D] mt-0.5">{work.underlay}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#425166]">Delivered Formats</dt>
                  <dd className="font-mono font-medium text-[#0F1B2D] mt-0.5">
                    {work.formats.join(' · ')}
                  </dd>
                </div>
              </dl>

              {/* Thread Swatches */}
              <div className="pt-4 border-t border-[#0F233F]/12">
                <p className="text-xs font-medium text-[#425166] mb-2.5">Thread &amp; Pantone Spec</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {work.palette.map((swatch) => (
                    <div
                      key={swatch.code}
                      className="flex items-center gap-2.5 bg-white border border-[#0F233F]/12 rounded px-3 py-2"
                    >
                      <span
                        className="w-4 h-4 rounded-sm border border-[#0F233F]/20 shrink-0"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#0F1B2D] truncate">{swatch.name}</p>
                        <p className="font-mono text-[11px] text-[#425166] truncate">
                          {swatch.code}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#0F233F]/12 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#425166] hover:text-[#0F1B2D] transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => onUsePreset(work)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#B22234] hover:bg-[#911928] rounded-md transition-colors cursor-pointer"
              >
                <span>Load Similar Spec in Estimator</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

