import * as THREE from 'three';

export interface FlagAssemblyRefs {
  root: THREE.Group;
  flagMesh: THREE.Mesh;
  timeUniform: { value: number };
  windStrengthUniform: { value: number };
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Draws a crisp 5-pointed star at (cx, cy) with outer radius R and inner radius r.
 */
function traceStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Generates paired procedural CanvasTextures for an embroidered 50-star cotton-twill
 * US Flag (albedo color map, bump weave/stitch map, and roughness contrast map).
 */
function createAmericanFlagTextures(maxAnisotropy: number) {
  const width = 1536;
  const height = 808; // ~1.901 official US flag 10:19 proportions

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rctx = roughCanvas.getContext('2d')!;

  // Base bump & cotton-twill roughness fills
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, width, height);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, width, height);

  // 13 alternating Old Glory crimson red & warm natural cotton-white stripes
  const stripeH = height / 13;
  for (let i = 0; i < 13; i++) {
    const y = i * stripeH;
    const isRed = i % 2 === 0;
    cctx.fillStyle = isRed ? '#AD1D2F' : '#EFECE4';
    cctx.fillRect(0, y, width, stripeH + 0.8);

    // Subtle double-stitched horizontal stripe seam groove
    if (i > 0) {
      bctx.fillStyle = '#343434';
      bctx.fillRect(0, y - 1.2, width, 2.4);
      cctx.fillStyle = 'rgba(10, 20, 38, 0.16)';
      cctx.fillRect(0, y - 0.6, width, 1.4);
    }
  }

  // Deep Union Navy Canton (7 stripes high, 40% flag width per 10:19 spec)
  const cantonW = width * 0.4;
  const cantonH = stripeH * 7;
  cctx.fillStyle = '#0B234A';
  cctx.fillRect(0, 0, cantonW, cantonH);

  // Diagonal woven cotton-twill texture tile stamped cleanly in <2ms across color & bump maps
  const tileSize = 16;
  const colorTile = document.createElement('canvas');
  colorTile.width = tileSize;
  colorTile.height = tileSize;
  const ctCtx = colorTile.getContext('2d')!;
  const bumpTile = document.createElement('canvas');
  bumpTile.width = tileSize;
  bumpTile.height = tileSize;
  const btCtx = bumpTile.getContext('2d')!;
  btCtx.fillStyle = '#7c7c7c';
  btCtx.fillRect(0, 0, tileSize, tileSize);

  for (let ty = 0; ty < tileSize; ty += 2) {
    for (let tx = 0; tx < tileSize; tx += 2) {
      const diag = ((tx + ty) % 8) / 8;
      if (diag < 0.5) {
        ctCtx.fillStyle = 'rgba(255, 255, 255, 0.045)';
        ctCtx.fillRect(tx, ty, 2, 1);
      }
      const bVal = Math.round(112 + Math.sin((tx + ty) * 0.785) * 24);
      btCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      btCtx.fillRect(tx, ty, 2, 2);
    }
  }

  const colorPattern = cctx.createPattern(colorTile, 'repeat');
  if (colorPattern) {
    cctx.fillStyle = colorPattern;
    cctx.fillRect(0, 0, width, height);
  }
  const bumpPattern = bctx.createPattern(bumpTile, 'repeat');
  if (bumpPattern) {
    bctx.save();
    bctx.globalAlpha = 0.7;
    bctx.fillStyle = bumpPattern;
    bctx.fillRect(0, 0, width, height);
    bctx.restore();
  }

  // Re-apply subtle double-stitched horizontal stripe seam grooves above weave
  for (let i = 1; i < 13; i++) {
    const y = i * stripeH;
    bctx.fillStyle = '#343434';
    bctx.fillRect(0, y - 1.2, width, 2.4);
  }

  // Subtle stitched canton perimeter lockstitch
  cctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  cctx.lineWidth = 2;
  cctx.strokeRect(1, 1, cantonW - 2, cantonH - 2);
  bctx.strokeStyle = '#bcbcbc';
  bctx.lineWidth = 3;
  bctx.strokeRect(1, 1, cantonW - 2, cantonH - 2);

  // 50 Satin-Stitched 5-Pointed Stars (9 staggered rows: 6, 5, 6, 5, 6, 5, 6, 5, 6)
  const rowCount = 9;
  const starOuterR = stripeH * 0.365;
  const starInnerR = starOuterR * 0.385;
  const padX = cantonW / 12;
  const padY = cantonH / 10;

  for (let row = 0; row < rowCount; row++) {
    const isSixRow = row % 2 === 0;
    const cols = isSixRow ? 6 : 5;
    const cy = padY * (row + 1);

    for (let col = 0; col < cols; col++) {
      const cx = padX * (isSixRow ? 1 + col * 2 : 2 + col * 2);

      // Subtle embroidered thread shadow offset
      cctx.fillStyle = 'rgba(4, 12, 28, 0.36)';
      traceStarPath(cctx, cx + 1.2, cy + 1.4, starOuterR * 1.03, starInnerR * 1.03);
      cctx.fill();

      // Satin-stitched ivory-white star face
      cctx.fillStyle = '#F8F7F2';
      traceStarPath(cctx, cx, cy, starOuterR, starInnerR);
      cctx.fill();

      // High-relief bump & smoother embroidered thread roughness for stars
      bctx.fillStyle = '#f4f4f4';
      traceStarPath(bctx, cx, cy, starOuterR, starInnerR);
      bctx.fill();

      rctx.fillStyle = '#787878';
      traceStarPath(rctx, cx, cy, starOuterR, starInnerR);
      rctx.fill();
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAnisotropy;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;

  return { colorMap, bumpMap, roughnessMap };
}

export function buildAmericanFlagAssembly(maxAnisotropy: number): FlagAssemblyRefs {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();

  // Extra-generous proportional overscan (1.897 US flag ratio) so peak troughs never expose canvas edges
  const flagWidth = 11.0;
  const flagHeight = 5.8;

  const timeUniform = { value: 2.1 };
  const windStrengthUniform = { value: 1.0 };

  const clothGeo = new THREE.PlaneGeometry(flagWidth, flagHeight, 152, 82);
  disposables.push(clothGeo);

  const { colorMap, bumpMap, roughnessMap } = createAmericanFlagTextures(maxAnisotropy);
  disposables.push(colorMap, bumpMap, roughnessMap);

  const clothMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: colorMap,
    bumpMap,
    bumpScale: 0.048,
    roughnessMap,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.28,
    sheen: 0.65,
    sheenRoughness: 0.52,
    sheenColor: new THREE.Color(0xdbe8fa),
    side: THREE.DoubleSide,
  });

  // Real-time 3D cloth billowing: coupled Z-depth crests, arching Y stripe curves & diagonal ripples
  clothMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uWind = windStrengthUniform;
    shader.uniforms.uFlagWidth = { value: flagWidth };
    shader.uniforms.uFlagHeight = { value: flagHeight };

    const waveHelpers = /* glsl */ `
      uniform float uTime;
      uniform float uWind;
      uniform float uFlagWidth;
      uniform float uFlagHeight;

      vec3 computeFlagDisplacement(vec3 p) {
        float u = clamp((p.x / uFlagWidth) + 0.5, 0.0, 1.0);
        float v = clamp((p.y / uFlagHeight) + 0.5, 0.0, 1.0);

        float gust = 1.0 + 0.14 * sin(uTime * 0.72);
        float env = (0.65 + 0.45 * smoothstep(0.0, 0.85, u)) * uWind * gust;

        // Deep sculptural Z billows + oblique secondary fold + trailing fabric ripple
        float phase1 = u * 8.2 + v * 2.15 - uTime * 2.15;
        float phase2 = u * 13.0 - v * 2.8 - uTime * 3.25;
        float primaryBillow = sin(phase1) * 0.58;
        float secondaryFold = sin(phase2) * 0.16;
        float fineRipple = cos(u * 20.5 + v * 4.2 - uTime * 4.9) * 0.042;

        float zDisp = (primaryBillow + secondaryFold + fineRipple) * env;

        // Coupled arching stripe curve & slight fabric pull-in on crests for authentic 3D cloth geometry
        float yDrape = (sin(phase1 * 0.78 + 0.45) * 0.21 + sin(phase2 * 0.65) * 0.055) * env;
        float xPull = cos(phase1) * 0.065 * env;

        return vec3(p.x + xPull, p.y + yDrape, p.z + zDisp);
      }
    `;

    shader.vertexShader = waveHelpers + '\n' + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      /* glsl */ `
        vec3 p0 = computeFlagDisplacement(position);
        float eps = 0.03;
        vec3 pX = computeFlagDisplacement(position + vec3(eps, 0.0, 0.0));
        vec3 pY = computeFlagDisplacement(position + vec3(0.0, eps, 0.0));
        vec3 tangentX = normalize(pX - p0);
        vec3 tangentY = normalize(pY - p0);
        vec3 objectNormal = normalize(cross(tangentX, tangentY));
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
        vec3 transformed = p0;
      `
    );
  };
  clothMat.customProgramCacheKey = () => 'american-flag-backdrop-v4';
  disposables.push(clothMat);

  const flagMesh = new THREE.Mesh(clothGeo, clothMat);
  flagMesh.castShadow = false;
  flagMesh.receiveShadow = false;
  root.add(flagMesh);

  // Oblique 3/4 orientation so Z billows and curved Y stripes show dramatic physical 3D parallax
  root.rotation.y = -0.26;
  root.rotation.x = 0.06;
  root.rotation.z = -0.015;

  return {
    root,
    flagMesh,
    timeUniform,
    windStrengthUniform,
    disposables,
  };
}
