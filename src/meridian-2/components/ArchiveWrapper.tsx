import React from 'react';
import { useState } from 'react';
import { ArchiveSection } from './ArchiveSection';
import { StitchSpecModal } from './StitchSpecModal';
import type { ArchiveWorkItem } from '../data/catalog';

export function ArchiveWrapper() {
  const [inspectedWork, setInspectedWork] = useState<ArchiveWorkItem | null>(null);

  const handleUseArchivePreset = (work: ArchiveWorkItem) => {
    setInspectedWork(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('meridian:use-preset', { detail: work }));
      const el = document.getElementById('estimator');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <>
      <ArchiveSection onInspectWork={setInspectedWork} />
      <StitchSpecModal
        work={inspectedWork}
        onClose={() => setInspectedWork(null)}
        onUsePreset={handleUseArchivePreset}
      />
    </>
  );
}

