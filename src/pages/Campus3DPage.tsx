import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Crosshair,
  DoorOpen,
  Eye,
  EyeOff,
  ListFilter,
  Lock,
  Moon,
  RotateCcw,
  Sun,
  Sunrise,
  Tag,
  X,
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
  buildClouds,
  buildComplaintsLodge,
  buildEntryGateArch,
  buildFinanceAtrium,
  buildInstancedTreesAndLamps,
  buildLabAndCafeteria,
  buildLibraryHall,
  buildMainAcademicBlock,
  buildSchoolBus,
  buildSkyDome,
  buildStaffVilla,
  getClassPavilionPosition,
  type AnimatedCampusParts,
  type CampusBuildingHandle,
} from '../three/campusModels';
import {
  buildCampusLifeActors,
  buildClassroomInterior,
  updateCampusLife,
  updateClassroomInterior,
  type CampusLifeRegistry,
  type ClassroomInteriorHandle,
} from '../three/campusActors';
import { createCampusTextures, type CampusTextureLibrary } from '../three/campusTextures';

interface TimePalette {
  topSky: number;
  horizonSky: number;
  sunPos: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimIntensity: number;
  fogDensity: number;
  exposure: number;
}

const TIME_PALETTES: Record<CampusTimeOfDay, TimePalette> = {
  morning: {
    topSky: 0x5696d1,
    horizonSky: 0xd8e8f5,
    sunPos: [30, 22, 22],
    sunColor: 0xfff1dc,
    sunIntensity: 2.35,
    hemiSky: 0xdbeafe,
    hemiGround: 0x4d6b4c,
    hemiIntensity: 1.15,
    rimIntensity: 0.55,
    fogDensity: 0.0056,
    exposure: 1.08,
  },
  noon: {
    topSky: 0x3b82c4,
    horizonSky: 0xcbe2f4,
    sunPos: [16, 40, 14],
    sunColor: 0xffffff,
    sunIntensity: 2.65,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x527350,
    hemiIntensity: 1.25,
    rimIntensity: 0.48,
    fogDensity: 0.0046,
    exposure: 1.04,
  },
  golden: {
    topSky: 0x4a5582,
    horizonSky: 0xf4bd90,
    sunPos: [-36, 12, 24],
    sunColor: 0xffc082,
    sunIntensity: 2.55,
    hemiSky: 0xfde6c4,
    hemiGround: 0x434d44,
    hemiIntensity: 0.92,
    rimIntensity: 0.72,
    fogDensity: 0.0064,
    exposure: 1.1,
  },
};

const LENS_OPTIONS: Array<{ id: CampusLens; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'academics', label: 'Academics' },
  { id: 'fees', label: 'Fees' },
  { id: 'complaints', label: 'Complaints' },
];

const LESSON_TOPICS = ['Mathematics', 'Science', 'English', 'Social Studies'] as const;

const CLASSROOM_CAM_POS: [number, number, number] = [0.2, 3.05, 8.6];
const CLASSROOM_CAM_TARGET: [number, number, number] = [0, 1.85, -1.8];

const _color = new THREE.Color();
const _targetColor = new THREE.Color();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _proj = new THREE.Vector3();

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

function statusDotHex(score: number, lens: CampusLens): string {
  if (lens === 'overview') return '#14b8a6';
  if (score >= 0.78) return '#10b981';
  if (score >= 0.55) return '#f59e0b';
  return '#ef4444';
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
  const labelRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const texRef = useRef<CampusTextureLibrary | null>(null);
  const campusRootRef = useRef<THREE.Group | null>(null);
  const classroomRootRef = useRef<THREE.Group | null>(null);
  const classGroupRef = useRef<THREE.Group | null>(null);
  const classroomHandleRef = useRef<ClassroomInteriorHandle | null>(null);
  const campusLifeRef = useRef<CampusLifeRegistry | null>(null);
  const staticHandlesRef = useRef<CampusBuildingHandle[]>([]);
  const classHandlesRef = useRef<CampusBuildingHandle[]>([]);
  const handleMapRef = useRef<Map<string, CampusBuildingHandle>>(new Map());
  const proxyMeshesRef = useRef<THREE.Mesh[]>([]);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const [viewMode, setViewMode] = useState<'campus' | 'classroom'>('campus');
  const [activeClassId, setActiveClassId] = useState<string>('');
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [activeLessonTopic, setActiveLessonTopic] = useState<string>('Mathematics');

  const [lens, setLens] = useState<CampusLens>('overview');
  const [timeOfDay, setTimeOfDay] = useState<CampusTimeOfDay>('morning');
  const [activePreset, setActivePreset] = useState<CampusCameraPresetId | null>('aerial');
  const [selectedId, setSelectedId] = useState<string>('main_block');
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [zenHidden, setZenHidden] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const snapshot = useMemo(
    () => buildCampusSnapshot(data, studentFlags, activeSchool),
    [data, studentFlags, activeSchool]
  );

  // Structural key covering ALL live classes & section counts (no cap!)
  const classesKey = useMemo(
    () =>
      snapshot.classNodes
        .map((c) => `${c.classId}:${c.title}:${c.sections?.length ?? 1}:${c.wingTier ?? 'primary'}`)
        .join('|'),
    [snapshot.classNodes]
  );

  // Ensure activeClassId / activeSectionId stay valid against live data
  const activeClassNode = useMemo(() => {
    if (activeClassId) {
      const found = snapshot.classNodes.find((n) => n.classId === activeClassId);
      if (found) return found;
    }
    return snapshot.classNodes[0] || null;
  }, [snapshot.classNodes, activeClassId]);

  const activeSectionMeta = useMemo(() => {
    const secs = activeClassNode?.sections || [];
    if (activeSectionId) {
      const found = secs.find((s) => s.id === activeSectionId);
      if (found) return found;
    }
    return (
      secs[0] || {
        id: 'default',
        name: 'A',
        studentCount: activeClassNode?.studentCount ?? 12,
        teacherName: 'Class Teacher',
        attendancePct: null,
      }
    );
  }, [activeClassNode, activeSectionId]);

  const viewModeRef = useRef(viewMode);
  const lensRef = useRef(lens);
  const timeRef = useRef(timeOfDay);
  const selectedIdRef = useRef(selectedId);
  const showLabelsRef = useRef(showLabels);
  const zenHiddenRef = useRef(zenHidden);
  const snapshotRef = useRef(snapshot);
  const schoolNameRef = useRef(activeSchool?.name || 'School Campus');
  const lastCampusCamRef = useRef<{ pos: [number, number, number]; target: [number, number, number] }>({
    pos: CAMERA_PRESETS[0].position,
    target: CAMERA_PRESETS[0].target,
  });
  const presetGoalRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS[0].position,
    target: CAMERA_PRESETS[0].target,
  });

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);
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
    showLabelsRef.current = showLabels;
  }, [showLabels]);
  useEffect(() => {
    zenHiddenRef.current = zenHidden;
  }, [zenHidden]);
  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);
  useEffect(() => {
    schoolNameRef.current = activeSchool?.name || 'School Campus';
  }, [activeSchool?.name]);

  const focusBuilding = useCallback((id: string) => {
    setSelectedId(id);
    setActivePreset(null);
    const h = handleMapRef.current.get(id);
    if (!h) return;
    presetGoalRef.current = {
      active: true,
      pos: [
        h.worldCenter.x + h.cameraOffset[0],
        h.worldCenter.y + h.cameraOffset[1],
        h.worldCenter.z + h.cameraOffset[2],
      ],
      target: [h.worldCenter.x, h.worldCenter.y, h.worldCenter.z],
    };
  }, []);

  const enterClassroom = useCallback((classId?: string, sectionId?: string) => {
    const classNodes = snapshotRef.current.classNodes;
    if (classNodes.length === 0) return;
    const chosen = classNodes.find((c) => c.classId === classId) || classNodes[0];
    if (!chosen || !chosen.classId) return;
    const sec = chosen.sections?.find((s) => s.id === sectionId) || chosen.sections?.[0];

    // Save current campus orbit position before stepping inside
    if (cameraRef.current && controlsRef.current && viewModeRef.current === 'campus') {
      lastCampusCamRef.current = {
        pos: [
          cameraRef.current.position.x,
          cameraRef.current.position.y,
          cameraRef.current.position.z,
        ],
        target: [
          controlsRef.current.target.x,
          controlsRef.current.target.y,
          controlsRef.current.target.z,
        ],
      };
    }

    setActiveClassId(chosen.classId);
    setActiveSectionId(sec?.id || 'default');
    setSelectedId(chosen.id);
    setDrawerOpen(false);
    setViewMode('classroom');

    if (controlsRef.current && cameraRef.current) {
      controlsRef.current.minDistance = 4.2;
      controlsRef.current.maxDistance = 16.5;
      controlsRef.current.maxPolarAngle = Math.PI / 2 - 0.04;
      cameraRef.current.position.set(...CLASSROOM_CAM_POS);
      controlsRef.current.target.set(...CLASSROOM_CAM_TARGET);
      controlsRef.current.update();
      presetGoalRef.current.active = false;
    }
  }, []);

  const exitClassroom = useCallback(() => {
    setViewMode('campus');
    if (controlsRef.current && cameraRef.current) {
      controlsRef.current.minDistance = 10;
      controlsRef.current.maxDistance = 88;
      controlsRef.current.maxPolarAngle = Math.PI / 2 - 0.07;
      cameraRef.current.position.set(...lastCampusCamRef.current.pos);
      controlsRef.current.target.set(...lastCampusCamRef.current.target);
      controlsRef.current.update();
      presetGoalRef.current.active = false;
    }
  }, []);

  const handleSelectPreset = useCallback((presetId: CampusCameraPresetId) => {
    const found = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    if (viewModeRef.current === 'classroom') {
      exitClassroom();
    }
    setActivePreset(presetId);
    presetGoalRef.current = {
      active: true,
      pos: found.position,
      target: found.target,
    };
  }, [exitClassroom]);

  // Keyboard shortcuts: H = Zen mode, R = Reset view, L = Labels, Esc = Exit Classroom / Zen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === 'h') setZenHidden((prev) => !prev);
      else if (k === 'r') {
        if (viewModeRef.current === 'classroom') {
          presetGoalRef.current = {
            active: true,
            pos: CLASSROOM_CAM_POS,
            target: CLASSROOM_CAM_TARGET,
          };
        } else {
          handleSelectPreset('aerial');
        }
      } else if (k === 'l') setShowLabels((prev) => !prev);
      else if (e.key === 'Escape') {
        if (zenHiddenRef.current) setZenHidden(false);
        else if (viewModeRef.current === 'classroom') exitClassroom();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSelectPreset, exitClassroom]);

  // Mount Three.js WebGL scene EXACTLY ONCE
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
    const initPal = TIME_PALETTES[timeRef.current];
    scene.fog = new THREE.FogExp2(initPal.horizonSky, initPal.fogDensity);

    // Procedural Gradient Sky Dome with Sun Disc
    const sky = buildSkyDome();
    sky.uniforms.uTopColor.value.setHex(initPal.topSky);
    sky.uniforms.uHorizonColor.value.setHex(initPal.horizonSky);
    sky.uniforms.uSunColor.value.setHex(initPal.sunColor);
    sky.uniforms.uSunDir.value.set(...initPal.sunPos).normalize();
    scene.add(sky.mesh);

    // Studio Environment Reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.4, 280);
    camera.position.set(...CAMERA_PRESETS[0].position);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS[0].target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 10;
    controls.maxDistance = 88;
    controls.maxPolarAngle = Math.PI / 2 - 0.07;
    controls.update();
    controlsRef.current = controls;

    const onControlStart = () => {
      presetGoalRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point Warm Key / Cool Sky Fill / Rim Light
    const sun = new THREE.DirectionalLight(initPal.sunColor, initPal.sunIntensity);
    sun.position.set(...initPal.sunPos);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 6;
      sun.shadow.camera.far = 140;
      const d = 48;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    scene.add(sun);

    const hemi = new THREE.HemisphereLight(initPal.hemiSky, initPal.hemiGround, initPal.hemiIntensity);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xa5f3fc, initPal.rimIntensity);
    rim.position.set(-22, 16, -28);
    scene.add(rim);

    // Procedural Textures
    const tex = createCampusTextures(renderer.capabilities.getMaxAnisotropy());
    texRef.current = tex;

    // Two clean scene roots sharing ONE WebGL context (zero flicker when entering a classroom!)
    const campusRoot = new THREE.Group();
    campusRoot.name = 'campus_root';
    scene.add(campusRoot);
    campusRootRef.current = campusRoot;

    const classroomRoot = new THREE.Group();
    classroomRoot.name = 'classroom_root';
    classroomRoot.visible = false;
    scene.add(classroomRoot);
    classroomRootRef.current = classroomRoot;

    const animated: AnimatedCampusParts = {
      flagMesh: null,
      flagBasePositions: null,
      fountainRings: [],
      cruisingBus: null,
      clouds: [],
    };

    campusRoot.add(buildClouds(animated));
    const { group: groundsGroup, playgroundHandle } = buildCampusGrounds(tex);
    campusRoot.add(groundsGroup);
    campusRoot.add(buildCentralFountain(tex, animated));
    campusRoot.add(buildEntryGateArch(tex, schoolNameRef.current));
    // Parked school bus at drop-off lane + cruising bus on outer lane
    campusRoot.add(buildSchoolBus(tex, -11.5, 21.8, 0));
    const cruising = buildSchoolBus(tex, 24, 24.9, Math.PI);
    campusRoot.add(cruising);
    animated.cruisingBus = cruising;
    buildInstancedTreesAndLamps(campusRoot);

    // Living Animated Students, Hero Boy Walking Through Gate, Football/Basketball Players & Swings!
    const life = buildCampusLifeActors();
    campusRoot.add(life.group);
    campusLifeRef.current = life;

    // Core Campus Buildings
    const mainNode = snapshotRef.current.nodes.find((n) => n.id === 'main_block');
    const staticHandles: CampusBuildingHandle[] = [
      buildMainAcademicBlock(
        tex,
        schoolNameRef.current,
        mainNode?.subtitle || 'Campus Headquarters',
        animated
      ),
      buildStaffVilla(tex),
      buildLibraryHall(tex),
      buildLabAndCafeteria(tex),
      buildFinanceAtrium(tex),
      buildComplaintsLodge(tex),
      playgroundHandle,
    ];
    staticHandles.forEach((h) => {
      if (h.id !== 'playground') {
        campusRoot.add(h.group);
      }
    });
    staticHandlesRef.current = staticHandles;

    // Dynamic container for ALL Class Wing Pavilions (Nursery → Class 12+)
    const classGroup = new THREE.Group();
    classGroup.name = 'class_wings';
    campusRoot.add(classGroup);
    classGroupRef.current = classGroup;

    // Initial lookup sync
    const map = new Map<string, CampusBuildingHandle>();
    const proxies: THREE.Mesh[] = [];
    staticHandles.forEach((h) => {
      map.set(h.id, h);
      proxies.push(h.proxyMesh);
    });
    handleMapRef.current = map;
    proxyMeshesRef.current = proxies;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Layer-1 Raycasting (hover + single click select + double click enter classroom)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointerNdc = (ev: PointerEvent | MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (viewModeRef.current !== 'campus') {
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      updatePointerNdc(ev);
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(proxyMeshesRef.current, false);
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
      if (viewModeRef.current !== 'campus') return;
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return;
      updatePointerNdc(ev);
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(proxyMeshesRef.current, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.campusId as string | undefined;
        if (hitId) {
          if (selectedIdRef.current === hitId) {
            focusBuilding(hitId);
          } else {
            setSelectedId(hitId);
          }
        }
      }
    };

    const onDoubleClick = (ev: MouseEvent) => {
      if (viewModeRef.current !== 'campus') return;
      updatePointerNdc(ev);
      raycaster.setFromCamera(_ndc, camera);
      const hits = raycaster.intersectObjects(proxyMeshesRef.current, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.campusId as string | undefined;
        const node = hitId ? snapshotRef.current.nodes.find((n) => n.id === hitId) : undefined;
        if (node?.kind === 'class' && node.classId) {
          enterClassroom(node.classId);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);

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

    // Frame pacing loop (rAF on GPUs, fenceSync + pause on software WebGL)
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

      const inClassroom = viewModeRef.current === 'classroom';
      campusRoot.visible = !inClassroom;
      classroomRoot.visible = inClassroom;

      // 1. Time-of-day sky dome, fog, and lighting smooth damping
      const pal = TIME_PALETTES[timeRef.current];
      const dampA = 1 - Math.exp(-3.4 * dt);
      if (inClassroom) {
        _targetColor.setHex(0xeef6f4);
        sky.uniforms.uTopColor.value.lerp(_targetColor, dampA);
        _targetColor.setHex(0xdce8e5);
        sky.uniforms.uHorizonColor.value.lerp(_targetColor, dampA);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(sky.uniforms.uHorizonColor.value);
          scene.fog.density = THREE.MathUtils.damp(scene.fog.density, 0.012, 3.2, dt);
        }
        sun.position.x = THREE.MathUtils.damp(sun.position.x, -12, 3.0, dt);
        sun.position.y = THREE.MathUtils.damp(sun.position.y, 14, 3.0, dt);
        sun.position.z = THREE.MathUtils.damp(sun.position.z, 10, 3.0, dt);
        sun.intensity = THREE.MathUtils.damp(sun.intensity, 1.9, 3.2, dt);
        hemi.intensity = THREE.MathUtils.damp(hemi.intensity, 1.35, 3.2, dt);
        rim.intensity = THREE.MathUtils.damp(rim.intensity, 0.4, 3.2, dt);
        renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure, 1.12, 3.2, dt);
      } else {
        _targetColor.setHex(pal.topSky);
        sky.uniforms.uTopColor.value.lerp(_targetColor, dampA);
        _targetColor.setHex(pal.horizonSky);
        sky.uniforms.uHorizonColor.value.lerp(_targetColor, dampA);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(sky.uniforms.uHorizonColor.value);
          scene.fog.density = THREE.MathUtils.damp(scene.fog.density, pal.fogDensity, 3.2, dt);
        }
        sun.position.x = THREE.MathUtils.damp(sun.position.x, pal.sunPos[0], 3.0, dt);
        sun.position.y = THREE.MathUtils.damp(sun.position.y, pal.sunPos[1], 3.0, dt);
        sun.position.z = THREE.MathUtils.damp(sun.position.z, pal.sunPos[2], 3.0, dt);
        _sunDir.copy(sun.position).normalize();
        sky.uniforms.uSunDir.value.copy(_sunDir);
        _targetColor.setHex(pal.sunColor);
        sun.color.lerp(_targetColor, dampA);
        sky.uniforms.uSunColor.value.copy(sun.color);
        sun.intensity = THREE.MathUtils.damp(sun.intensity, pal.sunIntensity, 3.2, dt);
        hemi.intensity = THREE.MathUtils.damp(hemi.intensity, pal.hemiIntensity, 3.2, dt);
        rim.intensity = THREE.MathUtils.damp(rim.intensity, pal.rimIntensity, 3.2, dt);
        renderer.toneMappingExposure = THREE.MathUtils.damp(
          renderer.toneMappingExposure,
          pal.exposure,
          3.2,
          dt
        );
      }

      // 2. Smooth camera preset / focus glide
      if (presetGoalRef.current.active) {
        _camGoalPos.set(...presetGoalRef.current.pos);
        _camGoalTarget.set(...presetGoalRef.current.target);
        camera.position.lerp(_camGoalPos, 1 - Math.exp(-4.6 * dt));
        controls.target.lerp(_camGoalTarget, 1 - Math.exp(-4.6 * dt));
        if (
          camera.position.distanceToSquared(_camGoalPos) < 0.05 &&
          controls.target.distanceToSquared(_camGoalTarget) < 0.05
        ) {
          presetGoalRef.current.active = false;
        }
      }
      controls.update();

      if (inClassroom) {
        if (classroomHandleRef.current) {
          updateClassroomInterior(classroomHandleRef.current, dt, elapsed);
        }
      } else {
        // 3. Synchronize telemetry halos & architectural fascia colors
        const curLens = lensRef.current;
        const selId = selectedIdRef.current;
        const colorAlpha = 1 - Math.exp(-5.0 * dt);
        snapshotRef.current.nodes.forEach((node) => {
          const h = handleMapRef.current.get(node.id);
          if (!h) return;
          const score = node.scores[curLens];
          _color.setHex(scoreToHex(score, curLens));
          h.accentMats.forEach((m) => {
            m.color.lerp(_color, colorAlpha);
            m.emissive.lerp(_color, colorAlpha);
          });
          h.beaconRing.rotation.z += dt * (node.id === selId ? 1.55 : 0.48);
          const bob = Math.sin(elapsed * 1.9 + h.worldCenter.x * 0.3) * 0.14;
          h.beaconRing.position.y = bob + (node.id === selId ? 0.24 : 0);

          const ringMat = h.selectionRing.material as THREE.MeshBasicMaterial;
          ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, node.id === selId ? 0.8 : 0.0, 7.5, dt);
        });

        // 4. Waving pennant flag
        if (animated.flagMesh && animated.flagBasePositions) {
          const attr = animated.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
          const base = animated.flagBasePositions;
          for (let i = 0; i < attr.count; i += 1) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            const amp = (bx / 1.85) * 0.14;
            attr.setZ(i, Math.sin(bx * 3.1 - elapsed * 4.2 + by * 0.8) * amp);
          }
          attr.needsUpdate = true;
        }

        // 5. Fountain concentric water ripple rings
        animated.fountainRings.forEach((ring) => {
          const phase = (elapsed * 0.45 + (ring.userData.phase as number)) % 1;
          const sc = 0.95 + phase * 1.75;
          ring.scale.set(sc, sc, 1);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.46;
        });

        // 6. Cruising school bus along outer avenue
        if (animated.cruisingBus) {
          animated.cruisingBus.position.x -= dt * 3.2;
          if (animated.cruisingBus.position.x < -58) {
            animated.cruisingBus.position.x = 58;
          }
        }

        // 7. Drifting horizon clouds
        animated.clouds.forEach((c) => {
          c.position.x += dt * (c.userData.speed as number);
          if (c.position.x > 84) c.position.x = -84;
        });

        // 8. Living animated students, hero boy entering gate, playground games & swings
        if (campusLifeRef.current) {
          updateCampusLife(campusLifeRef.current, dt, elapsed);
        }
      }

      renderer.render(scene, camera);

      // 9. Project crisp floating HTML label pins directly via DOM transforms (exterior only)
      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      const visibleLabels = !inClassroom && showLabelsRef.current && !zenHiddenRef.current;
      labelRefs.current.forEach((el, id) => {
        const h = handleMapRef.current.get(id);
        if (!h || !visibleLabels) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }
        _proj.copy(h.labelAnchor).project(camera);
        if (_proj.z < -1 || _proj.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }
        const sx = (_proj.x * 0.5 + 0.5) * cw;
        const sy = (-_proj.y * 0.5 + 0.5) * ch;
        const inView = sx > 36 && sx < cw - 36 && sy > 58 && sy < ch - 110;
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        el.style.opacity = inView ? '1' : '0';
        el.style.pointerEvents = inView ? 'auto' : 'none';
      });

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
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      controls.dispose();
      if (classroomHandleRef.current) {
        classroomHandleRef.current.dispose();
        classroomHandleRef.current = null;
      }
      disposeHierarchy(scene);
      tex.dispose();
      texRef.current = null;
      classGroupRef.current = null;
      campusRootRef.current = null;
      classroomRootRef.current = null;
      campusLifeRef.current = null;
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [focusBuilding, enterClassroom]);

  // Synchronize ALL Class Wing Pavilions IN PLACE whenever classes or sections are added/changed!
  useEffect(() => {
    const classGroup = classGroupRef.current;
    const tex = texRef.current;
    if (!classGroup || !tex) return;

    while (classGroup.children.length > 0) {
      const child = classGroup.children[0];
      classGroup.remove(child);
      disposeHierarchy(child);
    }

    const classNodes = snapshotRef.current.classNodes;
    const nextClassHandles: CampusBuildingHandle[] = [];
    classNodes.forEach((clsNode, idx) => {
      const pos = getClassPavilionPosition(idx, classNodes.length);
      const h = buildClassPavilion(tex, clsNode.id, clsNode.title, clsNode.subtitle, pos, {
        sectionsCount: clsNode.sections?.length ?? 1,
        wingTier: clsNode.wingTier ?? 'primary',
      });
      classGroup.add(h.group);
      nextClassHandles.push(h);
    });
    classHandlesRef.current = nextClassHandles;

    const map = new Map<string, CampusBuildingHandle>();
    const proxies: THREE.Mesh[] = [];
    [...staticHandlesRef.current, ...nextClassHandles].forEach((h) => {
      map.set(h.id, h);
      proxies.push(h.proxyMesh);
    });
    handleMapRef.current = map;
    proxyMeshesRef.current = proxies;
  }, [classesKey]);

  // Build / refresh the furnished 3D Classroom Interior whenever entering or switching class/section/topic
  useEffect(() => {
    const root = classroomRootRef.current;
    const tex = texRef.current;
    if (!root || !tex || viewMode !== 'classroom' || !activeClassNode) return;

    if (classroomHandleRef.current) {
      root.remove(classroomHandleRef.current.group);
      classroomHandleRef.current.dispose();
      classroomHandleRef.current = null;
    }

    const room = buildClassroomInterior(tex, {
      className: activeClassNode.title,
      sectionName: activeSectionMeta.name,
      teacherName: activeSectionMeta.teacherName,
      studentCount: activeSectionMeta.studentCount,
      attPct: activeSectionMeta.attendancePct,
      lessonTopic: activeLessonTopic,
    });
    root.add(room.group);
    classroomHandleRef.current = room;
  }, [viewMode, activeClassNode, activeSectionMeta, activeLessonTopic]);

  const selectedNode =
    snapshot.nodes.find((n) => n.id === selectedId) || snapshot.nodes[0];
  const canOpenSelectedRoute = selectedNode
    ? canRoleOpenRoute(appUser?.role, selectedNode.route)
    : false;

  const drawerRecords = useMemo(() => {
    if (!selectedNode) return [];
    if (selectedNode.kind === 'main') {
      return studentFlags.slice(0, 6).map((f) => ({
        id: f.student.id,
        title: f.student.name,
        meta: f.reasons[0] || 'Needs support review',
        badge: f.severity === 'high' ? 'High Risk' : 'Watch',
        tone: f.severity === 'high' ? 'rose' : 'amber',
        route: `/students?student=${f.student.id}`,
      }));
    }
    if (selectedNode.kind === 'staff') {
      return data.leaveRequests
        .filter((l) => l.status === 'pending')
        .slice(0, 6)
        .map((l) => ({
          id: l.id,
          title: l.staffName,
          meta: `${l.leaveType} · ${l.startDate} to ${l.endDate}`,
          badge: 'Pending',
          tone: 'amber',
          route: '/staff?tab=leave',
        }));
    }
    if (selectedNode.kind === 'finance') {
      return data.feePayments
        .filter((f) => f.expectedAmount - f.concessionAmount - f.paidAmount > 0)
        .sort(
          (a, b) =>
            b.expectedAmount - b.concessionAmount - b.paidAmount -
            (a.expectedAmount - a.concessionAmount - a.paidAmount)
        )
        .slice(0, 6)
        .map((f) => ({
          id: f.id,
          title: f.studentName,
          meta: `Due ${f.dueDate}`,
          badge: `₹${Math.max(0, f.expectedAmount - f.concessionAmount - f.paidAmount).toLocaleString('en-IN')}`,
          tone: 'rose',
          route: `/fees?student=${f.studentId}`,
        }));
    }
    if (selectedNode.kind === 'complaints') {
      return data.complaints
        .filter((c) => c.status !== 'Resolved')
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          title: c.subject,
          meta: `${c.ticketNumber} · ${c.parentName}`,
          badge: c.status,
          tone: c.status === 'Escalated' ? 'rose' : 'amber',
          route: `/complaints?ticket=${c.id}`,
        }));
    }
    if (selectedNode.kind === 'class' && selectedNode.classId) {
      return data.students
        .filter((s) => s.classId === selectedNode.classId)
        .slice(0, 12)
        .map((s) => {
          const flagged = studentFlags.some((f) => f.student.id === s.id);
          return {
            id: s.id,
            title: s.name,
            meta: `Roll ${s.rollNo} · ${s.guardianName}`,
            badge: flagged ? 'Flagged' : s.status,
            tone: flagged ? 'rose' : 'emerald',
            route: `/students?student=${s.id}`,
          };
        });
    }
    if (selectedNode.kind === 'library' || selectedNode.kind === 'lab_canteen') {
      return snapshot.classNodes.slice(0, 6).map((c) => ({
        id: c.id,
        title: c.title,
        meta: c.subtitle,
        badge: c.primaryStatValue,
        tone: 'emerald',
        route: `/students?classId=${c.classId}`,
      }));
    }
    if (selectedNode.kind === 'playground') {
      return [
        {
          id: 'pg_fb',
          title: 'Mini Football Pitch',
          meta: '4 Students playing · Active match',
          badge: 'Live',
          tone: 'emerald',
          route: '/students?tab=attendance',
        },
        {
          id: 'pg_bb',
          title: 'Basketball Court',
          meta: '2 Students practicing drills',
          badge: 'Live',
          tone: 'emerald',
          route: '/students?tab=attendance',
        },
        {
          id: 'pg_sw',
          title: 'Junior Swing Area',
          meta: 'Adjacent primary play lawn',
          badge: 'Open',
          tone: 'emerald',
          route: '/students?tab=attendance',
        },
      ];
    }
    return [];
  }, [
    selectedNode,
    studentFlags,
    data.leaveRequests,
    data.feePayments,
    data.complaints,
    data.students,
    snapshot.classNodes,
  ]);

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

      {/* Crisp 3D-Projected Building Labels (exterior campus only, zero backdrop-filter) */}
      <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden">
        {snapshot.nodes.map((node) => {
          const isSelected = node.id === selectedNode.id;
          const swatch = statusDotHex(node.scores[lens], lens);
          const isClass = node.kind === 'class';
          return (
            <button
              key={node.id}
              type="button"
              ref={(el) => {
                if (el) labelRefs.current.set(node.id, el);
                else labelRefs.current.delete(node.id);
              }}
              onClick={() => focusBuilding(node.id)}
              onDoubleClick={() => {
                if (isClass && node.classId) enterClassroom(node.classId);
              }}
              style={{ opacity: 0 }}
              className={`absolute top-0 left-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold tracking-tight whitespace-nowrap border shadow-lg transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-white text-[#09101E] border-teal-400'
                  : 'bg-[#09101E]/90 text-white border-slate-600/80 hover:border-teal-400'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: swatch }}
              />
              <span>{node.title.length > 15 ? `${node.title.slice(0, 14)}…` : node.title}</span>
              {lens !== 'overview' && (
                <span className={`tabular-nums ${isSelected ? 'text-teal-700' : 'text-teal-300'}`}>
                  {Math.round(node.scores[lens] * 100)}%
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Top Navigation & Live KPI Badge (NO backdrop-filter over WebGL) */}
      {!zenHidden && (
        <div className="fixed top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2.5 bg-[#09101E]/92 border border-slate-700/80 text-white rounded-2xl px-3.5 py-2 shadow-xl">
            {viewMode === 'classroom' ? (
              <button
                type="button"
                onClick={exitClassroom}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300 hover:text-teal-200 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Campus
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300 hover:text-teal-200 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Dashboard
              </button>
            )}
            <span className="h-4 w-px bg-slate-700" />
            <div>
              {viewMode === 'classroom' && activeClassNode ? (
                <>
                  <p className="font-display text-xs font-bold leading-tight">
                    {activeClassNode.title} · Section {activeSectionMeta.name}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-tight tabular-nums">
                    {activeSectionMeta.teacherName} · {activeSectionMeta.studentCount} Students ·{' '}
                    {activeSectionMeta.attendancePct !== null
                      ? `${activeSectionMeta.attendancePct}% Present`
                      : 'Att. Live'}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-xs font-bold leading-tight">
                    {activeSchool?.name || 'School Campus'} · 3D Twin
                  </p>
                  <p className="text-[11px] text-slate-300 leading-tight tabular-nums">
                    {snapshot.summary.classesCount} Classes · {snapshot.summary.sectionsCount} Sections ·{' '}
                    {snapshot.summary.studentsCount} Students
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {viewMode === 'campus' && hoveredTitle && (
              <div className="hidden md:block bg-[#09101E]/92 border border-teal-500/45 text-teal-200 text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg">
                {hoveredTitle}
              </div>
            )}
            {viewMode === 'campus' && snapshot.classNodes.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  enterClassroom(
                    selectedNode.kind === 'class' ? selectedNode.classId : undefined
                  )
                }
                className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-500 border border-teal-400/50 text-white text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg cursor-pointer"
              >
                <DoorOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Enter Classroom</span>
              </button>
            )}
            {viewMode === 'campus' && (
              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                title="Toggle labels (L)"
                className={`inline-flex items-center gap-1.5 border text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg cursor-pointer ${
                  showLabels
                    ? 'bg-teal-600/90 border-teal-400/50 text-white'
                    : 'bg-[#09101E]/92 border-slate-700/80 text-slate-200 hover:bg-[#111c33]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Labels</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'classroom') {
                  presetGoalRef.current = {
                    active: true,
                    pos: CLASSROOM_CAM_POS,
                    target: CLASSROOM_CAM_TARGET,
                  };
                } else {
                  handleSelectPreset('aerial');
                }
              }}
              title="Reset camera (R)"
              className="inline-flex items-center gap-1.5 bg-[#09101E]/92 hover:bg-[#111c33] border border-slate-700/80 text-slate-200 text-xs font-semibold rounded-xl px-2.5 py-1.5 shadow-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZenHidden(true)}
              title="Hide controls (H)"
              className="inline-flex items-center gap-1.5 bg-[#09101E]/92 hover:bg-[#111c33] border border-slate-700/80 text-slate-200 text-xs font-semibold rounded-xl px-3 py-1.5 shadow-lg cursor-pointer"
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
          className="fixed bottom-4 right-4 z-20 inline-flex items-center gap-1.5 bg-[#09101E]/92 hover:bg-[#111c33] border border-slate-700/80 text-white text-xs font-semibold rounded-xl px-3.5 py-2 shadow-xl cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-teal-300" />
          Show Controls (H)
        </button>
      )}

      {/* ── Exterior Campus Bottom Control Dock ── */}
      {!zenHidden && viewMode === 'campus' && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(96vw,1120px)]">
          <div className="bg-[#09101E]/92 border border-slate-700/80 rounded-2xl shadow-2xl text-white overflow-hidden">
            {/* Selected Building Strip */}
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
                  <span className="font-display text-xs sm:text-sm font-bold text-white truncate">
                    {selectedNode.title}
                  </span>
                  <span className="hidden md:inline text-xs text-slate-400 ml-2">
                    {selectedNode.subtitle}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs pl-1">
                  <span>
                    <span className="text-slate-400">{selectedNode.primaryStatLabel}: </span>
                    <strong className="font-display text-teal-200 tabular-nums">
                      {selectedNode.primaryStatValue}
                    </strong>
                  </span>
                  <span>
                    <span className="text-slate-400">{selectedNode.secondaryStatLabel}: </span>
                    <strong className="font-display text-white tabular-nums">
                      {selectedNode.secondaryStatValue}
                    </strong>
                  </span>
                  {selectedNode.tertiaryStatLabel && (
                    <span className="hidden sm:inline">
                      <span className="text-slate-400">{selectedNode.tertiaryStatLabel}: </span>
                      <strong className="font-display text-white tabular-nums">
                        {selectedNode.tertiaryStatValue}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {selectedNode.kind === 'class' && selectedNode.classId && (
                  <button
                    type="button"
                    onClick={() => enterClassroom(selectedNode.classId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg transition-colors cursor-pointer"
                  >
                    <DoorOpen className="w-3.5 h-3.5" />
                    Enter Class
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                    drawerOpen
                      ? 'bg-teal-600/25 text-teal-200 border border-teal-400/40'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                  }`}
                >
                  <ListFilter className="w-3 h-3 text-teal-300" />
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => focusBuilding(selectedNode.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <Crosshair className="w-3 h-3 text-teal-300" />
                  Focus
                </button>
                {canOpenSelectedRoute ? (
                  <button
                    type="button"
                    onClick={() => navigate(selectedNode.route)}
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-teal-200 border border-slate-700 rounded-lg transition-colors cursor-pointer"
                  >
                    {selectedNode.routeLabel}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700 rounded-lg">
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

            {/* Expandable Controls Row */}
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

      {/* ── Inside Classroom Bottom Control Dock ── */}
      {!zenHidden && viewMode === 'classroom' && activeClassNode && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(96vw,1080px)]">
          <div className="bg-[#09101E]/94 border border-slate-700/80 rounded-2xl shadow-2xl text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Class & Section Pickers */}
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                <select
                  aria-label="Select class"
                  value={activeClassNode.classId || ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const nextNode = snapshot.classNodes.find((c) => c.classId === nextId);
                    setActiveClassId(nextId);
                    setActiveSectionId(nextNode?.sections?.[0]?.id || 'default');
                  }}
                  className="bg-slate-800 border border-slate-600 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5 outline-none focus:border-teal-400 cursor-pointer"
                >
                  {snapshot.classNodes.map((c) => (
                    <option key={c.id} value={c.classId}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5">
                  Sec
                </span>
                {(activeClassNode.sections || []).map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSectionId(sec.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      activeSectionMeta.id === sec.id
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {sec.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Lesson Topic Switcher */}
            <div className="flex items-center gap-1 overflow-x-auto">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Lesson
              </span>
              {LESSON_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setActiveLessonTopic(topic)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    activeLessonTopic === topic
                      ? 'bg-white text-[#09101E]'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {topic === 'Social Studies' ? 'Social' : topic}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sleek Live Building Detail Drawer */}
      {!zenHidden && viewMode === 'campus' && drawerOpen && selectedNode && (
        <aside className="fixed top-20 right-4 bottom-28 z-20 w-[min(92vw,320px)] bg-[#09101E]/95 border border-slate-700/80 rounded-2xl shadow-2xl text-white flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                Live Records
              </p>
              <h2 className="font-display text-sm font-bold truncate">{selectedNode.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close detail drawer"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {selectedNode.kind === 'class' && selectedNode.classId && (
            <div className="p-3 border-b border-slate-800 bg-slate-900/60">
              <button
                type="button"
                onClick={() => enterClassroom(selectedNode.classId)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold bg-teal-600 hover:bg-teal-500 text-white rounded-xl transition-colors cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                Enter {selectedNode.title} Classroom
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {drawerRecords.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                No urgent items for this zone right now.
              </div>
            ) : (
              drawerRecords.map((rec) => {
                const badgeClass =
                  rec.tone === 'rose'
                    ? 'bg-rose-500/20 text-rose-200 border-rose-400/35'
                    : rec.tone === 'amber'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                    : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35';
                const allowed = canRoleOpenRoute(appUser?.role, rec.route);
                return (
                  <button
                    key={rec.id}
                    type="button"
                    disabled={!allowed}
                    onClick={() => allowed && navigate(rec.route)}
                    className={`w-full text-left p-2.5 rounded-xl border border-slate-800 bg-slate-900/80 transition-colors ${
                      allowed ? 'hover:border-teal-500/50 cursor-pointer' : 'opacity-65 cursor-default'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{rec.title}</span>
                      <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded border tabular-nums ${badgeClass}`}>
                        {rec.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 truncate">{rec.meta}</p>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
