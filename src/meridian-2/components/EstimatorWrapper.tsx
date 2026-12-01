import React from 'react';
import { useState } from 'react';
import { EstimatorAndOrderSection } from './EstimatorAndOrderSection';
import type { DigitizingPlacement, PatchStyle, ServiceMode } from '../utils/pricing';

export function EstimatorWrapper() {
  const [estimatorMode, setEstimatorMode] = useState<ServiceMode>('digitizing');
  const [placement, setPlacement] = useState<DigitizingPlacement>('left-chest-cap');
  const [patchStyle, setPatchStyle] = useState<PatchStyle>('embroidered');

  return (
    <EstimatorAndOrderSection
      mode={estimatorMode}
      onModeChange={setEstimatorMode}
      placement={placement}
      onPlacementChange={setPlacement}
      patchStyle={patchStyle}
      onPatchStyleChange={setPatchStyle}
    />
  );
}

