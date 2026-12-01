import React from 'react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { buildAmericanFlagAssembly, type FlagAssemblyRefs } from '../three/flagBuilder';

export function HeroFlag3D() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('3D flag background requires WebGL support.');
      return;
    }

    let lastW = Math.max(container.clientWidth, 320);
    let lastH = Math.max(container.clientHeight, 320);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(lastW, lastH);
    renderer.shadowMap.enabled = false;

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D viewport paused.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0x0f233f;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 7.5, 15);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // Oblique 3/4 camera target keeping union stars + arching stripes centered inside overscanned bounds
    const baseTarget = new THREE.Vector3(-1.35, 0.25, 0);
    const camera = new THREE.PerspectiveCamera(35, lastW / lastH, 0.1, 30);
    let currentDist = 4.35;
    const baseCamOffset = new THREE.Vector3(0.58, -0.2, 1).normalize();
    camera.position.copy(baseTarget).addScaledVector(baseCamOffset, currentDist);
    camera.lookAt(baseTarget);

    // Raking warm key + subdued cool hemisphere sky fill + rim light for sculptural cloth folds
    const hemiLight = new THREE.HemisphereLight(0xaec8f0, 0x081326, 0.3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d8, 2.38);
    keyLight.position.set(6.4, 4.4, 1.25);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88b8fa, 1.3);
    rimLight.position.set(-4.6, 2.9, -2.6);
    scene.add(rimLight);

    const fillBounce = new THREE.DirectionalLight(0x3a5882, 0.22);
    fillBounce.position.set(-1.5, -2.5, 2.5);
    scene.add(fillBounce);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 1.0, 5.5, 2.5);
      softbox.position.set(2.0, 2.8, 3.2);
      softbox.lookAt(-0.4, 0.1, 0);
      scene.add(softbox);
    }

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const flagAssembly: FlagAssemblyRefs = buildAmericanFlagAssembly(maxAnisotropy);
    scene.add(flagAssembly.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Subtle pointer-reactive breeze parallax (non-blocking for scrolling or text selection)
    const pointerTarget = { x: 0, y: 0 };
    const pointerSmooth = { x: 0, y: 0 };
    const scratchOffset = new THREE.Vector3();

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointerTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTarget.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let frameId = 0;
    let disposed = false;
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
            frameId = window.setTimeout(cb, 70);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 70);
      }
    }

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      if (!prefersReducedMotion) {
        pointerSmooth.x = THREE.MathUtils.damp(pointerSmooth.x, pointerTarget.x, 3.2, dt);
        pointerSmooth.y = THREE.MathUtils.damp(pointerSmooth.y, pointerTarget.y, 3.2, dt);
        const breezeBoost = 1.0 + Math.abs(pointerSmooth.x) * 0.14;
        flagAssembly.windStrengthUniform.value = THREE.MathUtils.damp(
          flagAssembly.windStrengthUniform.value,
          breezeBoost,
          3.0,
          dt
        );
        flagAssembly.timeUniform.value += dt * (1.05 + Math.abs(pointerSmooth.x) * 0.16);

        scratchOffset.set(
          baseCamOffset.x + pointerSmooth.x * 0.08,
          baseCamOffset.y - pointerSmooth.y * 0.05,
          baseCamOffset.z
        ).normalize();
        camera.position.copy(baseTarget).addScaledVector(scratchOffset, currentDist);
        camera.lookAt(baseTarget);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const updateFrustum = (w: number, h: number) => {
      camera.aspect = w / h;
      const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const maxDistForH = 1.42 / tanHalfV;
      const maxDistForW = 2.95 / Math.max(tanHalfV * camera.aspect, 0.25);
      currentDist = Math.min(4.35, maxDistForH, maxDistForW);
      camera.position.copy(baseTarget).addScaledVector(baseCamOffset, currentDist);
      camera.lookAt(baseTarget);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.round(Math.max(entry.contentRect.width, 280));
        const h = Math.round(Math.max(entry.contentRect.height, 280));
        if (w === lastW && h === lastH) continue;
        lastW = w;
        lastH = h;
        updateFrustum(w, h);
        // Immediate draw so resize never leaves a blank drawing buffer between animation frames
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    updateFrustum(lastW, lastH);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      scene.remove(flagAssembly.root);
      flagAssembly.disposables.forEach((d) => d.dispose());
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      data-testid="hero-flag-3d"
      aria-hidden="true"
      className="relative w-full h-full overflow-hidden bg-[#0F233F] pointer-events-none select-none"
    >
      <div ref={canvasMountRef} className="w-full h-full" />
      {webglError && <div className="sr-only">{webglError}</div>}
    </div>
  );
}

