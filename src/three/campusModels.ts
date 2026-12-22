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
    emissiveIntensity: 0.25,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.06, height - 0.06), faceMat);
  face.position.z = 0.075;
  holder.add(face);
  return holder;
}

/** Architectural rooftop telemetry halo + emissive strip accent (no ugly floating spikes). */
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

  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), beaconMat);
  coreGem.position.y = 0.52;
  beaconRing.add(coreGem);

  return { haloGroup, beaconMat, beaconRing };
}

function createSelectionRing(width: number, depth: number): THREE.Mesh {
  const radius = Math.max(width, depth) * 0.6;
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
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(155, 28, 18), mat);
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
    [-46, 34, -44, 1.3],
    [12, 38, -56, 1.6],
    [52, 33, -38, 1.2],
    [-28, 41, -72, 1.8],
    [34, 42, -68, 1.4],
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

/** Grounds, plaza, feeder walkways to every building door, sports court, perimeter hedges & hills. */
export function buildCampusGrounds(tex: CampusTextureLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'campus_grounds';

  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(290, 290),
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

  // Rolling horizon hills fading cleanly into fog
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x527d4d,
    roughness: 0.98,
    metalness: 0.0,
  });
  const hills: Array<[number, number, number, number, number]> = [
    [-68, -58, 34, 9.0, 26],
    [-8, -74, 42, 10.5, 28],
    [68, -56, 32, 8.2, 26],
    [-76, 8, 26, 6.2, 32],
    [76, 12, 28, 7.0, 32],
    [-58, 72, 30, 5.8, 24],
    [58, 70, 30, 6.0, 24],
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

  // Connected Avenue Walkways (every building door joins the stone network cleanly)
  const paths: Array<[number, number, number, number, number]> = [
    [0, 4.2, 4.0, 30.8, 0.06],       // Central N-S avenue (Gate -> Main Block)
    [0, 2.5, 25.0, 3.0, 0.06],       // Central E-W avenue (Staff <-> Finance)
    [0, -4.6, 36.0, 2.1, 0.055],     // Upper cross-walk connecting Main & Class Wings
    [-5.0, 13.6, 7.6, 2.0, 0.055],   // Feeder to Parent Helpdesk Lodge
    [0, 19.6, 10.6, 4.2, 0.055],     // Gate drop-off plaza
    [3.7, 13.4, 3.8, 2.2, 0.055],    // Connector path from avenue to Sports Court
    [-19.5, -10.8, 2.6, 15.8, 0.05], // West Class Wing promenade
    [19.5, -10.8, 2.6, 15.8, 0.05],  // East Class Wing promenade
  ];
  paths.forEach(([x, z, w, d, h]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pavingMat);
    p.position.set(x, h / 2, z);
    p.receiveShadow = true;
    root.add(p);
  });

  // Multi-Sport Basketball Court in the SE Courtyard Lawn
  const courtFrame = new THREE.Mesh(
    new THREE.BoxGeometry(11.6, 0.06, 6.8),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.78 })
  );
  courtFrame.position.set(11.2, 0.03, 13.4);
  courtFrame.receiveShadow = true;
  root.add(courtFrame);

  const courtSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(11.0, 6.2),
    new THREE.MeshStandardMaterial({
      map: tex.courtColor,
      roughness: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  courtSurface.rotation.x = -Math.PI / 2;
  courtSurface.position.set(11.2, 0.065, 13.4);
  courtSurface.receiveShadow = true;
  root.add(courtSurface);

  // Two crisp Basketball Hoops
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.5 });
  [-5.1, 5.1].forEach((ox) => {
    const hGroup = new THREE.Group();
    hGroup.position.set(11.2 + ox, 0.06, 13.4);
    const dir = ox < 0 ? 1 : -1;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.7, 10), poleMat);
    post.position.y = 1.35;
    post.castShadow = true;
    hGroup.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 1.35), boardMat);
    board.position.set(dir * 0.34, 2.55, 0);
    hGroup.add(board);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(dir * 0.56, 2.34, 0);
    hGroup.add(rim);
    root.add(hGroup);
  });

  // Two-lane Front Asphalt Avenue spanning smoothly past the campus edge
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: tex.asphaltColor,
    roughness: 0.9,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const drive = new THREE.Mesh(new THREE.BoxGeometry(92, 0.05, 6.2), asphaltMat);
  drive.position.set(0, 0.025, 23.4);
  drive.receiveShadow = true;
  root.add(drive);

  // Subtle concrete curbs flanking driveway
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  [20.2, 26.6].forEach((z) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(92, 0.12, 0.28), curbMat);
    curb.position.set(0, 0.06, z);
    curb.receiveShadow = true;
    root.add(curb);
  });

  // Low Perimeter Stone Wall + Trimmed Hedge Border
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
    [-17.2, 19.5, 23.2, 0.55], // front left
    [17.2, 19.5, 23.2, 0.55],  // front right
    [0, -22.2, 57.6, 0.55],    // back
    [-28.8, -1.4, 0.55, 42.2], // left
    [28.8, -1.4, 0.55, 42.2],  // right
  ];
  segments.forEach(([x, z, w, d]) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.52, d), stoneMat);
    wall.position.set(x, 0.26, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    const hedge = new THREE.Mesh(
      new THREE.BoxGeometry(w > d ? w - 0.5 : 0.72, 0.7, d > w ? d - 0.5 : 0.72),
      hedgeMat
    );
    hedge.position.set(x, 0.84, z);
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    root.add(hedge);
  });

  // Four courtyard stone benches encircling the central fountain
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

  return root;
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

/** Hero Main Academic Block (clean pediment, portico frieze plaque, solar roof panels, waving pennant). */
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

  // Plinth & wide grand stairs
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.58, 7.6), wallMat);
  plinth.position.y = 0.29;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const steps = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 1.9), wallMat);
  steps.position.set(0, 0.15, 4.4);
  steps.receiveShadow = true;
  group.add(steps);

  // Atrium + twin wings with rooftop solar arrays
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

    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.42, 5.85), slateMat);
    wingRoof.position.set(x, 4.96, -0.2);
    wingRoof.castShadow = true;
    group.add(wingRoof);

    const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.16, 0.16), accentMat);
    wingTrim.position.set(x, 4.74, 2.64);
    group.add(wingTrim);

    const wingGlass = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.8, 0.16), glassMat);
    wingGlass.position.set(x, 2.75, 2.52);
    group.add(wingGlass);

    // Tilted solar array panel on each wing roof
    const solar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 2.2), solarMat);
    solar.position.set(x, 5.45, -0.4);
    solar.rotation.x = 0.22;
    solar.castShadow = true;
    group.add(solar);
  });

  // Central cornice + recessed glazed bay
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.46, 6.8), slateMat);
  cornice.position.y = 6.18;
  cornice.castShadow = true;
  group.add(cornice);

  const centerGlass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.1, 0.18), glassMat);
  centerGlass.position.set(0, 3.1, 3.12);
  group.add(centerGlass);

  // Portico canopy + 4 classical columns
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

  // Pediment sits cleanly above the canopy frieze plaque
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-3.4, 0);
  pedShape.lineTo(3.4, 0);
  pedShape.lineTo(0, 1.35);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  const pediment = new THREE.Mesh(pedGeo, wallMat);
  pediment.position.set(0, 5.18, 4.2);
  pediment.castShadow = true;
  group.add(pediment);

  // Clock turret + dial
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

  // Flagpole + waving school pennant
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

  // Clean non-mirrored frieze plaque positioned neatly on the portico beam
  const plaque = createFramedPlaque(tex, schoolTitle, subtitle, 5.4, 0.96);
  plaque.position.set(0, 4.94, 4.98);
  group.add(plaque);

  // Refined rooftop telemetry halo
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

/** Staff & Admin Wing Villa (west courtyard flank). */
export function buildStaffVilla(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'staff_villa';
  group.position.set(-14.6, 0, 2.5);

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

  addShadow(group, tex, 9.8, 11.4, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.45, 9.2), wallMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.6, 7.8), wallMat);
  body.position.y = 2.25;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.44, 9.4), slateMat);
  roof.position.set(0.35, 4.24, 0);
  roof.castShadow = true;
  group.add(roof);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 9.46), accentMat);
  trim.position.set(4.46, 4.04, 0);
  group.add(trim);

  [-3.2, -1.0, 1.0, 3.2].forEach((z) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.24), warmTimber);
    col.position.set(3.65, 2.25, z);
    col.castShadow = true;
    group.add(col);
  });

  const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 5.4), glassMat);
  eastGlass.position.set(3.32, 2.1, 0);
  group.add(eastGlass);

  const cupolaBase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.72, 16), wallMat);
  cupolaBase.position.y = 4.78;
  cupolaBase.castShadow = true;
  group.add(cupolaBase);

  const cupolaDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    accentMat
  );
  cupolaDome.position.y = 5.1;
  cupolaDome.castShadow = true;
  group.add(cupolaDome);

  const plaque = createFramedPlaque(tex, 'STAFF & ADMIN', 'Faculty · Leaves', 4.3, 0.88);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(4.54, 4.54, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.75, 0, 1.25);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(9.6, 10.6);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('staff_villa', 9.2, 7.6, 10.4, 3.8);
  group.add(proxyMesh);

  return {
    id: 'staff_villa',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(-14.6, 7.9, 2.5),
    cameraOffset: [16, 9, 10],
    worldCenter: new THREE.Vector3(-14.6, 2.6, 2.5),
    baseBeaconY: 6.75,
  };
}

/** Modern Accounts & Finance Atrium (east courtyard flank). */
export function buildFinanceAtrium(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'finance_atrium';
  group.position.set(14.6, 0, 2.5);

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

  addShadow(group, tex, 10.0, 11.4, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.45, 9.4), stoneMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const glassCube = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.1, 7.8), glassMat);
  glassCube.position.y = 2.5;
  glassCube.castShadow = true;
  glassCube.receiveShadow = true;
  group.add(glassCube);

  [-3.25, 3.25].forEach((x) => {
    [-3.95, 3.95].forEach((z) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.35, 0.45), navyMat);
      pier.position.set(x, 2.6, z);
      pier.castShadow = true;
      group.add(pier);
    });
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.48, 9.6), navyMat);
  roof.position.set(-0.5, 4.75, 0);
  roof.castShadow = true;
  group.add(roof);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 5.4), accentMat);
  lantern.position.y = 5.42;
  lantern.castShadow = true;
  group.add(lantern);

  for (let i = -3; i <= 3; i += 1) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.0, 0.46), accentMat);
    fin.position.set(-3.45, 2.45, i * 1.05);
    fin.castShadow = true;
    group.add(fin);
  }

  const plaque = createFramedPlaque(tex, 'FINANCE ATRIUM', 'Fees · Accounts', 4.5, 0.88);
  plaque.rotation.y = -Math.PI / 2;
  plaque.position.set(-4.84, 4.86, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 6.65, 0, 1.3);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(9.8, 10.6);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('finance_atrium', 9.4, 7.6, 10.4, 3.8);
  group.add(proxyMesh);

  return {
    id: 'finance_atrium',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(14.6, 7.9, 2.5),
    cameraOffset: [-16, 9, 12],
    worldCenter: new THREE.Vector3(14.6, 2.6, 2.5),
    baseBeaconY: 6.65,
  };
}

/** Parent Helpdesk & Complaints Lodge near the main entrance. */
export function buildComplaintsLodge(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'complaints_lodge';
  group.position.set(-9.6, 0, 13.6);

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

  addShadow(group, tex, 7.8, 6.2, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.36, 4.8), wallMat);
  plinth.position.y = 0.18;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.75, 4.1), wallMat);
  body.position.y = 1.73;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.36, 5.2), slateMat);
  roof.position.y = 3.25;
  roof.castShadow = true;
  group.add(roof);

  const accentBand = new THREE.Mesh(new THREE.BoxGeometry(6.88, 0.16, 0.16), accentMat);
  accentBand.position.set(0, 3.08, 2.62);
  group.add(accentBand);

  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.9, 0.15), glassMat);
  frontGlass.position.set(0, 1.65, 2.08);
  group.add(frontGlass);

  // Clean sign mounted neatly on roof parapet above the fascia
  const plaque = createFramedPlaque(tex, 'PARENT HELPDESK', 'Queries · Support', 4.1, 0.84);
  plaque.position.set(0, 3.88, 2.38);
  group.add(plaque);

  const halo = createMetricHalo(0, 4.6, 0, 1.05);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(7.4, 6.2);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('complaints_lodge', 7.2, 5.6, 5.8, 2.8);
  group.add(proxyMesh);

  return {
    id: 'complaints_lodge',
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(-9.6, 5.8, 13.6),
    cameraOffset: [10, 7, 13],
    worldCenter: new THREE.Vector3(-9.6, 2.1, 13.6),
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

/** Spacious symmetrical placement guaranteeing zero overlap with Main Block, Staff, or Finance. */
export function getClassPavilionPosition(index: number, total: number): [number, number, number] {
  const perSide = Math.ceil(total / 2);
  const side = index < perSide ? 0 : 1; // 0 = west row, 1 = east row
  const rowIdx = side === 0 ? index : index - perSide;
  const countOnSide = side === 0 ? perSide : total - perSide;
  const spacing = Math.min(7.2, 17.5 / Math.max(1, countOnSide - 1 || 1));
  const z = -11.4 + (rowIdx - (countOnSide - 1) / 2) * (countOnSide === 1 ? 0 : spacing);
  return [side === 0 ? -19.5 : 19.5, 0, z];
}

/** Architectural Class Wing Pavilion representing one live Firestore class. */
export function buildClassPavilion(
  tex: CampusTextureLibrary,
  id: string,
  title: string,
  subtitle: string,
  position: [number, number, number],
  faceRight: boolean
): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = id;
  group.position.set(position[0], position[1], position[2]);
  if (!faceRight) {
    group.rotation.y = Math.PI;
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.86,
    metalness: 0.02,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.66,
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
    roughness: 0.36,
    metalness: 0.55,
  });

  addShadow(group, tex, 6.2, 6.2, 0, 0, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.34, 4.8), wallMat);
  plinth.position.y = 0.17;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.75, 4.2), wallMat);
  body.position.y = 1.71;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.36, 5.0), slateMat);
  roof.position.y = 3.24;
  roof.castShadow = true;
  group.add(roof);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 3.6), accentMat);
  awning.position.set(2.35, 2.58, 0);
  awning.castShadow = true;
  group.add(awning);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 3.0), glassMat);
  glass.position.set(2.07, 1.65, 0);
  group.add(glass);

  // Clean non-clipping rooftop fascia plaque
  const plaque = createFramedPlaque(tex, title, subtitle, 3.6, 0.78);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(2.44, 3.82, 0);
  group.add(plaque);

  const halo = createMetricHalo(0, 4.55, 0, 0.92);
  group.add(halo.haloGroup);

  const selectionRing = createSelectionRing(5.8, 5.8);
  group.add(selectionRing);

  const proxyMesh = createProxyBox(id, 5.4, 5.4, 5.4, 2.7);
  group.add(proxyMesh);

  const camDirX = faceRight ? 1 : -1;
  return {
    id,
    group,
    accentMats: [accentMat, halo.beaconMat],
    beaconRing: halo.beaconRing,
    proxyMesh,
    selectionRing,
    labelAnchor: new THREE.Vector3(position[0], 5.6, position[2]),
    cameraOffset: [camDirX * 13, 8, 9],
    worldCenter: new THREE.Vector3(position[0], 2.0, position[2]),
    baseBeaconY: 4.55,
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

/** Instanced multi-part trees & avenue lamps positioned cleanly outside every building & court. */
export function buildInstancedTreesAndLamps(scene: THREE.Scene): void {
  const treeCoords: Array<[number, number]> = [
    [-25.5, -19.5], [-19, -20], [-12, -20.2], [12, -20.2], [19, -20], [25.5, -19.5],
    [-25.8, -11], [-26, -1], [-25.8, 9], [-25.6, 16.5],
    [25.8, -11], [26, -1], [25.8, 9], [25.6, 16.5],
    [-16.5, 16.6], [-21.0, 16.6], [19.8, 16.8], [22.8, 16.8],
    [-36, -26], [-28, -34], [28, -32], [38, -24], [-38, 10], [38, 8],
    [-35, 31], [35, 31], [0, -34], [-14, -32], [16, -31],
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

  scene.add(trunks, crownsLow, crownsTop);

  // Avenue Lamp Posts
  const lampCoords: Array<[number, number]> = [
    [-2.5, 15.6], [2.5, 15.6],
    [-2.5, 9.8], [2.5, 9.8],
    [-9.5, 4.4], [9.5, 4.4],
    [-9.5, -3.2], [9.5, -3.2],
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
  scene.add(poles, bulbs);
}
