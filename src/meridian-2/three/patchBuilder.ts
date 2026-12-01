import * as THREE from 'three';

export type PatchPreset3D = 'embroidered' | 'pvc' | 'chenille';

export interface PatchLayerRefs {
  root: THREE.Group;
  backingMesh: THREE.Mesh;
  substrateMesh: THREE.Mesh;
  underlayGroup: THREE.Group;
  crestGroup: THREE.Group;
  borderMesh: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Generates procedural twill weave, felt grain, or matte rubber bump + color textures
 * completely in memory (zero external 404 assets).
 */
function createProceduralSurfaceTextures(
  preset: PatchPreset3D,
  maxAnisotropy: number
): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  if (preset === 'embroidered') {
    cCtx.fillStyle = '#0F233F';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Diagonal twill ribs
    for (let i = -size; i < size * 2; i += 6) {
      cCtx.strokeStyle = i % 12 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.18)';
      cCtx.lineWidth = 2.2;
      cCtx.beginPath();
      cCtx.moveTo(i, 0);
      cCtx.lineTo(i + size, size);
      cCtx.stroke();

      bCtx.strokeStyle = i % 12 === 0 ? '#D4D4D4' : '#4A4A4A';
      bCtx.lineWidth = 2.4;
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + size, size);
      bCtx.stroke();
    }
  } else if (preset === 'pvc') {
    cCtx.fillStyle = '#122036';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7A7A7A';
    bCtx.fillRect(0, 0, size, size);

    // Subtle micro-bead blast texture for matte molded PVC
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const v = 112 + ((x * 37 + y * 91) % 32);
        bCtx.fillStyle = `rgb(${v},${v},${v})`;
        bCtx.fillRect(x, y, 3, 3);
      }
    }
  } else {
    // Chenille navy wool felt base
    cCtx.fillStyle = '#14233C';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#707070';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1800; i++) {
      const px = (i * 73) % size;
      const py = (i * 139) % size;
      const lum = i % 2 === 0 ? 185 : 65;
      bCtx.fillStyle = `rgba(${lum},${lum},${lum},0.45)`;
      bCtx.fillRect(px, py, 3, 2);
      cCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
      cCtx.fillRect(px, py, 3, 2);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(3, 3);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

function createThreadRidgeBump(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#606060';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 6) {
    const grad = ctx.createLinearGradient(x, 0, x + 6, 0);
    grad.addColorStop(0, '#383838');
    grad.addColorStop(0.5, '#F0F0F0');
    grad.addColorStop(1, '#383838');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 6, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 18, 22, 0.45)');
  grad.addColorStop(0.55, 'rgba(15, 18, 22, 0.16)');
  grad.addColorStop(1, 'rgba(15, 18, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShieldShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 1.35 * scale);
  s.quadraticCurveTo(0.85 * scale, 1.3 * scale, 1.08 * scale, 1.08 * scale);
  s.lineTo(1.04 * scale, -0.05 * scale);
  s.quadraticCurveTo(0.95 * scale, -0.95 * scale, 0, -1.42 * scale);
  s.quadraticCurveTo(-0.95 * scale, -0.95 * scale, -1.04 * scale, -0.05 * scale);
  s.lineTo(-1.08 * scale, 1.08 * scale);
  s.quadraticCurveTo(-0.85 * scale, 1.3 * scale, 0, 1.35 * scale);
  return s;
}

function createShieldOutlinePoints(scale = 1): THREE.Vector3[] {
  const shape = createShieldShape(scale);
  const pts2d = shape.getPoints(48);
  return pts2d.map((p) => new THREE.Vector3(p.x, 0, -p.y));
}

/**
 * Builds a composite 6-part procedural 3D patch assembly with realistic PBR materials.
 */
export function buildPatchAssembly(
  preset: PatchPreset3D,
  maxAnisotropy: number,
  enableShadows: boolean
): PatchLayerRefs {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();

  const { colorMap, bumpMap } = createProceduralSurfaceTextures(preset, maxAnisotropy);
  const threadBump = createThreadRidgeBump(maxAnisotropy);
  const shadowTex = createContactShadowTexture();
  disposables.push(colorMap, bumpMap, threadBump, shadowTex);

  // 1. Soft Grounding Contact Shadow Disc (non-floating grounding)
  const shadowGeo = new THREE.CircleGeometry(2.3, 48);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = -0.38;
  disposables.push(shadowGeo, shadowMat);
  root.add(shadowDisc);

  // 2. Adhesive / Velcro Backing Layer (Layer 0)
  const backingShape = createShieldShape(0.97);
  const backingGeo = new THREE.ExtrudeGeometry(backingShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  backingGeo.rotateX(-Math.PI / 2);
  const backingMat = new THREE.MeshStandardMaterial({
    color: preset === 'pvc' ? 0x16181a : 0xd8d3c6,
    roughness: 0.85,
    metalness: 0.04,
  });
  const backingMesh = new THREE.Mesh(backingGeo, backingMat);
  backingMesh.castShadow = enableShadows;
  backingMesh.receiveShadow = enableShadows;
  disposables.push(backingGeo, backingMat);
  root.add(backingMesh);

  // 3. Primary Twill / PVC / Felt Substrate (Layer 1)
  const subShape = createShieldShape(1.0);
  const subGeo = new THREE.ExtrudeGeometry(subShape, {
    depth: preset === 'chenille' ? 0.1 : 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 3,
  });
  subGeo.rotateX(-Math.PI / 2);
  const subMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: colorMap,
    bumpMap,
    bumpScale: preset === 'pvc' ? 0.012 : 0.03,
    roughness: preset === 'pvc' ? 0.58 : 0.82,
    metalness: 0.05,
  });
  const substrateMesh = new THREE.Mesh(subGeo, subMat);
  substrateMesh.castShadow = enableShadows;
  substrateMesh.receiveShadow = enableShadows;
  disposables.push(subGeo, subMat);
  root.add(substrateMesh);

  // 4. Stabilizer & Zigzag Underlay Stitch Bars (Layer 2)
  const underlayGroup = new THREE.Group();
  const barGeo = new THREE.BoxGeometry(0.56, 0.012, 0.026);
  const barMat = new THREE.MeshStandardMaterial({
    color: preset === 'pvc' ? 0x3b4249 : 0xdad4c5,
    roughness: 0.72,
    metalness: 0.08,
  });
  const barCount = 8;
  const instancedUnderlay = new THREE.InstancedMesh(barGeo, barMat, barCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < barCount; i++) {
    const zPos = -0.36 + i * 0.105;
    const widthScale = 1 - Math.abs(zPos) * 0.35;
    dummy.position.set(0, 0, zPos);
    dummy.rotation.y = i % 2 === 0 ? 0.08 : -0.08;
    dummy.scale.set(Math.max(0.45, widthScale), 1, 1);
    dummy.updateMatrix();
    instancedUnderlay.setMatrixAt(i, dummy.matrix);
  }
  instancedUnderlay.computeBoundingSphere();
  instancedUnderlay.castShadow = enableShadows;
  underlayGroup.add(instancedUnderlay);
  disposables.push(barGeo, barMat);
  root.add(underlayGroup);

  // 5. Raised Crest / Satin Thread / Molded Relief (Layer 3 - Composite Multi-Part Emblem)
  const crestGroup = new THREE.Group();

  // Outer Compass Ring
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 0.62, 0, Math.PI * 2, false);
  const ringHole = new THREE.Path();
  ringHole.absarc(0, 0, 0.44, 0, Math.PI * 2, true);
  ringShape.holes.push(ringHole);

  const ringGeo = new THREE.ExtrudeGeometry(ringShape, {
    depth: preset === 'chenille' ? 0.13 : 0.075,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  ringGeo.rotateX(-Math.PI / 2);

  const primaryReliefMat =
    preset === 'pvc'
      ? new THREE.MeshStandardMaterial({
          color: 0xa61d2e,
          roughness: 0.44,
          metalness: 0.05,
        })
      : new THREE.MeshPhysicalMaterial({
          color: preset === 'chenille' ? 0xf0ece1 : 0xb22234,
          bumpMap: threadBump,
          bumpScale: preset === 'chenille' ? 0.06 : 0.048,
          roughness: preset === 'chenille' ? 0.85 : 0.36,
          metalness: preset === 'chenille' ? 0.0 : 0.14,
          sheen: 0.9,
          sheenRoughness: 0.35,
          sheenColor: new THREE.Color(0xffd6db),
        });

  const ringMesh = new THREE.Mesh(ringGeo, primaryReliefMat);
  ringMesh.castShadow = enableShadows;
  ringMesh.receiveShadow = enableShadows;
  crestGroup.add(ringMesh);

  // Inner Classic 5-Point American Star
  const starShape = new THREE.Shape();
  const outerStarR = 0.36;
  const innerStarR = 0.145;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerStarR : innerStarR;
    // Standard upright 5-point star rotated +90deg in 2D shape before -90deg X rotation
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const sx = r * Math.cos(angle);
    const sy = r * Math.sin(angle);
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: preset === 'chenille' ? 0.14 : 0.088,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  starGeo.rotateX(-Math.PI / 2);

  const accentReliefMat =
    preset === 'pvc'
      ? new THREE.MeshStandardMaterial({
          color: 0xf1f3f6,
          roughness: 0.35,
          metalness: 0.04,
        })
      : new THREE.MeshPhysicalMaterial({
          color: preset === 'chenille' ? 0xa61d2e : 0xf4f5f7,
          bumpMap: threadBump,
          bumpScale: 0.025,
          roughness: preset === 'chenille' ? 0.78 : 0.3,
          metalness: 0.08,
          sheen: 0.85,
          sheenRoughness: 0.3,
          sheenColor: new THREE.Color(0xffffff),
        });

  const starMesh = new THREE.Mesh(starGeo, accentReliefMat);
  starMesh.castShadow = enableShadows;
  starMesh.receiveShadow = enableShadows;
  crestGroup.add(starMesh);

  // Upper Flag Stripe Bars (White - Red - White Chevron Banner)
  const stripeTopShape = new THREE.Shape();
  stripeTopShape.moveTo(-0.62, 0.96);
  stripeTopShape.lineTo(0.62, 0.96);
  stripeTopShape.lineTo(0.58, 0.88);
  stripeTopShape.lineTo(-0.58, 0.88);
  stripeTopShape.closePath();

  const stripeMidShape = new THREE.Shape();
  stripeMidShape.moveTo(-0.58, 0.86);
  stripeMidShape.lineTo(0.58, 0.86);
  stripeMidShape.lineTo(0.54, 0.78);
  stripeMidShape.lineTo(-0.54, 0.78);
  stripeMidShape.closePath();

  const stripeBotShape = new THREE.Shape();
  stripeBotShape.moveTo(-0.54, 0.76);
  stripeBotShape.lineTo(0.54, 0.76);
  stripeBotShape.lineTo(0.5, 0.68);
  stripeBotShape.lineTo(-0.5, 0.68);
  stripeBotShape.closePath();

  const extrudeStripeOpts = {
    depth: 0.068,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  };

  const stripeTopGeo = new THREE.ExtrudeGeometry(stripeTopShape, extrudeStripeOpts);
  stripeTopGeo.rotateX(-Math.PI / 2);
  const stripeMidGeo = new THREE.ExtrudeGeometry(stripeMidShape, extrudeStripeOpts);
  stripeMidGeo.rotateX(-Math.PI / 2);
  const stripeBotGeo = new THREE.ExtrudeGeometry(stripeBotShape, extrudeStripeOpts);
  stripeBotGeo.rotateX(-Math.PI / 2);

  const stripeTopMesh = new THREE.Mesh(stripeTopGeo, accentReliefMat);
  stripeTopMesh.castShadow = enableShadows;
  const stripeMidMesh = new THREE.Mesh(stripeMidGeo, primaryReliefMat);
  stripeMidMesh.castShadow = enableShadows;
  const stripeBotMesh = new THREE.Mesh(stripeBotGeo, accentReliefMat);
  stripeBotMesh.castShadow = enableShadows;
  crestGroup.add(stripeTopMesh, stripeMidMesh, stripeBotMesh);

  disposables.push(
    ringGeo,
    starGeo,
    stripeTopGeo,
    stripeMidGeo,
    stripeBotGeo,
    primaryReliefMat,
    accentReliefMat
  );
  root.add(crestGroup);

  // 6. Merrowed Overlock / Molded Channel Border Loop (Layer 4)
  const outlinePts = createShieldOutlinePoints(1.015);
  const borderCurve = new THREE.CatmullRomCurve3(outlinePts, true);
  const borderTubeGeo = new THREE.TubeGeometry(
    borderCurve,
    96,
    preset === 'pvc' ? 0.055 : 0.072,
    14,
    true
  );
  const borderMat =
    preset === 'pvc'
      ? new THREE.MeshStandardMaterial({
          color: 0xb22234,
          roughness: 0.45,
          metalness: 0.08,
        })
      : new THREE.MeshPhysicalMaterial({
          color: preset === 'chenille' ? 0xf0ece1 : 0xb22234,
          bumpMap: threadBump,
          bumpScale: 0.055,
          roughness: 0.38,
          metalness: 0.14,
          sheen: 0.85,
          sheenRoughness: 0.35,
        });

  const borderMesh = new THREE.Mesh(borderTubeGeo, borderMat);
  borderMesh.castShadow = enableShadows;
  borderMesh.receiveShadow = enableShadows;
  disposables.push(borderTubeGeo, borderMat);
  root.add(borderMesh);

  return {
    root,
    backingMesh,
    substrateMesh,
    underlayGroup,
    crestGroup,
    borderMesh,
    shadowDisc,
    disposables,
  };
}
