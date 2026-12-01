import React from 'react';
import { AmericanFlagMark } from './AmericanFlagMark';

export function Footer() {
  return (
    <footer className="bg-[#0F233F] text-white py-12 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-6 lg:px-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <AmericanFlagMark className="w-6 h-auto rounded-[2px] ring-1 ring-white/25 shrink-0" />
            <p className="font-display text-xl font-bold uppercase tracking-wide text-white">
              Meridian Stitchworks
            </p>
          </div>
          <p className="text-xs text-[#D5DCE6]">
            American embroidery digitizing &amp; custom patches across the United States and Canada (EST–PST).
          </p>
        </div>

        <nav aria-label="Footer Navigation" className="flex flex-wrap items-center gap-5 lg:gap-7 text-xs font-medium text-[#D5DCE6] shrink-0">
          <a href="#services" className="hover:text-white transition-colors whitespace-nowrap">
            Services
          </a>
          <a href="#studio-3d" className="hover:text-white transition-colors whitespace-nowrap">
            3D Studio
          </a>
          <a href="#archive" className="hover:text-white transition-colors whitespace-nowrap">
            Stitch Archive
          </a>
          <a href="#estimator" className="hover:text-white transition-colors whitespace-nowrap">
            Quote Estimator
          </a>
          <a href="#specifications" className="hover:text-white transition-colors whitespace-nowrap">
            Machine Formats
          </a>
        </nav>

        <div className="text-xs text-[#D5DCE6] md:text-right space-y-1">
          <p className="font-mono text-white">quotes@meridianstitchworks.com</p>
          <p>© {new Date().getFullYear()} Meridian Stitchworks</p>
        </div>
      </div>
    </footer>
  );
}

