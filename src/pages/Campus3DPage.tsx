import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Moon,
  Sun,
  Sunrise,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import {
  buildCampusSnapshot,
  CAMERA_PRESETS,
  scoreToHex,
  type CampusCameraPresetId,
  type CampusLens,
  type CampusNodeMetric,
  type CampusTimeOfDay,
} from '../three/campusData';
import {
  buildCampusGrounds,
  buildCentralFountain,
  buildClassPavilion,
  buildComplaintsLodge,
  buildEntryGateArch,
  buildFinanceAtrium,
  buildInstancedTreesAndLamps,
  buildMainAcademicBlock,
  buildSchoolBus,
  buildStaffVilla,
  getClassPavilionPosition,
  type AnimatedCampusParts,
  type CampusBuildingHandle,
} from '../three/campusModels';
import { createCampusTextures } from '../three/campusTextures';

interface TimePalette {
  sky: number;
  fogDensity: number;
  sunPos: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimIntensity: number;
  exposure: number;
}

const TIME_PALETTES: Record<CampusTimeOfDay, TimePalette> = {
  morning: {
    sky: 0xcbe0f2,
    fogDensity: 0.0085,
    sunPos: [28, 22, 20],
    sunColor: 0xfff1dc,
    sunIntensity: 2.35,
    hemiSky: 0xdbeafe,
    hemiGround: 0x4d6b4c,
    hemiIntensity: 1.15,
    rimIntensity: 0.55,
    exposure: 1.08,
  },
  noon: {
    sky: 0xbdd8f0,
    fogDensity: 0.0072,
    sunPos: [16, 38, 14],
    sunColor: 0xffffff,
    sunIntensity: 2.65,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x527350,
    hemiIntensity: 1.25,
    rimIntensity: 0.5,
    exposure: 1.05,
  },
  golden: {
    sky: 0xeec49c,
    fogDensity: 0.0096,
    sunPos: [-32, 11, 22],
    sunColor: 0xffc68a,
    sunIntensity: 2.55,
    hemiSky: 0xfde6c4,
    hemiGround: 0x475548,
    hemiIntensity: 0.95,
    rimIntensity: 0.72,
    exposure: 1.12,
  },
};

const LENS_OPTIONS: Array<{ id: CampusLens; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'academics', label: 'Academics' },
  { id: 'fees', label: 'Fees' },
  { id: 'complaints', label: 'Complaints' },
];

const _color = new THREE.Color();
const _targetColor = new THREE.Color();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _ndc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function disposeHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

function statusPillClass(status: CampusNodeMetric['status']): string {
  if (status === 'good') return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35';
  if (status === 'warn') return 'bg-amber-500/20 text-amber-200 border-amber-400/35';
  return 'bg-rose-500/20 text-rose-200 border-rose-400/35';
}

function canRoleOpenRoute(role: string | undefined, route: string): boolean {
  if (!role) return false;
  if (route.startsWith('/fees')) {
    return role === 'school_admin' || role === 'principal' || role === 'accounts_staff';
  }
  if (route.startsWith('/staff') || route.startsWith('/students')) {
    return role === 'school_admin' || role === 'principal' || role === 'teacher';
  }
  if (route.startsWith('/settings')) {
    return role === 'school_admin' || role === 'principal';
  }
  return true;
}

export const Campus3DPage: React.FC = () => {
  const navigate = useNavigate();
  const { activeSchool, appUser } = useAuth();
  const { data, studentFlags } = useSchoolData();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [lens, setLens] = useState<CampusLens>('overview');
  const [timeOfDay, setTimeOfDay] = useState<CampusTimeOfDay>('morning');
  const [activePreset, setActivePreset] = useState<CampusCameraPresetId>('aerial');
  const [selectedId, setSelectedId] = useState<string>('main_block');
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [zenHidden, setZenHidden] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const snapshot = useMemo(
    () => buildCampusSnapshot(data, studentFlags, activeSchool),
    [data, studentFlags, activeSchool]
  );

  // Signature string so dynamic class pavilions rebuild only when class list changes
  const classesKey = useMemo(
    () =>
      data.classes
        .slice(0, 8)
        .map((c) => `${c.id}:${c.name}`)
        .join('|') + `::${activeSchool?.name || ''}`,
    [data.classes, activeSchool?.name]
  );

  const lensRef = useRef(lens);
  const timeRef = useRef(timeOfDay);
  const selectedIdRef = useRef(selectedId);
  const snapshotRef = useRef(snapshot);
  const presetGoalRef = useRef<{ active: boolean; pos: [number, number, number]; target: [number, number, number] }>({
    active: false,
    pos: CAMERA_PRESETS[0].position,
    target: CAMERA_PRESETS[0].target,
  });

  useEffect(() => {
    lensRef.current = lens;
  }, [lens]);
  useEffect(() => {
    timeRef.current = timeOfDay;
  }, [timeOfDay]);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);
  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // Keyboard shortcut: H toggles Zen mode (hides dock & overlays)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'h') {
        setZenHidden((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setZenHidden(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelectPreset = (presetId: CampusCameraPresetId) => {
    const found = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePreset(presetId);
    presetGoalRef.current = {
      active: true,
      pos: found.position,
      target: found.target,
    };
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      setWebglError('WebGL is not available in this browser environment.');
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = TIME_PALETTES[timeRef.current].exposure;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialPalette = TIME_PALETTES[timeRef.current];
    scene.background = new THREE.Color(initialPalette.sky);
    scene.fog = new THREE.FogExp2(initialPalette.sky, initialPalette.fogDensity);

    // Environment IBL (identical across devices for faithful metallic/glass shading)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 220);
    camera.position.set(...CAMERA_PRESETS[0].position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS[0].target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 12;
    controls.maxDistance = 68;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.update();

    const onControlStart = () => {
      presetGoalRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point warm key / cool sky fill / subtle back rim light
    const sun = new THREE.DirectionalLight(initialPalette.sunColor, initialPalette.sunIntensity);
    sun.position.set(...initialPalette.sunPos);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 6;
      sun.shadow.camera.far = 110;
      const d = 34;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    scene.add(sun);

    const hemi = new THREE.HemisphereLight(
      initialPalette.hemiSky,
      initialPalette.hemiGround,
      initialPalette.hemiIntensity
    );
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xa5f3fc, initialPalette.rimIntensity);
    rim.position.set(-22, 16, -28);
    scene.add(rim);

    // Procedural texture library
    const tex = createCampusTextures(renderer.capabilities.getMaxAnisotropy());
    const animated: AnimatedCampusParts = {
      flagMesh: null,
      flagBasePositions: null,
      fountainRings: [],
      fountainWater: null,
    };

    // Grounds, fountain, gate, buses, instanced landscaping
    scene.add(buildCampusGrounds(tex));
    scene.add(buildCentralFountain(tex, animated));
    scene.add(buildEntryGateArch(tex, activeSchool?.name || 'CAMPUS'));
    scene.add(buildSchoolBus(tex, -11.5, 22.8, 0));
    scene.add(buildSchoolBus(tex, 12.2, 22.8, Math.PI));
    buildInstancedTreesAndLamps(scene);

    // Core Hero Buildings + Live Class Wing Pavilions
    const handles: CampusBuildingHandle[] = [];
    const mainNode = snapshotRef.current.nodes.find((n) => n.id === 'main_block');
    handles.push(
      buildMainAcademicBlock(
        tex,
        activeSchool?.name || 'Main Academic Block',
        mainNode?.subtitle || 'Campus Headquarters',
        animated
      )
    );
    handles.push(buildStaffVilla(tex));
    handles.push(buildFinanceAtrium(tex));
    handles.push(buildComplaintsLodge(tex));

    const classNodes = snapshotRef.current.nodes.filter((n) => n.kind === 'class');
    classNodes.forEach((clsNode, idx) => {
      const pos = getClassPavilionPosition(idx, classNodes.length);
      const faceRight = pos[0] < 0;
      handles.push(
        buildClassPavilion(tex, clsNode.id, clsNode.title, clsNode.subtitle, pos, faceRight)
      );
    });

    const proxyMeshes: THREE.Mesh[] = [];
    const handleMap = new Map<string, CampusBuildingHandle>();
    handles.forEach((h) => {
      scene.add(h.group);
      proxyMeshes.push(h.proxyMesh);
      handleMap.set(h.id, h);
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Layer-1 Raycasting (fast proxy hits)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointerNdc = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      updatePointerNdc(ev);
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(proxyMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.campusId as string | undefined;
        const node = hitId ? snapshotRef.current.nodes.find((n) => n.id === hitId) : undefined;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredTitle((prev) => (prev === (node?.title || null) ? prev : node?.title || null));
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredTitle((prev) => (prev === null ? prev : null));
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return;
      updatePointerNdc(ev);
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(proxyMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.campusId as string | undefined;
        if (hitId) {
          setSelectedId(hitId);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver keeps canvas razor-sharp
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Frame pacing loop (GPU rAF vs WebGL2 fenceSync + pause for software WebGL)
    let disposed = false;
    let rafId = 0;
    let pauseTimer = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterSoftwareDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          if (!sync) {
            pauseTimer = window.setTimeout(cb, 80);
            return;
          }
          const res = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (res === gl.SIGNALED) {
            gl.deleteSync(sync);
            pauseTimer = window.setTimeout(cb, 80);
          } else {
            pauseTimer = window.setTimeout(poll, 16);
          }
        };
        pauseTimer = window.setTimeout(poll, 16);
      } else {
        pauseTimer = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // 1. Smooth time-of-day lighting & fog transitions
      const pal = TIME_PALETTES[timeRef.current];
      const bg = scene.background as THREE.Color;
      _targetColor.setHex(pal.sky);
      bg.lerp(_targetColor, 1 - Math.exp(-3.5 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(bg);
        scene.fog.density = THREE.MathUtils.damp(scene.fog.density, pal.fogDensity, 3.5, dt);
      }
      sun.position.x = THREE.MathUtils.damp(sun.position.x, pal.sunPos[0], 3.0, dt);
      sun.position.y = THREE.MathUtils.damp(sun.position.y, pal.sunPos[1], 3.0, dt);
      sun.position.z = THREE.MathUtils.damp(sun.position.z, pal.sunPos[2], 3.0, dt);
      _targetColor.setHex(pal.sunColor);
      sun.color.lerp(_targetColor, 1 - Math.exp(-3.5 * dt));
      sun.intensity = THREE.MathUtils.damp(sun.intensity, pal.sunIntensity, 3.5, dt);
      hemi.intensity = THREE.MathUtils.damp(hemi.intensity, pal.hemiIntensity, 3.5, dt);
      rim.intensity = THREE.MathUtils.damp(rim.intensity, pal.rimIntensity, 3.5, dt);
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        pal.exposure,
        3.5,
        dt
      );

      // 2. Smooth camera preset damping
      if (presetGoalRef.current.active) {
        _camGoalPos.set(...presetGoalRef.current.pos);
        _camGoalTarget.set(...presetGoalRef.current.target);
        camera.position.lerp(_camGoalPos, 1 - Math.exp(-4.8 * dt));
        controls.target.lerp(_camGoalTarget, 1 - Math.exp(-4.8 * dt));
        if (
          camera.position.distanceToSquared(_camGoalPos) < 0.04 &&
          controls.target.distanceToSquared(_camGoalTarget) < 0.04
        ) {
          presetGoalRef.current.active = false;
        }
      }
      controls.update();

      // 3. Smooth data lens beacon scaling, color & selection ring opacity
      const curLens = lensRef.current;
      const selId = selectedIdRef.current;
      snapshotRef.current.nodes.forEach((node) => {
        const h = handleMap.get(node.id);
        if (!h) return;
        const score = node.scores[curLens];
        const targetHex = scoreToHex(score, curLens);
        _color.setHex(targetHex);
        const lerpAlpha = 1 - Math.exp(-5.0 * dt);
        h.beaconMat.color.lerp(_color, lerpAlpha);
        h.beaconMat.emissive.lerp(_color, lerpAlpha);

        const targetScaleY = curLens === 'overview' ? 0.95 : 0.45 + score * 1.45;
        h.beaconSpire.scale.y = THREE.MathUtils.damp(h.beaconSpire.scale.y, targetScaleY, 5.2, dt);
        h.beaconRing.rotation.z += dt * (node.id === selId ? 1.4 : 0.45);

        const ringMat = h.selectionRing.material as THREE.MeshBasicMaterial;
        const targetOp = node.id === selId ? 0.78 : 0.0;
        ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, targetOp, 7.5, dt);
      });

      // 4. Subtle waving pennant flag on the Main Academic Block
      if (animated.flagMesh && animated.flagBasePositions) {
        const attr = animated.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
        const base = animated.flagBasePositions;
        for (let i = 0; i < attr.count; i += 1) {
          const bx = base[i * 3];
          const by = base[i * 3 + 1];
          const amp = (bx / 1.85) * 0.14;
          const zWave = Math.sin(bx * 3.1 - elapsed * 4.2 + by * 0.8) * amp;
          attr.setZ(i, zWave);
        }
        attr.needsUpdate = true;
      }

      // 5. Central fountain animated concentric ripple rings
      animated.fountainRings.forEach((ring) => {
        const phase = ((elapsed * 0.45 + (ring.userData.phase as number)) % 1);
        const sc = 0.95 + phase * 1.75;
        ring.scale.set(sc, sc, 1);
        const rMat = ring.material as THREE.MeshBasicMaterial;
        rMat.opacity = (1 - phase) * 0.48;
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterSoftwareDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (pauseTimer) window.clearTimeout(pauseTimer);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeHierarchy(scene);
      tex.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Rebuild scene only when the class list or school name structurally changes.
    // Live KPI updates flow smoothly through snapshotRef without recreating WebGL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classesKey]);

  const selectedNode =
    snapshot.nodes.find((n) => n.id === selectedId) || snapshot.nodes[0];
  const canOpenSelectedRoute = selectedNode
    ? canRoleOpenRoute(appUser?.role, selectedNode.route)
    : false;

  if (webglError) {
    return (
      <div className="fixed inset-0 bg-[#09101E] text-white flex flex-col items-center justify-center p-6 text-center gap-4">
        <h1 className="font-display text-2xl font-bold">3D Campus View Unavailable</h1>
        <p className="text-sm text-slate-300 max-w-md">{webglError}</p>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-xl cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#09101E] select-none">
      {/* Full-bleed WebGL Mount */}
      <div ref={mountRef} className="fixed inset-0" />

      {/* Top-left compact navigation & live KPI bar (solid/alpha surface, NO backdrop-filter over WebGL) */}
      {!zenHidden && (
        <div className="fixed top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2.5 bg-[#09101E]/90 border border-slate-700/80 text-white rounded-2xl px-3.5 py-2 shadow-xl">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300 hover:text-teal-200 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Dashboard
            </button>
            <span className="h-4 w-px bg-slate-700" />
            <div>
              <p className="text-xs font-bold leading-tight">
                {activeSchool?.name || 'School Campus'} · 3D Twin
              </p>
              <p className="text-[11px] text-slate-300 leading-tight">
                {snapshot.summary.studentsCount} Students ·{' '}
                {snapshot.summary.attendancePct !== null
                  ? `${snapshot.summary.attendancePct}% Present`
                  : 'No Att. Yet'}{' '}
                · {snapshot.summary.feeCollectionPct}% Fees
              </p>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {hoveredTitle && (
              <div className="hidden sm:block bg-[#09101E]/90 border border-teal-500/45 text-teal-200 text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg">
                {hoveredTitle}
              </div>
            )}
            <button
              type="button"
              onClick={() => setZenHidden(true)}
              title="Hide controls (H)"
              className="inline-flex items-center gap-1.5 bg-[#09101E]/90 hover:bg-[#111c33] border border-slate-700/80 text-slate-200 text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Zen</span>
            </button>
          </div>
        </div>
      )}

      {/* Restore UI button in Zen mode */}
      {zenHidden && (
        <button
          type="button"
          onClick={() => setZenHidden(false)}
          className="fixed bottom-4 right-4 z-20 inline-flex items-center gap-1.5 bg-[#09101E]/90 hover:bg-[#111c33] border border-slate-700/80 text-white text-xs font-semibold rounded-xl px-3.5 py-2 shadow-xl cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-teal-300" />
          Show Controls (H)
        </button>
      )}

      {/* Compact Collapsible Bottom Control Dock (NO backdrop-filter over WebGL) */}
      {!zenHidden && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(96vw,1080px)]">
          <div className="bg-[#09101E]/92 border border-slate-700/80 rounded-2xl shadow-2xl text-white overflow-hidden">
            {/* Compact selected building bar + collapse toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${statusPillClass(
                    selectedNode.status
                  )}`}
                >
                  {selectedNode.status === 'good'
                    ? 'Healthy'
                    : selectedNode.status === 'warn'
                    ? 'Watch'
                    : 'Action'}
                </span>
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-bold text-white truncate">
                    {selectedNode.title}
                  </span>
                  <span className="hidden md:inline text-xs text-slate-400 ml-2">
                    {selectedNode.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs pl-1">
                  <span>
                    <span className="text-slate-400">{selectedNode.primaryStatLabel}: </span>
                    <strong className="text-teal-200 tabular-nums">
                      {selectedNode.primaryStatValue}
                    </strong>
                  </span>
                  <span>
                    <span className="text-slate-400">{selectedNode.secondaryStatLabel}: </span>
                    <strong className="text-white tabular-nums">
                      {selectedNode.secondaryStatValue}
                    </strong>
                  </span>
                  {selectedNode.tertiaryStatLabel && (
                    <span className="hidden sm:inline">
                      <span className="text-slate-400">{selectedNode.tertiaryStatLabel}: </span>
                      <strong className="text-white tabular-nums">
                        {selectedNode.tertiaryStatValue}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canOpenSelectedRoute ? (
                  <button
                    type="button"
                    onClick={() => navigate(selectedNode.route)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg transition-colors cursor-pointer"
                  >
                    {selectedNode.routeLabel}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700 rounded-lg">
                    <Lock className="w-3 h-3" />
                    Restricted
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setDockExpanded((v) => !v)}
                  aria-label={dockExpanded ? 'Collapse dock' : 'Expand dock'}
                  className="p-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  {dockExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Expandable controls row: Data Lens · Camera Presets · Time of Day */}
            {dockExpanded && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px]">
                {/* Data Lens */}
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    Lens
                  </span>
                  {LENS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLens(opt.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        lens === opt.id
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Camera Presets */}
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    View
                  </span>
                  {CAMERA_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPreset(p.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        activePreset === p.id
                          ? 'bg-white text-[#09101E]'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {/* Time of Day */}
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'morning', label: 'Morning', icon: Sunrise },
                      { id: 'noon', label: 'Noon', icon: Sun },
                      { id: 'golden', label: 'Golden', icon: Moon },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTimeOfDay(t.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                          timeOfDay === t.id
                            ? 'bg-amber-500/90 text-[#09101E]'
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span className="hidden sm:inline">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
