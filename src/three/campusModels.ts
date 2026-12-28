import * as THREE from 'three';
import type { CampusTextureLibrary } from './campusTextures';

export interface CampusBuildingHandle {
  id: string;
  group: THREE.Group;
  accentMats: THREE.MeshStandardMaterial[];
  beaconRing: THREE.Mesh;
  proxyMesh: THREE.Mesh;
  selectionRing: THREE.Mesh;
  labelAnchor: THREE.Vector3;
  cameraOffset: [number, number, number];
  worldCenter: THREE.Vector3;
  baseBeaconY: number;
}

export interface AnimatedCampusParts {
  flagMesh: THREE.Mesh | null;
  flagBasePositions: Float32Array | null;
  fountainRings: THREE.Mesh[];
  cruisingBus: THREE.Group | null;
  clouds: THREE.Group[];
}

function addShadow(
  parent: THREE.Object3D,
  tex: CampusTextureLibrary,
  width: number,
  depth: number,
  x = 0,
  z = 0,
  y = 0.04
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** Framed single-sided plaque so rear views never show mirrored text. */
function createFramedPlaque(
  tex: CampusTextureLibrary,
  title: string,
  subtitle: string | undefined,
  width: number,
  height: number
): THREE.Group {
  const holder = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.36,
    metalness: 0.65,
  });
  const back = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.14), frameMat);
  back.castShadow = true;
  holder.add(back);

  const plaqueTex = tex.createPlaque(title, subtitle);
  const faceMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.32,
    metalness: 0.15,
    emissive: 0x0b1220,
    emissiveMap: plaqueTex,
    emissiveIntensity: 0.28,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.06, height - 0.06), faceMat);
  face.position.z = 0.075;
  holder.add(face);
  return holder;
}

/** Architectural rooftop telemetry halo. */
function createMetricHalo(
  x: number,
  y: number,
  z: number,
  radius: number,
  initialColor = 0x0d9488
): {
  haloGroup: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  beaconRing: THREE.Mesh;
} {
  const haloGroup = new THREE.Group();
  haloGroup.position.set(x, y, z);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.5,
  });

  const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.075, 12, 48), beaconMat);
  beaconRing.rotation.x = Math.PI / 2;
  haloGroup.add(beaconRing);

  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), beaconMat);
  coreGem.position.y = 0.48;
  beaconRing.add(coreGem);

  return { haloGroup, beaconMat, beaconRing };
}

function createSelectionRing(width: number, depth: number): THREE.Mesh {
  const radius = Math.max(width, depth) * 0.58;
  const mat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.34, 56), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  return ring;
}

function createProxyBox(
  id: string,
  w: number,
  h: number,
  d: number,
  yCenter: number
): THREE.Mesh {
  const proxy = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  proxy.position.y = yCenter;
  proxy.userData.campusId = id;
  proxy.layers.set(1);
  return proxy;
}

/** Procedural Gradient Sky Dome with directional sun disc glow. */
export function buildSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
} {
  const uniforms = {
    uTopColor: { value: new THREE.Color(0x5b9bd5) },
    uHorizonColor: { value: new THREE.Color(0xd5e6f5) },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSunDir: { value: new THREE.Vector3(28, 22, 20).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 1.15, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.62));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        sky += uSunColor * pow(sunAmt, 24.0) * 0.28;
        sky += uSunColor * pow(sunAmt, 320.0) * 0.85;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(210, 28, 18), mat);
  mesh.name = 'sky_dome';
  return { mesh, uniforms };
}

/** Soft drifting low-poly architectural cloud puffs high above the horizon. */
export function buildClouds(animated: AnimatedCampusParts): THREE.Group {
  const root = new THREE.Group();
  root.name = 'clouds';
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const specs: Array<[number, number, number, number]> = [
    [-58, 38, -56, 1.35],
    [12, 42, -72, 1.65],
    [62, 36, -48, 1.25],
    [-34, 46, -88, 1.9],
    [42, 45, -84, 1.45],
  ];
  specs.forEach(([x, y, z, s], idx) => {
    const c = new THREE.Group();
    c.position.set(x, y, z);
    c.userData.baseX = x;
    c.userData.speed = 0.65 + (idx % 3) * 0.25;
    const offsets: Array<[number, number, number, number]> = [
      [0, 0, 0, 3.8],
      [-3.4, -0.5, 0.6, 2.7],
      [3.6, -0.4, -0.4, 2.9],
      [1.2, 0.9, 0.3, 2.5],
    ];
    offsets.forEach(([ox, oy, oz, r]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      puff.scale.set(1.4, 0.52, 0.9);
      puff.position.set(ox, oy, oz);
      c.add(puff);
    });
    c.scale.setScalar(s);
    root.add(c);
    animated.clouds.push(c);
  });
  return root;
}

/** Grounds, plaza, feeder walkways, Basketball Court, Mini Football Pitch, perimeter hedges & hills. */
export function buildCampusGrounds(tex: CampusTextureLibrary): {
  group: THREE.Group;
  playgroundHandle: CampusBuildingHandle;
} {
  const root = new THREE.Group();
  root.name = 'campus_grounds';

  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 360),
    new THREE.MeshStandardMaterial({
      map: tex.lawnColor,
      roughnessMap: tex.lawnRoughness,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;
  root.add(lawn);

  // Rolling distant horizon hills
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x527d4d,
    roughness: 0.98,
    metalness: 0.0,
  });
  const hills: Array<[number, number, number, number, number]> = [
    [-92, -88, 44, 12.0, 34],
    [-12, -104, 56, 13.5, 36],
    [94, -84, 42, 11.2, 32],
    [-104, 10, 34, 8.2, 42],
    [104, 12, 36, 9.0, 42],
    [-76, 86, 36, 6.8, 28],
    [76, 84, 36, 7.0, 28],
  ];
  hills.forEach(([x, z, rx, ry, rz]) => {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hillMat);
    mound.scale.set(rx, ry, rz);
    mound.position.set(x, -ry * 0.44, z);
    mound.receiveShadow = true;
    root.add(mound);
  });

  const pavingMat = new THREE.MeshStandardMaterial({
    map: tex.pavingColor,
    roughnessMap: tex.pavingRoughness,
    roughness: 0.84,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Central courtyard circular plaza + compass inlay
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.5, 0.08, 56), pavingMat);
  plaza.position.y = 0.04;
  plaza.receiveShadow = true;
  root.add(plaza);

  const compass = new THREE.Mesh(
    new THREE.PlaneGeometry(15.6, 15.6),
    new THREE.MeshBasicMaterial({
      map: tex.compassDecal,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  compass.rotation.x = -Math.PI / 2;
  compass.position.y = 0.085;
  root.add(compass);

  // Connected Avenue Walkways joining EVERY wing, library, lab, playground & North Class Wings
  const paths: Array<[number, number, number, number, number]> = [
    [0, 4.2, 4.2, 31.2, 0.06],         // Central N-S avenue (Gate -> Main Block)
    [0, 2.4, 52.0, 2.8, 0.055],        // Central E-W avenue (Staff <-> Finance <-> Labs)
    [0, -4.8, 36.0, 2.2, 0.055],       // Upper cross-walk in front of Main Block
    [-8.0, 7.2, 16.0, 2.2, 0.055],     // Feeder to Central Library
    [-14.8, 4.8, 2.2, 6.2, 0.055],     // Library <-> E-W Avenue
    [-4.5, 14.4, 6.2, 2.0, 0.055],     // Feeder to Parent Helpdesk Lodge
    [0, 19.6, 11.4, 4.2, 0.055],       // Gate drop-off plaza
    [4.4, 13.4, 5.2, 2.2, 0.055],      // Connector to Basketball Court
    [15.0, 13.4, 1.8, 2.4, 0.055],     // Connector Basketball <-> Football
    [-16.5, -11.8, 2.8, 16.2, 0.055],  // West promenade to North Class Wings
    [16.5, -11.8, 2.8, 16.2, 0.055],   // East promenade to North Class Wings
    [0, -17.6, 70.0, 2.8, 0.055],      // North Class Wings Row 1 Avenue
    [0, -27.4, 70.0, 2.8, 0.055],      // North Class Wings Row 2 Avenue
    [-33.5, -22.5, 2.4, 12.2, 0.055],  // North West cross-connector
    [33.5, -22.5, 2.4, 12.2, 0.055],   // North East cross-connector
    [0, -22.5, 2.6, 12.2, 0.055],      // North Center walkway between rows
  ];
  paths.forEach(([x, z, w, d, h]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pavingMat);
    p.position.set(x, h / 2, z);
    p.receiveShadow = true;
    root.add(p);
  });

  // ── Multi-Sport Basketball Court at (9.4, 0, 13.4) matching campusActors.ts ──
  const courtFrame = new THREE.Mesh(
    new THREE.BoxGeometry(10.0, 0.06, 6.0),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78 })
  );
  courtFrame.position.set(9.4, 0.03, 13.4);
  courtFrame.receiveShadow = true;
  root.add(courtFrame);

  const courtSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(9.4, 5.4),
    new THREE.MeshStandardMaterial({
      map: tex.courtColor,
      roughness: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  courtSurface.rotation.x = -Math.PI / 2;
  courtSurface.position.set(9.4, 0.065, 13.4);
  courtSurface.receiveShadow = true;
  root.add(courtSurface);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.5 });
  [-4.35, 4.35].forEach((ox) => {
    const hGroup = new THREE.Group();
    hGroup.position.set(9.4 + ox, 0.06, 13.4);
    const dir = ox < 0 ? 1 : -1;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.65, 10), poleMat);
    post.position.y = 1.32;
    post.castShadow = true;
    hGroup.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 1.3), boardMat);
    board.position.set(dir * 0.32, 2.5, 0);
    hGroup.add(board);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.03, 8, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(dir * 0.54, 2.3, 0);
    hGroup.add(rim);
    root.add(hGroup);
  });

  // ── Vibrant Mini Football Pitch at (20.6, 0, 13.4) matching campusActors.ts ──
  const pitchFrame = new THREE.Mesh(
    new THREE.BoxGeometry(10.6, 0.06, 6.4),
    new THREE.MeshStandardMaterial({ color: 0x2f6840, roughness: 0.88 })
  );
  pitchFrame.position.set(20.6, 0.03, 13.4);
  pitchFrame.receiveShadow = true;
  root.add(pitchFrame);

  const pitchSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(10.0, 5.8),
    new THREE.MeshStandardMaterial({
      map: tex.footballPitchColor,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  pitchSurface.rotation.x = -Math.PI / 2;
  pitchSurface.position.set(20.6, 0.065, 13.4);
  pitchSurface.receiveShadow = true;
  root.add(pitchSurface);

  // Football Goals & translucent net backplates
  const goalPostMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
  const netMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });
  [-4.85, 4.85].forEach((gx) => {
    const goal = new THREE.Group();
    goal.position.set(20.6 + gx, 0.06, 13.4);
    const outDir = gx < 0 ? -0.45 : 0.45;
    [-0.95, 0.95].forEach((gz) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.25, 8), goalPostMat);
      p.position.set(0, 0.625, gz);
      p.castShadow = true;
      goal.add(p);
    });
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.98, 8), goalPostMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(0, 1.25, 0);
    crossbar.castShadow = true;
    goal.add(crossbar);
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.25), netMat);
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(outDir, 0.625, 0);
    goal.add(backNet);
    root.add(goal);
  });

  // Two-lane Front Asphalt Avenue
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: tex.asphaltColor,
    roughness: 0.9,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const drive = new THREE.Mesh(new THREE.BoxGeometry(126, 0.05, 6.2), asphaltMat);
  drive.position.set(0, 0.025, 23.4);
  drive.receiveShadow = true;
  root.add(drive);

  const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  [20.2, 26.6].forEach((z) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(126, 0.12, 0.28), curbMat);
    curb.position.set(0, 0.06, z);
    curb.receiveShadow = true;
    root.add(curb);
  });

  // Spacious Perimeter Stone Wall + Trimmed Hedge Border enclosing ALL North Class Wings
  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.88,
    metalness: 0.02,
  });
  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x2f6840,
    roughness: 0.94,
    metalness: 0.0,
  });
  const segments: Array<[number, number, number, number]> = [
    [-22.2, 19.5, 33.4, 0.55], // front left
    [22.2, 19.5, 33.4, 0.55],  // front right
    [0, -39.5, 78.4, 0.55],    // back north wall (behind Class Wings)
    [-39.2, -10.0, 0.55, 59.5], // left west wall
    [39.2, -10.0, 0.55, 59.5],  // right east wall
  ];
  segments.forEach(([x, z, w, d]) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.54, d), stoneMat);
    wall.position.set(x, 0.27, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    const hedge = new THREE.Mesh(
      new THREE.BoxGeometry(w > d ? w - 0.5 : 0.72, 0.72, d > w ? d - 0.5 : 0.72),
      hedgeMat
    );
    hedge.position.set(x, 0.86, z);
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    root.add(hedge);
  });

  // Four courtyard benches encircling the fountain
  const benchWood = new THREE.MeshStandardMaterial({ color: 0x7c5439, roughness: 0.78 });
  [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].forEach((a) => {
    const angle = a + Math.PI / 4;
    const bGroup = new THREE.Group();
    bGroup.position.set(Math.cos(angle) * 5.6, 0.08, Math.sin(angle) * 5.6);
    bGroup.rotation.y = -angle + Math.PI / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.54), benchWood);
    seat.position.y = 0.44;
    seat.castShadow = true;
    bGroup.add(seat);
    [-0.72, 0.72].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.48), stoneMat);
      leg.position.set(lx, 0.21, 0);
      leg.castShadow = true;
      bGroup.add(leg);
    });
    root.add(bGroup);
  });

  // Interactive Playground Handle (covers basketball court + football pitch + swing set)
  const pgGroup = new THREE.Group();
  pgGroup.name = 'playground';
  pgGroup.position.set(15.0, 0, 14.2);

  const pgAccentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.5,
  });
  const pgHalo = createMetricHalo(0, 4.1, -0.8, 1.15);
  pgGroup.add(pgHalo.haloGroup);

  const pgRing = createSelectionRing(18.0, 9.0);
  pgRing.position.y = 0.11;
  pgGroup.add(pgRing);

  const pgProxy = createProxyBox('playground', 21.0, 4.2, 8.6, 2.0);
  pgGroup.add(pgProxy);
  root.add(pgGroup);

  const playgroundHandle: CampusBuildingHandle = {
    id: 'playground',
    group: pgGroup,
    accentMats: [pgAccentMat, pgHalo.beaconMat],
    beaconRing: pgHalo.beaconRing,
    proxyMesh: pgProxy,
    selectionRing: pgRing,
    labelAnchor: new THREE.Vector3(15.0, 5.1, 13.4),
    cameraOffset: [15, 10.5, 14],
    worldCenter: new THREE.Vector3(15.0, 1.4, 13.4),
    baseBeaconY: 4.1,
  };

  return { group: root, playgroundHandle };
}

/** Multi-tier LatheGeometry fountain with animated water rings. */
export function buildCentralFountain(
  tex: CampusTextureLibrary,
  animated: AnimatedCampusParts
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'central_fountain';

  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.82,
    metalness: 0.03,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a44a,
    roughness: 0.28,
    metalness: 0.86,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x14b8a6,
    emissive: 0x0f766e,
    emissiveIntensity: 0.24,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });

  addShadow(g, tex, 7.6, 7.6, 0, 0, 0.09);

  const basinProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(3.15, 0.0),
    new THREE.Vector2(3.25, 0.22),
    new THREE.Vector2(3.05, 0.62),
    new THREE.Vector2(3.32, 0.74),
    new THREE.Vector2(3.2, 0.88),
    new THREE.Vector2(2.78, 0.88),
    new THREE.Vector2(2.65, 0.26),
    new THREE.Vector2(0.01, 0.26),
  ];
  const basin = new THREE.Mesh(new THREE.LatheGeometry(basinProfile, 36), stoneMat);
  basin.position.y = 0.08;
  basin.castShadow = true;
  basin.receiveShadow = true;
  g.add(basin);

  const pedProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.76, 0.0),
    new THREE.Vector2(0.42, 0.62),
    new THREE.Vector2(1.22, 1.05),
    new THREE.Vector2(1.08, 1.24),
    new THREE.Vector2(0.32, 1.24),
    new THREE.Vector2(0.24, 2.02),
    new THREE.Vector2(0.56, 2.28),
    new THREE.Vector2(0.14, 2.48),
    new THREE.Vector2(0.01, 2.48),
  ];
  const pedestal = new THREE.Mesh(new THREE.LatheGeometry(pedProfile, 28), stoneMat);
  pedestal.position.y = 0.34;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  g.add(pedestal);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.56, 16), brassMat);
  finial.position.y = 3.04;
  finial.castShadow = true;
  g.add(finial);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(2.72, 2.72, 0.08, 36), waterMat);
  water.position.y = 0.72;
  g.add(water);

  for (let i = 0; i < 2; i += 1) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xccfbf1,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.94, 40), rMat);
    r.rotation.x = -Math.PI / 2;
    r.position.y = 0.78;
    r.userData.phase = i * 0.5;
    g.add(r);
    animated.fountainRings.push(r);
  }

  return g;
}

/** Hero Main Academic Block (pediment, portico frieze plaque, solar panels, clock turret, pennant). */
export function buildMainAcademicBlock(
  tex: CampusTextureLibrary,
  schoolTitle: string,
  subtitle: string,
  animated: AnimatedCampusParts
): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'main_block';
  group.position.set(0, 0, -11.8);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.86,
    metalness: 0.02,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: tex.brickAccentColor,
    roughness: 0.88,
    metalness: 0.02,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.68,
    metalness: 0.14,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.55,
    roughness: 0.34,
    metalness: 0.58,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.24,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: tex.solarColor,
    roughness: 0.22,
    metalness: 0.55,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe2b755,
    roughness: 0.28,
    metalness: 0.86,
  });

  addShadow(group, tex, 18.8, 10.6, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.58, 7.6), wallMat);
  plinth.position.y = 0.29;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const steps = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 1.9), wallMat);
  steps.position.set(0, 0.15, 4.4);
  steps.receiveShadow = true;
  group.add(steps);

  // Double dark-oak entrance doorway where the hero student walks inside
  const entranceDoor = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.5, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.6 })
  );
  entranceDoor.position.set(0, 1.68, 3.16);
  group.add(entranceDoor);

  const core = new THREE.Mesh(new THREE.BoxGeometry(8.2, 5.4, 6.2), wallMat);
  core.position.y = 3.28;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  [-6.0, 6.0].forEach((x) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.2, 5.4), wallMat);
    wing.position.set(x, 2.68, -0.2);
    wing.castShadow = true;
    wing.receiveShadow = true;
    group.add(wing);

    const wingBrick = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.85, 5.44), brickMat);
    wingBrick.position.set(x, 1.0, -0.2);
    group.add(wingBrick);

    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.42, 5.85), slateMat);
    wingRoof.position.set(x, 4.96, -0.2);
    wingRoof.castShadow = true;
    group.add(wingRoof);

    const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.16, 0.16), accentMat);
    wingTrim.position.set(x, 4.74, 2.64);
    group.add(wingTrim);

    const wingGlass = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.6, 0.16), glassMat);
    wingGlass.position.set(x, 2.85, 2.52);
    group.add(wingGlass);

    const solar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 2.2), solarMat);
    solar.position.set(x, 5.45, -0.4);
    solar.rotation.x = 0.22;
    solar.castShadow = true;
    group.add(solar);
  });

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.46, 6.8), slateMat);
  cornice.position.y = 6.18;
  cornice.castShadow = true;
  group.add(cornice);

  const centerGlass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.0, 0.16), glassMat);
  centerGlass.position.set(0, 3.9, 3.12);
  group.add(centerGlass);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.36, 2.0), slateMat);
  canopy.position.set(0, 4.92, 3.9);
  canopy.castShadow = true;
  group.add(canopy);

  const canopyBand = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.14, 0.16), accentMat);
  canopyBand.position.set(0, 4.74, 4.9);
  group.add(canopyBand);

  [-2.5, -0.9, 0.9, 2.5].forEach((cx) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.35, 16), wallMat);
    col.position.set(cx, 2.68, 4.42);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);
  });

  const pedShape = new THREE.Shape();
  pedShape.moveTo(-3.4, 0);
  pedShape.lineTo(3.4, 0);
  pedShape.lineTo(0, 1.35);
  pedShape.closePath();
  const pediment = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pedShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    }),
    wallMat
  );
  pediment.position.set(0, 5.18, 4.2);
  pediment.castShadow = true;
  group.add(pediment);

  const turret = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.1, 2.2), wallMat);
  turret.position.set(0, 7.4, 0.4);
  turret.castShadow = true;
  group.add(turret);

  const turretCap = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.4, 4), slateMat);
  turretCap.rotation.y = Math.PI / 4;
  turretCap.position.set(0, 9.15, 0.4);
  turretCap.castShadow = true;
  group.add(turretCap);

  const clock = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 28),
    new THREE.MeshStandardMaterial({ map: tex.clockDial, roughness: 0.3, metalness: 0.1 })
  );
  clock.position.set(0, 7.45, 1.52);
  group.add(clock);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 7.8, 12), brassMat);
  pole.position.set(-5.6, 3.9, 5.3);
  pole.castShadow = true;
  group.add(pole);

  const flagGeo = new THREE.PlaneGeometry(1.85, 0.95, 12, 4);
  flagGeo.translate(0.92, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      emissive: 0x0f766e,
      emissiveIntensity: 0.2,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  flagMesh.position.set(-5.6, 7.25, 5.3);
  group.add(flagMesh);
  animated.flagMesh = flagMesh;
  animated.flagBasePositions = new Float32Array(
    (flagGeo.attributes.position as THREE.BufferAttribute).array
  );

  const plaque = createFramedPlaque(tex, schoolTitle, subtitle, 5.4, 0.96);
  plaque.position.set(0, 4.94, 4.98);
  group.add(plaque);

  const halo = createMetricHalo(0, 10.65, 0.4, 1.45);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(17.5, 9.2);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('main_block', 17.6, 11.4, 9.8, 5.6);
  group.add(proxyMesh);

  return {
    id: 'main_block',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(0, 11.8, -11.4),
    cameraOffset: [0, 11, 21],
    worldCenter: new THREE.Vector3(0, 3.6, -11.8),
    baseBeaconY: 10.65,
  };
}

/** Central Library & Reading Hall — tall glazed atrium revealing warm illuminated bookshelves inside. */
export function buildLibraryHall(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'library_hall';
  group.position.set(-14.8, 0, 7.2);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: tex.brickAccentColor,
    roughness: 0.86,
  });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.62, metalness: 0.18 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.55,
    roughness: 0.32,
    metalness: 0.55,
  });
  const shelfMat = new THREE.MeshStandardMaterial({
    map: tex.bookshelfColor,
    emissive: 0x2b1d12,
    emissiveMap: tex.bookshelfColor,
    emissiveIntensity: 0.35,
    roughness: 0.78,
  });
  const glassPaneMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.25,
  });

  addShadow(group, tex, 10.2, 8.6, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.44, 6.8), wallMat);
  plinth.position.y = 0.22;
  plinth.receiveShadow = true;
  group.add(plinth);

  const core = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 5.8), brickMat);
  core.position.y = 2.24;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Illuminated bookshelf display clearly visible through the east & south glazed walls!
  const eastBooks = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.75), shelfMat);
  eastBooks.rotation.y = Math.PI / 2;
  eastBooks.position.set(3.62, 2.2, 0);
  group.add(eastBooks);

  const southBooks = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.75), shelfMat);
  southBooks.position.set(0, 2.2, 2.92);
  group.add(southBooks);

  // Glazing overlay for architectural shine
  const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.9, 5.0), glassPaneMat);
  eastGlass.position.set(3.72, 2.2, 0);
  group.add(eastGlass);
  const southGlass = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.9, 0.08), glassPaneMat);
  southGlass.position.set(0, 2.2, 3.02);
  group.add(southGlass);

  // Overhanging pitched skylight roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.38, 7.2), slateMat);
  roof.position.y = 4.22;
  roof.castShadow = true;
  group.add(roof);

  const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 0.4, 20), accentMat);
  domeBase.position.y = 4.6;
  group.add(domeBase);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.68, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x0284c7,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.78,
      roughness: 0.1,
    })
  );
  dome.position.y = 4.78;
  group.add(dome);

  const plaque = createFramedPlaque(tex, 'CENTRAL LIBRARY', 'Reading Hall · Archive', 4.5, 0.88);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(4.36, 4.4, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.7, 0, 1.15);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(9.6, 8.2);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('library_hall', 9.2, 7.2, 7.8, 3.4);
  group.add(proxyMesh);

  return {
    id: 'library_hall',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(-14.8, 7.6, 7.2),
    cameraOffset: [15, 8.5, 11],
    worldCenter: new THREE.Vector3(-14.8, 2.4, 7.2),
    baseBeaconY: 6.7,
  };
}

/** Science Labs & Student Cafeteria with shaded outdoor patio dining umbrellas. */
export function buildLabAndCafeteria(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'lab_canteen';
  group.position.set(25.4, 0, 2.4);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
  });
  const brickMat = new THREE.MeshStandardMaterial({ map: tex.brickAccentColor, roughness: 0.86 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.16 });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.55,
  });

  addShadow(group, tex, 11.2, 11.2, 0, 0.8, 0.03);

  // Main Lab + Cafeteria wing
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.42, 7.8), wallMat);
  plinth.position.y = 0.21;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.6, 6.8), wallMat);
  body.position.y = 2.22;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const brickBand = new THREE.Mesh(new THREE.BoxGeometry(7.86, 1.0, 6.86), brickMat);
  brickBand.position.y = 0.94;
  group.add(brickBand);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.38, 8.2), slateMat);
  roof.position.y = 4.2;
  roof.castShadow = true;
  group.add(roof);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(9.26, 0.15, 0.16), accentMat);
  trim.position.set(0, 4.02, 4.12);
  group.add(trim);

  const southGlass = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.2, 0.16), glassMat);
  southGlass.position.set(0, 2.45, 3.42);
  group.add(southGlass);

  // Outdoor Cafeteria Dining Patio + 3 Colorful Shade Umbrellas facing the playground!
  const patio = new THREE.Mesh(
    new THREE.BoxGeometry(8.4, 0.12, 3.2),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.86 })
  );
  patio.position.set(0, 0.06, 5.2);
  patio.receiveShadow = true;
  group.add(patio);

  const umbColors = [0x0d9488, 0xf59e0b, 0xe11d48];
  [-2.6, 0, 2.6].forEach((ux, idx) => {
    const tablePole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
    );
    tablePole.position.set(ux, 1.1, 5.2);
    group.add(tablePole);

    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
    );
    tableTop.position.set(ux, 0.72, 5.2);
    tableTop.castShadow = true;
    group.add(tableTop);

    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.18, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: umbColors[idx], roughness: 0.65 })
    );
    canopy.position.set(ux, 2.25, 5.2);
    canopy.castShadow = true;
    group.add(canopy);
  });

  const plaque = createFramedPlaque(tex, 'LABS & CAFETERIA', 'Science · Dining Patio', 4.6, 0.88);
  plaque.position.set(0, 4.78, 4.02);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.2, 0, 1.2);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(10.2, 10.6);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('lab_canteen', 9.8, 6.8, 11.4, 3.2);
  proxyMesh.position.z = 1.2;
  group.add(proxyMesh);

  return {
    id: 'lab_canteen',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(25.4, 7.1, 2.4),
    cameraOffset: [-15, 9, 14],
    worldCenter: new THREE.Vector3(25.4, 2.4, 2.4),
    baseBeaconY: 6.2,
  };
}

/** Staff & Admin Wing Villa (outer west courtyard flank). */
export function buildStaffVilla(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'staff_villa';
  group.position.set(-25.2, 0, 2.0);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const warmTimber = new THREE.MeshStandardMaterial({
    color: 0x6b4f3a,
    roughness: 0.78,
    metalness: 0.04,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.14,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.22,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.5,
    roughness: 0.35,
    metalness: 0.5,
  });

  addShadow(group, tex, 9.6, 10.6, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 8.6), wallMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.6, 7.4), wallMat);
  body.position.y = 2.25;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.44, 9.0), slateMat);
  roof.position.set(0.25, 4.24, 0);
  roof.castShadow = true;
  group.add(roof);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 9.06), accentMat);
  trim.position.set(4.26, 4.04, 0);
  group.add(trim);

  [-2.8, -0.9, 0.9, 2.8].forEach((z) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.24), warmTimber);
    col.position.set(3.55, 2.25, z);
    col.castShadow = true;
    group.add(col);
  });

  const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 5.0), glassMat);
  eastGlass.position.set(3.22, 2.1, 0);
  group.add(eastGlass);

  const cupolaBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.72, 16), wallMat);
  cupolaBase.position.y = 4.78;
  cupolaBase.castShadow = true;
  group.add(cupolaBase);

  const cupolaDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.08, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    accentMat
  );
  cupolaDome.position.y = 5.1;
  cupolaDome.castShadow = true;
  group.add(cupolaDome);

  const plaque = createFramedPlaque(tex, 'STAFF & ADMIN', 'Faculty · Leaves', 4.3, 0.88);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(4.36, 4.54, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.75, 0, 1.25);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(9.2, 9.8);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('staff_villa', 8.8, 7.6, 9.8, 3.8);
  group.add(proxyMesh);

  return {
    id: 'staff_villa',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(-25.2, 7.9, 2.0),
    cameraOffset: [16, 9, 10],
    worldCenter: new THREE.Vector3(-25.2, 2.6, 2.0),
    baseBeaconY: 6.75,
  };
}

/** Modern Accounts & Finance Atrium (east courtyard flank). */
export function buildFinanceAtrium(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'finance_atrium';
  group.position.set(14.8, 0, 2.4);

  const navyMat = new THREE.MeshStandardMaterial({
    color: 0x0b1628,
    roughness: 0.42,
    metalness: 0.52,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    emissive: 0x0d9488,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.72,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.08,
    metalness: 0.28,
  });

  addShadow(group, tex, 9.8, 10.6, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 8.6), stoneMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const glassCube = new THREE.Mesh(new THREE.BoxGeometry(6.2, 4.1, 7.2), glassMat);
  glassCube.position.y = 2.5;
  glassCube.castShadow = true;
  glassCube.receiveShadow = true;
  group.add(glassCube);

  [-3.15, 3.15].forEach((x) => {
    [-3.65, 3.65].forEach((z) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.35, 0.42), navyMat);
      pier.position.set(x, 2.6, z);
      pier.castShadow = true;
      group.add(pier);
    });
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.48, 9.0), navyMat);
  roof.position.set(-0.3, 4.75, 0);
  roof.castShadow = true;
  group.add(roof);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 4.8), accentMat);
  lantern.position.y = 5.42;
  lantern.castShadow = true;
  group.add(lantern);

  for (let i = -3; i <= 3; i += 1) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.0, 0.44), accentMat);
    fin.position.set(-3.35, 2.45, i * 0.98);
    fin.castShadow = true;
    group.add(fin);
  }

  const plaque = createFramedPlaque(tex, 'FINANCE ATRIUM', 'Fees · Accounts', 4.4, 0.88);
  plaque.rotation.y = -Math.PI / 2;
  plaque.position.set(-4.52, 4.86, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.65, 0, 1.3);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(9.2, 9.8);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('finance_atrium', 8.8, 7.6, 9.6, 3.8);
  group.add(proxyMesh);

  return {
    id: 'finance_atrium',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(14.8, 7.9, 2.4),
    cameraOffset: [-16, 9, 12],
    worldCenter: new THREE.Vector3(14.8, 2.6, 2.4),
    baseBeaconY: 6.65,
  };
}

/** Parent Helpdesk & Complaints Lodge near the main entrance. */
export function buildComplaintsLodge(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'complaints_lodge';
  group.position.set(-7.2, 0, 14.8);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.45,
    roughness: 0.65,
    metalness: 0.14,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.68,
    metalness: 0.14,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.2,
  });

  addShadow(group, tex, 7.4, 5.8, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.36, 4.4), wallMat);
  plinth.position.y = 0.18;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.75, 3.8), wallMat);
  body.position.y = 1.73;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.36, 4.8), slateMat);
  roof.position.y = 3.25;
  roof.castShadow = true;
  group.add(roof);

  const accentBand = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.16, 0.16), accentMat);
  accentBand.position.set(0, 3.08, 2.42);
  group.add(accentBand);

  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.9, 0.15), glassMat);
  frontGlass.position.set(0, 1.65, 1.92);
  group.add(frontGlass);

  const plaque = createFramedPlaque(tex, 'PARENT HELPDESK', 'Queries · Support', 4.0, 0.84);
  plaque.position.set(0, 3.88, 2.18);
  group.add(plaque);

  const halo = createMetricHalo(0, 4.6, 0, 1.05);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(7.0, 5.8);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('complaints_lodge', 6.8, 5.6, 5.4, 2.8);
  group.add(proxyMesh);

  return {
    id: 'complaints_lodge',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(-7.2, 5.8, 14.8),
    cameraOffset: [10, 7, 13],
    worldCenter: new THREE.Vector3(-7.2, 2.1, 14.8),
    baseBeaconY: 4.6,
  };
}

/** Main curved entrance gate arch with stone piers, lanterns, and strut-mounted plaque. */
export function buildEntryGateArch(tex: CampusTextureLibrary, title: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'entry_gate';
  g.position.set(0, 0, 19.5);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.86,
    metalness: 0.02,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.34,
    metalness: 0.78,
  });
  const lampGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  [-5.2, 5.2].forEach((x) => {
    addShadow(g, tex, 2.2, 2.2, x, 0, 0.03);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.3, 4.1, 1.3), stoneMat);
    pier.position.set(x, 2.05, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.28, 1.62), metalMat);
    cap.position.set(x, 4.24, 0);
    g.add(cap);

    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), lampGlow);
    lantern.position.set(x, 4.65, 0);
    g.add(lantern);
  });

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.2, 3.6, 0),
    new THREE.Vector3(-2.6, 5.45, 0),
    new THREE.Vector3(0, 5.95, 0),
    new THREE.Vector3(2.6, 5.45, 0),
    new THREE.Vector3(5.2, 3.6, 0),
  ]);
  const arch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 36, 0.2, 12, false), metalMat);
  arch.castShadow = true;
  g.add(arch);

  [-1.7, 1.7].forEach((sx) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 8), metalMat);
    strut.position.set(sx, 5.9, 0);
    g.add(strut);
  });

  const plaque = createFramedPlaque(tex, title, 'Main Campus Gate', 5.4, 0.96);
  plaque.position.set(0, 6.45, 0);
  g.add(plaque);

  return g;
}

/**
 * Symmetrical North Campus layout supporting UNLIMITED classes (Nursery → Class 12 → beyond!).
 * Row 0 sits at z = -22.2 behind the Main Block, Row 1 at z = -32.2, Row 2+ expand northward cleanly.
 */
export function getClassPavilionPosition(index: number, total: number): [number, number, number] {
  const maxCols = total <= 4 ? Math.max(1, total) : total <= 14 ? Math.ceil(total / 2) : 8;
  const row = Math.floor(index / maxCols);
  const col = index % maxCols;
  const rowCount = Math.min(maxCols, total - row * maxCols);
  const spacingX = 9.0;
  const x = (col - (rowCount - 1) / 2) * spacingX;
  const z = -22.4 - row * 9.8;
  return [x, 0, z];
}

/**
 * Architectural Class Wing Pavilion that automatically scales wider and adds section bays/doors/awnings
 * when sections are added to that class in Firestore!
 */
export function buildClassPavilion(
  tex: CampusTextureLibrary,
  id: string,
  title: string,
  subtitle: string,
  position: [number, number, number],
  options?: { sectionsCount?: number; wingTier?: 'primary' | 'middle' | 'senior' }
): CampusBuildingHandle {
  const sectionsCount = Math.max(1, options?.sectionsCount ?? 1);
  const wingTier = options?.wingTier ?? 'primary';

  const group = new THREE.Group();
  group.name = id;
  group.position.set(position[0], position[1], position[2]);

  // Pavilion expands dynamically with section count (up to clean walkway margin at 7.6)
  const bayCount = Math.min(4, sectionsCount);
  const width = Math.min(7.6, 4.4 + (bayCount - 1) * 1.15);
  const depth = 4.6;
  const height = wingTier === 'senior' ? 3.25 : wingTier === 'middle' ? 2.95 : 2.65;

  const tierRoofColor =
    wingTier === 'senior' ? 0x0f172a : wingTier === 'middle' ? 0x1e293b : 0x334155;
  const tierTrimColor =
    wingTier === 'senior' ? 0x0f766e : wingTier === 'middle' ? 0x0284c7 : 0xd97706;

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: tex.brickAccentColor,
    roughness: 0.86,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: tierRoofColor,
    roughness: 0.64,
    metalness: 0.16,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.24,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: tierTrimColor,
    emissive: tierTrimColor,
    emissiveIntensity: 0.45,
    roughness: 0.34,
    metalness: 0.55,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x452c1e, roughness: 0.65 });

  addShadow(group, tex, width + 1.8, depth + 1.8, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.36, depth + 0.5), wallMat);
  plinth.position.y = 0.18;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
  body.position.y = 0.36 + height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Warm brick architectural wainscot strip
  const dado = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.68, depth + 0.04), brickMat);
  dado.position.y = 0.7;
  group.add(dado);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.85, 0.38, depth + 0.85), slateMat);
  roof.position.y = 0.36 + height + 0.19;
  roof.castShadow = true;
  group.add(roof);

  // Continuous front facade section bays (1 bay per section — visually expands as you add sections!)
  const awning = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.14, 0.92), accentMat);
  awning.position.set(0, 2.38, depth / 2 + 0.44);
  awning.castShadow = true;
  group.add(awning);

  const baySpacing = width / bayCount;
  for (let b = 0; b < bayCount; b += 1) {
    const bx = -width / 2 + baySpacing * (b + 0.5);
    // Warm sunlit glass window per section bay
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.95, baySpacing * 0.54), 1.25, 0.14),
      glassMat
    );
    win.position.set(bx, 1.62, depth / 2 + 0.04);
    group.add(win);

    // Distinct doorway on outer edge of each section bay
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.12), doorMat);
    door.position.set(bx + Math.max(0.35, baySpacing * 0.32), 1.05, depth / 2 + 0.03);
    if (bx + Math.max(0.35, baySpacing * 0.32) < width / 2 - 0.25) {
      group.add(door);
    }

    // Small roof skylight dormer per section
    if (sectionsCount > 1) {
      const dormer = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.8, baySpacing * 0.46), 0.34, 1.4),
        slateMat
      );
      dormer.position.set(bx, 0.36 + height + 0.48, 0.2);
      group.add(dormer);
    }
  }

  // Forward-facing readable signage plaque
  const plaque = createFramedPlaque(tex, title, subtitle, Math.min(4.6, width - 0.1), 0.82);
  plaque.position.set(0, 0.36 + height + 0.72, depth / 2 + 0.38);
  group.add(plaque);

  const haloY = 0.36 + height + 1.55;
  const halo = createMetricHalo(0, haloY, 0, 0.96, tierTrimColor);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(width + 1.3, depth + 1.3);
  group.add(selectionRing);

  const proxyMesh = createProxyBox(id, width + 1.0, haloY + 1.1, depth + 1.0, (haloY + 0.5) / 2);
  group.add(proxyMesh);

  return {
    id,
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(position[0], haloY + 1.15, position[2]),
    cameraOffset: [0, 8.5, 13.5],
    worldCenter: new THREE.Vector3(position[0], 2.1, position[2]),
    baseBeaconY: haloY,
  };
}

/** Composite miniature school bus. */
export function buildSchoolBus(tex: CampusTextureLibrary, x: number, z: number, rotY = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0.05, z);
  g.rotation.y = rotY;

  addShadow(g, tex, 5.2, 2.3, 0, 0, 0.02);

  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.25 });
  const navyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.08, metalness: 0.45 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.38, 1.56), yellowMat);
  body.position.y = 1.05;
  body.castShadow = true;
  g.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.14, 0.16, 1.6), navyMat);
  stripe.position.y = 0.78;
  g.add(stripe);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(3.82, 0.56, 1.6), glassMat);
  windows.position.set(0.08, 1.32, 0);
  g.add(windows);

  const ac = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.18, 0.78),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 })
  );
  ac.position.set(-0.2, 1.82, 0);
  g.add(ac);

  [-1.25, 1.25].forEach((wx) => {
    [-0.78, 0.78].forEach((wz) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16), tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.34, wz);
      wheel.castShadow = true;
      g.add(wheel);
    });
  });

  [-0.5, 0.5].forEach((lz) => {
    const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lightMat);
    headlight.position.set(2.06, 0.68, lz);
    g.add(headlight);
  });

  return g;
}

/** Instanced trees & lamps placed cleanly outside the expanded perimeter, courts & class wings. */
export function buildInstancedTreesAndLamps(parent: THREE.Object3D): void {
  const treeCoords: Array<[number, number]> = [
    [-35.5, -14], [-35.5, -2], [-35.5, 10], [-34.5, 17],
    [35.5, -14], [35.5, -2], [35.5, 10], [34.5, 17],
    [-26.5, 16.2], [-21.5, 16.2], [29.8, 16.2], [32.6, 12.2],
    [-44, -36], [-32, -46], [-12, -47], [12, -47], [32, -46], [44, -36],
    [-45, -12], [45, -12], [-46, 14], [46, 14],
    [-42, 32], [-20, 32], [20, 32], [42, 32],
    [-26, -37.2], [26, -37.2], [-10, -37.2], [10, -37.2],
  ];

  const count = treeCoords.length;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 1.9, 8);
  trunkGeo.translate(0, 0.95, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 });

  const crownLowGeo = new THREE.DodecahedronGeometry(1.45, 1);
  crownLowGeo.translate(0, 2.75, 0);
  const crownLowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });

  const crownTopGeo = new THREE.DodecahedronGeometry(0.96, 1);
  crownTopGeo.translate(0.15, 3.85, 0.08);
  const crownTopMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const crownsLow = new THREE.InstancedMesh(crownLowGeo, crownLowMat, count);
  const crownsTop = new THREE.InstancedMesh(crownTopGeo, crownTopMat, count);
  trunks.castShadow = true;
  crownsLow.castShadow = true;
  crownsTop.castShadow = true;
  crownsLow.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const greens = [0x3b6e44, 0x457b4a, 0x2e5e38, 0x4d8452, 0x3f7545];

  treeCoords.forEach(([x, z], i) => {
    const scale = 0.85 + ((i * 37) % 30) / 100;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, ((i * 73) % 360) * (Math.PI / 180), 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crownsLow.setMatrixAt(i, dummy.matrix);
    crownsTop.setMatrixAt(i, dummy.matrix);

    color.setHex(greens[i % greens.length]);
    crownsLow.setColorAt(i, color);
    color.offsetHSL(0.01, 0.02, 0.05);
    crownsTop.setColorAt(i, color);
  });

  trunks.instanceMatrix.needsUpdate = true;
  crownsLow.instanceMatrix.needsUpdate = true;
  crownsTop.instanceMatrix.needsUpdate = true;
  if (crownsLow.instanceColor) crownsLow.instanceColor.needsUpdate = true;
  if (crownsTop.instanceColor) crownsTop.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crownsLow.computeBoundingSphere();
  crownsTop.computeBoundingSphere();

  parent.add(trunks, crownsLow, crownsTop);

  // Avenue Lamp Posts along main walkway & North Class Wing promenade
  const lampCoords: Array<[number, number]> = [
    [-2.5, 15.6], [2.5, 15.6],
    [-2.5, 9.8], [2.5, 9.8],
    [-9.5, 4.4], [9.5, 4.4],
    [-9.5, -3.2], [9.5, -3.2],
    [-20, -16.8], [0, -16.8], [20, -16.8],
  ];
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.09, 2.8, 8);
  poleGeo.translate(0, 1.4, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.78 });
  const bulbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  bulbGeo.translate(0, 2.88, 0);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCoords.length);
  lampCoords.forEach(([x, z], i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    bulbs.setMatrixAt(i, dummy.matrix);
  });
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  parent.add(poles, bulbs);
}
