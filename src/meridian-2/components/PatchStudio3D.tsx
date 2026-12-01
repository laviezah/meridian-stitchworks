import React from 'react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { buildPatchAssembly, type PatchLayerRefs, type PatchPreset3D } from '../three/patchBuilder';

type CameraPreset = 'studio' | 'top' | 'edge';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  studio: { pos: [2.35, 2.55, 3.45], target: [0, -0.18, 0], label: '3/4 Studio' },
  top: { pos: [0, 4.15, 0.42], target: [0, -0.15, 0], label: 'Top Relief' },
  edge: { pos: [3.35, 0.78, 1.45], target: [0, 0.05, 0], label: 'Edge Profile' },
};

const PRESET_SPECS: Record<PatchPreset3D, { title: string; detail: string }> = {
  embroidered: {
    title: 'Merrowed Embroidered Twill',
    detail: 'Heat-seal backing · Poly twill base · Tatami underlay · Satin crest · Overlock border',
  },
  pvc: {
    title: 'Micro-Injected 3D PVC',
    detail: 'Hook & loop backing · Molded rubber plate · Recessed channel · Raised dual-durometer relief',
  },
  chenille: {
    title: 'Double-Felt Varsity Chenille',
    detail: 'Sew-on backing · 24 oz wool felt · Chain-stitch anchor · Plush acrylic moss loops',
  },
};

export function PatchStudio3D() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [preset, setPreset] = useState<PatchPreset3D>('embroidered');
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('studio');
  const [controlsCollapsed, setControlsCollapsed] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isActivated, setIsActivated] = useState<boolean>(
    () => typeof IntersectionObserver === 'undefined'
  );

  // Mutable refs for zero-teardown reactive updates inside the WebGL loop
  const targetExplodeRef = useRef<number>(0);
  const currentExplodeRef = useRef<number>(0);
  const cameraTargetPosRef = useRef<THREE.Vector3 | null>(null);
  const cameraTargetLookRef = useRef<THREE.Vector3 | null>(null);
  const swapPresetRef = useRef<((nextPreset: PatchPreset3D) => void) | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  // Defer WebGL initialization until near the viewport so the Hero WebGL flag paints first without contention
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container || isActivated) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsActivated(true);
          io.disconnect();
        }
      },
      { rootMargin: '800px 0px' }
    );
    io.observe(container);
    return () => io.disconnect();
  }, [isActivated]);

  // Sync preset changes without tearing down WebGLRenderer
  useEffect(() => {
    if (swapPresetRef.current) {
      swapPresetRef.current(preset);
      requestRenderRef.current?.();
    }
  }, [preset]);

  // Sync explode slider changes
  useEffect(() => {
    targetExplodeRef.current = explodeAmount;
    requestRenderRef.current?.();
  }, [explodeAmount]);

  // Keyboard shortcut 'H' to toggle HUD dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'h') {
        setControlsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isActivated) return;
    const container = canvasMountRef.current;
    if (!container) return;

    // 1. Software WebGL probe (never changes scene content, only render cost)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Interactive 3D studio requires WebGL support.');
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Reload to resume inspection.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // 2. Scene, Horizon Fog & Studio RoomEnvironment
    const scene = new THREE.Scene();
    const bgHex = 0xe9edf3;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 9, 22);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // 3. Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    camera.position.set(...CAMERA_PRESETS.studio.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.studio.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.0;
    controls.maxDistance = 6.5;
    controls.minPolarAngle = 0.1;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.enablePan = false;
    controls.update();

    // Cancel scripted camera move immediately if user touches OrbitControls
    const onControlStart = () => {
      cameraTargetPosRef.current = null;
      cameraTargetLookRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    // 4. Studio 3-Point Lighting + Softboxes
    const hemiLight = new THREE.HemisphereLight(0xeef4fa, 0x9e9585, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.55);
    keyLight.position.set(3.5, 5.5, 3.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -2.8;
    keyLight.shadow.camera.right = 2.8;
    keyLight.shadow.camera.top = 2.8;
    keyLight.shadow.camera.bottom = -2.8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.72);
    rimLight.position.set(-3.8, 2.5, -3.5);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 1.8, 4, 2);
      softbox.position.set(0, 4.2, 2.2);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    // Subtle charcoal slate inspection stage plinth for crisp figure-ground contrast
    const stageGeo = new THREE.CylinderGeometry(2.35, 2.45, 0.08, 64);
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x35393f,
      roughness: 0.84,
      metalness: 0.06,
    });
    const stageMesh = new THREE.Mesh(stageGeo, stageMat);
    stageMesh.position.y = -0.43;
    stageMesh.receiveShadow = !isSoftwareGl;
    scene.add(stageMesh);

    // 5. Composite Patch Model Holder
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    let patchRefs: PatchLayerRefs = buildPatchAssembly(preset, maxAnisotropy, !isSoftwareGl);
    scene.add(patchRefs.root);

    const disposeAssembly = (refs: PatchLayerRefs) => {
      scene.remove(refs.root);
      refs.disposables.forEach((d) => d.dispose());
    };

    swapPresetRef.current = (nextPreset: PatchPreset3D) => {
      disposeAssembly(patchRefs);
      patchRefs = buildPatchAssembly(nextPreset, maxAnisotropy, !isSoftwareGl);
      scene.add(patchRefs.root);
      applyLayerOffsets(currentExplodeRef.current);
    };

    function applyLayerOffsets(explodeNorm: number) {
      // Base offsets (>= 0.02 separation so zero Z-fighting even at explode=0)
      const spread = explodeNorm * 0.95;
      patchRefs.backingMesh.position.y = -0.08 - spread * 0.35;
      patchRefs.substrateMesh.position.y = 0.0 + spread * 0.0;
      patchRefs.underlayGroup.position.y = 0.095 + spread * 0.34;
      patchRefs.underlayGroup.visible = explodeNorm > 0.03;
      patchRefs.crestGroup.position.y = 0.115 + spread * 0.72;
      patchRefs.borderMesh.position.y = 0.08 + spread * 1.05;

      // Slight contact shadow attenuation when layers float apart
      const shadowMat = patchRefs.shadowDisc.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = 0.72 - explodeNorm * 0.2;
    }

    applyLayerOffsets(0);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 6. On-demand Render Coalescer with Software WebGL afterDraw Pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        renderDirty = false;

        let needsMoreFrames = false;

        // Smoothly damp exploded layers
        const explodeDiff = Math.abs(targetExplodeRef.current - currentExplodeRef.current);
        if (explodeDiff > 0.001) {
          currentExplodeRef.current = THREE.MathUtils.damp(
            currentExplodeRef.current,
            targetExplodeRef.current,
            9,
            dt
          );
          applyLayerOffsets(currentExplodeRef.current);
          needsMoreFrames = true;
        } else if (explodeDiff > 0) {
          currentExplodeRef.current = targetExplodeRef.current;
          applyLayerOffsets(currentExplodeRef.current);
        }

        // Smoothly damp camera preset transitions
        if (cameraTargetPosRef.current && cameraTargetLookRef.current) {
          const factor = 1 - Math.exp(-8 * dt);
          camera.position.lerp(cameraTargetPosRef.current, factor);
          controls.target.lerp(cameraTargetLookRef.current, factor);
          if (
            camera.position.distanceTo(cameraTargetPosRef.current) < 0.01 &&
            controls.target.distanceTo(cameraTargetLookRef.current) < 0.01
          ) {
            camera.position.copy(cameraTargetPosRef.current);
            controls.target.copy(cameraTargetLookRef.current);
            cameraTargetPosRef.current = null;
            cameraTargetLookRef.current = null;
          } else {
            needsMoreFrames = true;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && !isSoftwareGl) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if ((renderDirty || needsMoreFrames) && !disposed) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 320);
        const h = Math.max(entry.contentRect.height, 320);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeAssembly(patchRefs);
      stageGeo.dispose();
      stageMat.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isActivated]);

  const handleCameraPreset = (key: CameraPreset) => {
    setCameraPreset(key);
    const target = CAMERA_PRESETS[key];
    cameraTargetPosRef.current = new THREE.Vector3(...target.pos);
    cameraTargetLookRef.current = new THREE.Vector3(...target.target);
    requestRenderRef.current?.();
  };

  const handleResetView = () => {
    setExplodeAmount(0);
    handleCameraPreset('studio');
  };

  return (
    <section id="studio-3d" className="py-16 lg:py-24 bg-white border-b border-[#0F233F]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#B22234] mb-2">Interactive 3D Construction Studio</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1B2D] [text-wrap:balance]">
              Inspect stitch relief, backing, and border tolerances in 3D.
            </h2>
          </div>
          <p className="text-sm text-[#425166] max-w-md leading-relaxed">
            Drag to orbit around the red, white, and navy patch assembly. Separate the physical layers
            below to inspect how adhesive backing, twill substrate, underlay, satin relief, and merrowed edges stack.
          </p>
        </div>

        {/* Dedicated 3D Viewport with Zero-Occlusion Bottom Control Dock */}
        <div
          data-testid="patch-3d-viewport"
          className="relative w-full h-[520px] lg:h-[600px] rounded-lg overflow-hidden border border-[#0F233F]/15 bg-[#E9EDF3]"
        >
          {/* Isolated WebGL Mount Node (empty container, no React children) */}
          <div ref={canvasMountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

          {/* WebGL Unavailable Fallback */}
          {webglError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#E9EDF3] p-8 text-center">
              <div className="max-w-md space-y-2">
                <p className="font-display text-xl font-bold text-[#0F1B2D]">
                  {PRESET_SPECS[preset].title}
                </p>
                <p className="text-sm text-[#425166]">{webglError}</p>
              </div>
            </div>
          )}

          {/* Top-Left Minimal Spec Readout (solid rgba, NO backdrop-blur over WebGL) */}
          <div className="absolute top-4 left-4 z-10 pointer-events-none max-w-sm bg-white/95 border border-[#0F233F]/15 rounded-md px-4 py-2.5">
            <p className="font-display text-sm font-bold text-[#0F1B2D]">
              {PRESET_SPECS[preset].title}
            </p>
            <p className="text-xs text-[#425166] mt-0.5 leading-snug">
              {PRESET_SPECS[preset].detail}
            </p>
          </div>

          {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion) */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(920px,calc(100%-2rem))] flex flex-col items-center">
            <button
              type="button"
              onClick={() => setControlsCollapsed((prev) => !prev)}
              aria-expanded={!controlsCollapsed}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#0F1B2D] bg-white/95 hover:bg-white border border-[#0F233F]/15 rounded-t-md border-b-0 transition-colors cursor-pointer"
            >
              {controlsCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Show Controls (H)</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hide Controls (H)</span>
                </>
              )}
            </button>

            {!controlsCollapsed && (
              <div className="w-full bg-white/96 border border-[#0F233F]/15 rounded-lg p-3.5 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
                {/* 1. Construction Finish Switcher */}
                <div className="flex items-center gap-1 bg-[#E2E7F0] p-1 rounded-md shrink-0">
                  {(
                    [
                      { id: 'embroidered', label: 'Embroidered' },
                      { id: 'pvc', label: '3D PVC' },
                      { id: 'chenille', label: 'Chenille' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreset(item.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        preset === item.id
                          ? 'bg-[#0F233F] text-white shadow-xs'
                          : 'text-[#425166] hover:text-[#0F1B2D]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* 2. Exploded Layers Slider */}
                <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                  <label
                    htmlFor="explode-layers-slider"
                    className="text-xs font-medium text-[#0F1B2D] whitespace-nowrap shrink-0"
                  >
                    Layer Separation
                  </label>
                  <input
                    id="explode-layers-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={explodeAmount}
                    onChange={(e) => setExplodeAmount(Number(e.target.value))}
                    className="w-full accent-[#B22234] cursor-pointer"
                  />
                  <span className="font-mono text-xs text-[#425166] tabular-nums w-9 text-right shrink-0">
                    {Math.round(explodeAmount * 100)}%
                  </span>
                </div>

                {/* 3. Camera Angle Presets + Reset */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleCameraPreset(key)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        cameraPreset === key
                          ? 'bg-[#B22234] text-white border-[#B22234]'
                          : 'bg-white text-[#425166] border-[#0F233F]/15 hover:text-[#0F1B2D]'
                      }`}
                    >
                      {CAMERA_PRESETS[key].label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Reset 3D view"
                    className="inline-flex items-center justify-center w-8 h-8 rounded border border-[#0F233F]/15 bg-white text-[#425166] hover:text-[#0F1B2D] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

