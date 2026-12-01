import React from 'react';
import { useState } from 'react';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ServicesSection } from './components/ServicesSection';
import { PatchStudio3D } from './components/PatchStudio3D';
import { ArchiveSection } from './components/ArchiveSection';
import { StitchSpecModal } from './components/StitchSpecModal';
import { EstimatorAndOrderSection } from './components/EstimatorAndOrderSection';
import { SpecsAndProofSection } from './components/SpecsAndProofSection';
import { Footer } from './components/Footer';
import type { ArchiveWorkItem, ServiceItem } from './data/catalog';
import type { DigitizingPlacement, PatchStyle, ServiceMode } from './utils/pricing';

export default function App() {
  const [inspectedWork, setInspectedWork] = useState<ArchiveWorkItem | null>(null);
  const [estimatorMode, setEstimatorMode] = useState<ServiceMode>('digitizing');
  const [placement, setPlacement] = useState<DigitizingPlacement>('left-chest-cap');
  const [patchStyle, setPatchStyle] = useState<PatchStyle>('embroidered');

  const scrollToEstimator = () => {
    const el = document.getElementById('estimator');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSelectService = (service: ServiceItem) => {
    setEstimatorMode(service.targetMode);
    if (service.targetPlacement) {
      setPlacement(service.targetPlacement);
    }
    if (service.targetPatchStyle) {
      setPatchStyle(service.targetPatchStyle);
    }
    scrollToEstimator();
  };

  const handleUseArchivePreset = (work: ArchiveWorkItem) => {
    setEstimatorMode(work.presetMode);
    if (work.presetPlacement) {
      setPlacement(work.presetPlacement);
    }
    if (work.presetPatchStyle) {
      setPatchStyle(work.presetPatchStyle);
    }
    setInspectedWork(null);
    scrollToEstimator();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F1B2D]">
      <Header onQuoteClick={scrollToEstimator} />

      <main className="flex-1">
        <Hero onStartOrder={scrollToEstimator} />
        <ServicesSection onSelectService={handleSelectService} />
        <PatchStudio3D />
        <ArchiveSection onInspectWork={setInspectedWork} />
        <EstimatorAndOrderSection
          mode={estimatorMode}
          onModeChange={setEstimatorMode}
          placement={placement}
          onPlacementChange={setPlacement}
          patchStyle={patchStyle}
          onPatchStyleChange={setPatchStyle}
        />
        <SpecsAndProofSection />
      </main>

      <Footer />

      <StitchSpecModal
        work={inspectedWork}
        onClose={() => setInspectedWork(null)}
        onUsePreset={handleUseArchivePreset}
      />
    </div>
  );
}

