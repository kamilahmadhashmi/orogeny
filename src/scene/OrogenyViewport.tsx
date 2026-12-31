import { StepClock } from '../sim/lab';
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ErosionEngine } from '../sim/erosionEngine';
import type { RenderMode, SimParams, ToolMode } from '../sim/types';
import {
  TERRAIN_FRAGMENT_SHADER,
  TERRAIN_VERTEX_SHADER,
  WATER_FRAGMENT_SHADER,
  WATER_VERTEX_SHADER,
} from './terrainShaders';

const WORLD_SPAN = 12.0;
const HEIGHT_SCALE = 3.25;
const BASE_Y = -0.78;

const RENDER_MODE_INT: Record<RenderMode, number> = {
  terrain: 0,
  contours: 1,
  watershed: 2,
  erosion: 3,
};

export interface ViewportHandle {
  capturePng: () => string | null;
  resetCamera: () => void;
}

interface OrogenyViewportProps {
  section: number | null;
  engineRef: React.MutableRefObject<ErosionEngine>;
  params: SimParams;
  renderMode: RenderMode;
  toolMode: ToolMode;
  running: boolean;
  onBrushChange: (active: boolean) => void;
  onFpsUpdate: (fps: number) => void;
  onTickTelemetry: () => void;
}

function buildSkirtGeometry(segments: number): THREE.BufferGeometry {
  // 4 walls around the square [ -WORLD_SPAN/2 .. +WORLD_SPAN/2 ]
  const sideVerts = (segments + 1) * 2;
  const positions = new Float32Array(sideVerts * 4 * 3);
  const sideIds = new Float32Array(sideVerts * 4);
  const edgeTs = new Float32Array(sideVerts * 4);
  const isTop = new Float32Array(sideVerts * 4);
  const indices: number[] = [];

  const half = WORLD_SPAN / 2;
  let vOffset = 0;

  for (let side = 0; side < 4; side++) {
    const startV = vOffset;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = -half + t * WORLD_SPAN;
        z = half;
      } else if (side === 1) {
        x = half;
        z = half - t * WORLD_SPAN;
      } else if (side === 2) {
        x = half - t * WORLD_SPAN;
        z = -half;
      } else {
        x = -half;
        z = -half + t * WORLD_SPAN;
      }

      // Top vertex
      positions[vOffset * 3] = x;
      positions[vOffset * 3 + 1] = 0;
      positions[vOffset * 3 + 2] = z;
      sideIds[vOffset] = side;
      edgeTs[vOffset] = t;
      isTop[vOffset] = 1;
      vOffset++;

      // Bottom vertex
      positions[vOffset * 3] = x;
      positions[vOffset * 3 + 1] = BASE_Y;
      positions[vOffset * 3 + 2] = z;
      sideIds[vOffset] = side;
      edgeTs[vOffset] = t;
      isTop[vOffset] = 0;
      vOffset++;
    }

    for (let i = 0; i < segments; i++) {
      const a = startV + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(sideIds, 1));
  geo.setAttribute('aEdgeT', new THREE.BufferAttribute(edgeTs, 1));
  geo.setAttribute('aTop', new THREE.BufferAttribute(isTop, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function updateSkirtHeights(
  geo: THREE.BufferGeometry,
  height: Float32Array,
  size: number,
  segments: number
): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  let vOffset = 0;

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= segments; i++) {
      const k = Math.round((i / segments) * (size - 1));
      let gx = 0;
      let gy = 0;
      if (side === 0) {
        gx = k;
        gy = size - 1;
      } else if (side === 1) {
        gx = size - 1;
        gy = size - 1 - k;
      } else if (side === 2) {
        gx = size - 1 - k;
        gy = 0;
      } else {
        gx = 0;
        gy = k;
      }
      arr[vOffset * 3 + 1] = height[gy * size + gx] * HEIGHT_SCALE;
      vOffset += 2;
    }
  }
  pos.needsUpdate = true;
}

function sunDirFromAngles(azimuthDeg: number, elevationDeg: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    Math.cos(el) * Math.cos(az)
  ).normalize();
}

export const OrogenyViewport = forwardRef<ViewportHandle, OrogenyViewportProps>(
  function OrogenyViewport(
    { engineRef, section, params, renderMode, toolMode, running, onBrushChange, onFpsUpdate, onTickTelemetry },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const stateRef = useRef({
      params,
      section,
      renderMode,
      toolMode,
      running,
      onBrushChange,
      onFpsUpdate,
      onTickTelemetry,
    });
    stateRef.current = {
      params,
      section,
      renderMode,
      toolMode,
      running,
      onBrushChange,
      onFpsUpdate,
      onTickTelemetry,
    };

    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);

    useImperativeHandle(ref, () => ({
      capturePng: () => {
        const renderer = rendererRef.current;
        if (!renderer) return null;
        return renderer.domElement.toDataURL('image/png');
      },
      resetCamera: () => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        cam.position.set(10.8, 7.6, 11.4);
        ctrl.target.set(0, 0.75, 0);
        ctrl.update();
      },
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const engine = engineRef.current;
      const size = engine.size;

      const scene = new THREE.Scene();

      const aspect = container.clientWidth / Math.max(1, container.clientHeight);
      const camera = new THREE.PerspectiveCamera(39, aspect, 0.1, 120);
      const camScale = aspect < 1 ? Math.min(2.15, 1.05 / Math.max(0.45, aspect)) : 1.0;
      camera.position.set(10.8 * camScale, 7.6 * camScale, 11.4 * camScale);
      cameraRef.current = camera;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        });
      } catch {
        setContextLost(true);
        return;
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      rendererRef.current = renderer;
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => setContextLost(false);
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.minDistance = 6.2;
      controls.maxDistance = 38;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.target.set(0, 0.75, 0);
      controls.update();
      controlsRef.current = controls;

      // GPU DataTextures synced from engine's Float32Arrays
      const heightData = new Float32Array(size * size * 4);
      const dataTexBuffer = new Uint8Array(size * size * 4);

      const heightTex = new THREE.DataTexture(
        heightData,
        size,
        size,
        THREE.RGBAFormat,
        THREE.FloatType
      );
      heightTex.magFilter = THREE.LinearFilter;
      heightTex.minFilter = THREE.LinearFilter;
      heightTex.wrapS = THREE.ClampToEdgeWrapping;
      heightTex.wrapT = THREE.ClampToEdgeWrapping;

      const dataTex = new THREE.DataTexture(
        dataTexBuffer,
        size,
        size,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      );
      dataTex.magFilter = THREE.LinearFilter;
      dataTex.minFilter = THREE.LinearFilter;
      dataTex.wrapS = THREE.ClampToEdgeWrapping;
      dataTex.wrapT = THREE.ClampToEdgeWrapping;

      const syncTextures = () => {
        const eng = engineRef.current;
        const h = eng.height;
        const f = eng.flux;
        const w = eng.water;
        const d = eng.delta;
        const n = eng.count;
        for (let i = 0; i < n; i++) {
          const i4 = i * 4;
          heightData[i4] = h[i];
          heightData[i4 + 1] = 0;
          heightData[i4 + 2] = 0;
          heightData[i4 + 3] = 1;

          dataTexBuffer[i4] = Math.min(255, Math.max(0, Math.round(f[i] * 255)));
          dataTexBuffer[i4 + 1] = Math.min(255, Math.max(0, Math.round(w[i] * 1400)));
          const dm = Math.min(1, Math.max(0, d[i] * 0.5 + 0.5));
          dataTexBuffer[i4 + 2] = Math.round(dm * 255);
          dataTexBuffer[i4 + 3] = 255;
        }
        heightTex.needsUpdate = true;
        dataTex.needsUpdate = true;
      };

      const terrainGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, size - 1, size - 1);
      terrainGeo.rotateX(-Math.PI / 2);

      const terrainMat = new THREE.ShaderMaterial({
        vertexShader: TERRAIN_VERTEX_SHADER,
        fragmentShader: TERRAIN_FRAGMENT_SHADER,
        uniforms: {
          uHeightScale: { value: HEIGHT_SCALE },
          uHeightTex: { value: heightTex },
          uTexelSize: { value: 1 / size },
          uSeaLevel: { value: stateRef.current.params.seaLevel },
          uSunDir: { value: sunDirFromAngles(stateRef.current.params.sunAzimuth, stateRef.current.params.sunElevation) },
          uSection: { value: -1 },
          uTime: { value: 0 },
          uRenderMode: { value: RENDER_MODE_INT[stateRef.current.renderMode] },
          uDataTex: { value: dataTex },
        },
      });

      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      scene.add(terrainMesh);

      // Cutaway geological cross-section skirt
      const skirtGeo = buildSkirtGeometry(size - 1);
      const skirtMat = new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying float vY;
          varying vec3 vNormal;
          void main() {
            vY = position.y;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDir;
          varying float vY;
          varying vec3 vNormal;
          void main() {
            float strata = sin(vY * 14.0) * 0.5 + 0.5;
            float deep = smoothstep(-0.78, 1.8, vY);
            vec3 basalt = vec3(0.08, 0.09, 0.11);
            vec3 shale = vec3(0.22, 0.19, 0.17);
            vec3 sandstone = vec3(0.42, 0.34, 0.27);
            vec3 col = mix(basalt, mix(shale, sandstone, strata), deep);
            float lit = 0.45 + 0.55 * max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);
            gl_FragColor = vec4(col * lit, 1.0);
          }
        `,
        uniforms: {
          uSunDir: { value: sunDirFromAngles(stateRef.current.params.sunAzimuth, stateRef.current.params.sunElevation) },
        },
        side: THREE.DoubleSide,
      });
      const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
      scene.add(skirtMesh);

      // Bottom obsidian cap under the cutaway block
      const baseGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN);
      baseGeo.rotateX(Math.PI / 2);
      const baseMat = new THREE.MeshBasicMaterial({ color: 0x070a0d, side: THREE.DoubleSide });
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.position.y = BASE_Y;
      scene.add(baseMesh);

      // Translucent ocean / sea-level plane flush inside the cutaway block
      const waterGeo = new THREE.PlaneGeometry(WORLD_SPAN - 0.06, WORLD_SPAN - 0.06, 48, 48);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.ShaderMaterial({
        vertexShader: WATER_VERTEX_SHADER,
        fragmentShader: WATER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uHeightTex: { value: heightTex },
          uSeaLevel: { value: stateRef.current.params.seaLevel },
          uSunDir: { value: sunDirFromAngles(stateRef.current.params.sunAzimuth, stateRef.current.params.sunElevation) },
          uTime: { value: 0 },
        },
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = stateRef.current.params.seaLevel * HEIGHT_SCALE;
      scene.add(waterMesh);

      // Subtle wireframe base pedestal grid for museum survey aesthetic
      const gridHelper = new THREE.GridHelper(WORLD_SPAN * 1.45, 16, 0x33414d, 0x1a222a);
      gridHelper.position.y = BASE_Y - 0.35;
      scene.add(gridHelper);

      // Interactive brush ring cursor
      const ringGeo = new THREE.RingGeometry(0.82, 0.94, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xd9a066,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      const brushRing = new THREE.Mesh(ringGeo, ringMat);
      brushRing.visible = false;
      brushRing.renderOrder = 10;
      scene.add(brushRing);

      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
      const hitPoint = new THREE.Vector3();

      let isPointerDown = false;
      let hoverUv: { u: number; v: number } | null = null;

      const updatePointerHit = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          const half = WORLD_SPAN / 2;
          const u = (hitPoint.x + half) / WORLD_SPAN;
          const v = (hitPoint.z + half) / WORLD_SPAN;
          if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
            hoverUv = { u, v };
            const gx = Math.min(size - 1, Math.max(0, Math.round(u * (size - 1))));
            const gy = Math.min(size - 1, Math.max(0, Math.round(v * (size - 1))));
            const hy = engineRef.current.height[gy * size + gx] * HEIGHT_SCALE;
            brushRing.position.set(hitPoint.x, hy + 0.08, hitPoint.z);
            return;
          }
        }
        hoverUv = null;
      };

      const onPointerMove = (e: PointerEvent) => {
        updatePointerHit(e.clientX, e.clientY);
      };
      const onPointerDown = (e: PointerEvent) => {
        if (stateRef.current.toolMode === 'orbit' || e.button !== 0) return;
        isPointerDown = true;
        updatePointerHit(e.clientX, e.clientY);
        stateRef.current.onBrushChange(true);
      };
      const onPointerUp = () => {
        if (isPointerDown) {
          isPointerDown = false;
          stateRef.current.onBrushChange(false);
        }
      };

      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth;
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      syncTextures();
      updateSkirtHeights(skirtGeo, engineRef.current.height, size, size - 1);

      let rafId = 0;
      let frameCount = 0;
      let fpsTimer = performance.now();
      let telemetryTimer = performance.now();
      let revision = engine.revision;
      const ticks = new StepClock();
      const start = performance.now();
      let previous = start;

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const time = performance.now();
        const steps = ticks.advance((time - previous) / 1000);
        previous = time;
        const elapsed = (time - start) / 1000;
        const st = stateRef.current;

        // Disable orbit dragging while painting terrain
        controls.enabled = st.toolMode === 'orbit';
        controls.update();

        // Update brush cursor appearance
        const showRing = st.toolMode !== 'orbit' && hoverUv !== null;
        brushRing.visible = showRing;
        if (showRing) {
          const ringColor =
            st.toolMode === 'rain'
              ? 0x48c9cf
              : st.toolMode === 'uplift'
                ? 0xd9a066
                : st.toolMode === 'carve'
                  ? 0xe06b4f
                  : 0xb7c4cf;
          ringMat.color.setHex(ringColor);
        }

        for (let i = 0; i < steps; i++) {
          if (isPointerDown && hoverUv && st.toolMode !== 'orbit') {
            engine.applyBrush(hoverUv.u, hoverUv.v, st.toolMode);
          }
          if (st.running) engine.step(st.params);
        }

        terrainMat.uniforms.uSection.value = st.section === null ? -1 : st.section / (size - 1);
        // Sync GPU uniforms & height textures
        const sun = sunDirFromAngles(st.params.sunAzimuth, st.params.sunElevation);
        terrainMat.uniforms.uTime.value = elapsed;
        terrainMat.uniforms.uSeaLevel.value = st.params.seaLevel;
        terrainMat.uniforms.uSunDir.value.copy(sun);
        terrainMat.uniforms.uRenderMode.value = RENDER_MODE_INT[st.renderMode];
        skirtMat.uniforms.uSunDir.value.copy(sun);

        waterMat.uniforms.uTime.value = elapsed;
        waterMat.uniforms.uSeaLevel.value = st.params.seaLevel;
        waterMat.uniforms.uSunDir.value.copy(sun);
        waterMesh.position.y = st.params.seaLevel * HEIGHT_SCALE;

        if (revision !== engine.revision) {
          syncTextures();
          updateSkirtHeights(skirtGeo, engine.height, size, size - 1);
          revision = engine.revision;
        }

        renderer.render(scene, camera);

        frameCount += 1;
        const now = performance.now();
        if (now - fpsTimer >= 500) {
          const fps = Math.round((frameCount * 1000) / (now - fpsTimer));
          st.onFpsUpdate(fps);
          frameCount = 0;
          fpsTimer = now;
        }
        if (now - telemetryTimer >= 160) {
          st.onTickTelemetry();
          telemetryTimer = now;
        }
      };

      animate();

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        controls.dispose();
        terrainGeo.dispose();
        terrainMat.dispose();
        skirtGeo.dispose();
        skirtMat.dispose();
        baseGeo.dispose();
        baseMat.dispose();
        waterGeo.dispose();
        waterMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        heightTex.dispose();
        dataTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, [engineRef]);

    return (
      <div
        ref={containerRef}
        className="viewport-canvas"
        aria-label="Interactive 3D terrain erosion simulation"
      >
        {contextLost && (
          <div className="webgl-fallback" role="alert">
            <h2>WebGL Context Unavailable</h2>
            <p>Please enable hardware or software WebGL rendering and reload the page.</p>
          </div>
        )}
      </div>
    );
  }
);
