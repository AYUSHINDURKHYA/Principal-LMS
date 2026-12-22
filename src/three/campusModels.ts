import * as THREE from 'three';
import type { CampusTextureLibrary } from './campusTextures';

export interface CampusBuildingHandle {
  id: string;
  group: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  beaconRing: THREE.Mesh;
  beaconSpire: THREE.Mesh;
  proxyMesh: THREE.Mesh;
  selectionRing: THREE.Mesh;
  baseHeight: number;
}

export interface AnimatedCampusParts {
  flagMesh: THREE.Mesh | null;
  flagBasePositions: Float32Array | null;
  fountainRings: THREE.Mesh[];
  fountainWater: THREE.Mesh | null;
}

function addShadow(
  parent: THREE.Object3D,
  tex: CampusTextureLibrary,
  width: number,
  depth: number,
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
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

function createBeaconCluster(
  x: number,
  y: number,
  z: number,
  radius: number,
  initialColor = 0x0d9488
): {
  group: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  beaconRing: THREE.Mesh;
  beaconSpire: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: initialColor,
    emissive: initialColor,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.45,
  });

  const spireGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.8, 12);
  spireGeo.translate(0, 0.9, 0);
  const beaconSpire = new THREE.Mesh(spireGeo, beaconMat);
  group.add(beaconSpire);

  const ringGeo = new THREE.TorusGeometry(radius, 0.06, 10, 36);
  const beaconRing = new THREE.Mesh(ringGeo, beaconMat);
  beaconRing.rotation.x = Math.PI / 2;
  beaconRing.position.y = 0.18;
  group.add(beaconRing);

  const cap = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: initialColor,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.7,
    })
  );
  cap.position.y = 1.9;
  beaconSpire.add(cap);

  return { group, beaconMat, beaconRing, beaconSpire };
}

function createSelectionRing(width: number, depth: number): THREE.Mesh {
  const radius = Math.max(width, depth) * 0.62;
  const mat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.36, 48), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.09;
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
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  proxy.position.y = yCenter;
  proxy.userData.campusId = id;
  proxy.layers.set(1);
  return proxy;
}

function createPlaqueMesh(
  tex: CampusTextureLibrary,
  title: string,
  subtitle: string | undefined,
  width: number,
  height: number
): THREE.Mesh {
  const plaqueTex = tex.createPlaque(title, subtitle);
  const mat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.38,
    metalness: 0.2,
    emissive: 0x0b1220,
    emissiveMap: plaqueTex,
    emissiveIntensity: 0.24,
  });
  return new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.12), mat);
}

/** Grounds, avenues, driveway loop, perimeter hedges, and distant hills. */
export function buildCampusGrounds(tex: CampusTextureLibrary): THREE.Group {
  const root = new THREE.Group();
  root.name = 'campus_grounds';

  // Main horizon-spanning green lawn
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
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

  // Subtle sculpted outer hill mounds blending into horizon fog
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x557d50,
    roughness: 0.98,
    metalness: 0.0,
  });
  const hills: Array<[number, number, number, number, number]> = [
    [-58, -52, 28, 7.5, 22],
    [0, -64, 34, 8.5, 24],
    [60, -48, 26, 7.0, 22],
    [-68, 10, 22, 5.5, 28],
    [68, 14, 24, 6.2, 28],
    [-50, 62, 26, 5.0, 20],
    [52, 60, 28, 5.5, 20],
  ];
  hills.forEach(([x, z, rx, ry, rz]) => {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hillMat);
    mound.scale.set(rx, ry, rz);
    mound.position.set(x, -ry * 0.42, z);
    mound.receiveShadow = true;
    root.add(mound);
  });

  // Central Courtyard Stone Plaza (raised Y + polygonOffset avoids Z-fighting)
  const pavingMat = new THREE.MeshStandardMaterial({
    map: tex.pavingColor,
    roughnessMap: tex.pavingRoughness,
    roughness: 0.84,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.5, 0.08, 48), pavingMat);
  plaza.position.y = 0.04;
  plaza.receiveShadow = true;
  root.add(plaza);

  // Decorative stone apron ring around plaza
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.72,
    metalness: 0.12,
  });
  const apronRing = new THREE.Mesh(new THREE.RingGeometry(8.1, 8.55, 48), apronMat);
  apronRing.rotation.x = -Math.PI / 2;
  apronRing.position.y = 0.085;
  apronRing.receiveShadow = true;
  root.add(apronRing);

  // North-South & East-West Courtyard Avenues
  const nsWalk = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 31.5), pavingMat);
  nsWalk.position.set(0, 0.03, 4.0);
  nsWalk.receiveShadow = true;
  root.add(nsWalk);

  const ewWalk = new THREE.Mesh(new THREE.BoxGeometry(29.0, 0.06, 3.2), pavingMat);
  ewWalk.position.set(0, 0.03, 2.5);
  ewWalk.receiveShadow = true;
  root.add(ewWalk);

  // Upper cross-walkway connecting Main Block & Class Pavilions
  const northWalk = new THREE.Mesh(new THREE.BoxGeometry(34.0, 0.055, 2.3), pavingMat);
  northWalk.position.set(0, 0.028, -4.6);
  northWalk.receiveShadow = true;
  root.add(northWalk);

  // Front Asphalt Access Driveway
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: tex.asphaltColor,
    roughness: 0.9,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const drive = new THREE.Mesh(new THREE.BoxGeometry(58, 0.05, 5.4), asphaltMat);
  drive.position.set(0, 0.025, 22.8);
  drive.receiveShadow = true;
  root.add(drive);

  // Drop-off layby connecting gate to driveway
  const layby = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.055, 4.2), pavingMat);
  layby.position.set(0, 0.028, 19.6);
  layby.receiveShadow = true;
  root.add(layby);

  // Perimeter stone curb wall + neatly trimmed hedge border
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
    [-16.5, 19.5, 22, 0.55], // front left
    [16.5, 19.5, 22, 0.55],  // front right
    [0, -21.5, 56, 0.55],    // back
    [-27.8, -1, 0.55, 41.5], // left
    [27.8, -1, 0.55, 41.5],  // right
  ];
  segments.forEach(([x, z, w, d]) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, d), stoneMat);
    curb.position.set(x, 0.275, z);
    curb.castShadow = true;
    curb.receiveShadow = true;
    root.add(curb);

    const hedge = new THREE.Mesh(
      new THREE.BoxGeometry(w > d ? w - 0.5 : 0.72, 0.72, d > w ? d - 0.5 : 0.72),
      hedgeMat
    );
    hedge.position.set(x, 0.88, z);
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    root.add(hedge);
  });

  return root;
}

/** Multi-tier central LatheGeometry fountain with animated water rings. */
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
    emissiveIntensity: 0.22,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
  });

  addShadow(g, tex, 7.6, 7.6, 0.09);

  // Outer stone basin via LatheGeometry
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

  // Tiered pedestal via LatheGeometry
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

  // Brass spout finial
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.56, 16), brassMat);
  finial.position.y = 3.04;
  finial.castShadow = true;
  g.add(finial);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(2.72, 2.72, 0.08, 36), waterMat);
  water.position.y = 0.72;
  g.add(water);
  animated.fountainWater = water;

  // Two concentric animated ripple rings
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

/** Hero Main Academic Block (10+ composite architectural parts). */
export function buildMainAcademicBlock(
  tex: CampusTextureLibrary,
  schoolTitle: string,
  subtitle: string,
  animated: AnimatedCampusParts
): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'main_block';
  group.position.set(0, 0, -11.5);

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
  const tealMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    roughness: 0.34,
    metalness: 0.58,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    map: tex.windowColor,
    roughness: 0.1,
    metalness: 0.22,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe2b755,
    roughness: 0.28,
    metalness: 0.86,
  });

  addShadow(group, tex, 18.8, 10.2, 0.03);

  // 1. Stepped stone plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.58, 7.6), wallMat);
  plinth.position.y = 0.29;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const steps = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.3, 1.8), wallMat);
  steps.position.set(0, 0.15, 4.3);
  steps.receiveShadow = true;
  group.add(steps);

  // 2. Central 2-story atrium body + recessed wings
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

    const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.16, 0.16), tealMat);
    wingTrim.position.set(x, 4.74, 2.62);
    group.add(wingTrim);

    // Wing curtain glass bands
    const wingGlass = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.8, 0.16), glassMat);
    wingGlass.position.set(x, 2.75, 2.52);
    group.add(wingGlass);
  });

  // 3. Central roof parapet + overhang cornice
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.46, 6.8), slateMat);
  cornice.position.y = 6.18;
  cornice.castShadow = true;
  group.add(cornice);

  // 4. Grand recessed glass bay
  const centerGlass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.1, 0.18), glassMat);
  centerGlass.position.set(0, 3.1, 3.12);
  group.add(centerGlass);

  // 5. Portico canopy + 4 classical columns
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.34, 1.9), slateMat);
  canopy.position.set(0, 4.92, 3.85);
  canopy.castShadow = true;
  group.add(canopy);

  const canopyBand = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.14, 0.16), tealMat);
  canopyBand.position.set(0, 4.76, 4.8);
  group.add(canopyBand);

  [-2.5, -0.9, 0.9, 2.5].forEach((cx) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.35, 16), wallMat);
    col.position.set(cx, 2.68, 4.35);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);
  });

  // 6. Beveled triangular pediment above portico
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
  pediment.position.set(0, 5.1, 4.26);
  pediment.castShadow = true;
  group.add(pediment);

  // 7. Rooftop clock turret + glowing clock dial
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
    new THREE.MeshStandardMaterial({
      map: tex.clockDial,
      roughness: 0.3,
      metalness: 0.1,
    })
  );
  clock.position.set(0, 7.45, 1.52);
  group.add(clock);

  // 8. Front Flagpole + animated waving pennant
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 7.8, 12), brassMat);
  pole.position.set(-5.6, 3.9, 5.2);
  pole.castShadow = true;
  group.add(pole);

  const flagGeo = new THREE.PlaneGeometry(1.85, 0.95, 12, 4);
  flagGeo.translate(0.92, 0, 0);
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      emissive: 0x0f766e,
      emissiveIntensity: 0.18,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  flagMesh.position.set(-5.6, 7.25, 5.2);
  group.add(flagMesh);
  animated.flagMesh = flagMesh;
  animated.flagBasePositions = new Float32Array(
    (flagGeo.attributes.position as THREE.BufferAttribute).array
  );

  // 9. Dynamic School Name Plaque
  const plaque = createPlaqueMesh(tex, schoolTitle, subtitle, 5.4, 1.15);
  plaque.position.set(0, 5.6, 4.9);
  group.add(plaque);

  // 10. Beacon spire & halo
  const beacon = createBeaconCluster(0, 9.85, 0.4, 1.55);
  group.add(beacon.group);

  const selectionRing = createSelectionRing(17.5, 9.2);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('main_block', 17.4, 10.5, 9.4, 5.2);
  group.add(proxyMesh);

  return {
    id: 'main_block',
    group,
    beaconMat: beacon.beaconMat,
    beaconRing: beacon.beaconRing,
    beaconSpire: beacon.beaconSpire,
    proxyMesh,
    selectionRing,
    baseHeight: 9.85,
  };
}

/** Staff & Admin Wing Villa (west side). */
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
    metalness: 0.2,
  });

  addShadow(group, tex, 9.8, 11.4, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.45, 9.2), wallMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.6, 7.8), wallMat);
  body.position.y = 2.25;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Veranda roof overhang + timber pillars facing east toward courtyard
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.44, 9.4), slateMat);
  roof.position.set(0.35, 4.24, 0);
  roof.castShadow = true;
  group.add(roof);

  [-3.2, -1.0, 1.0, 3.2].forEach((z) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 0.24), warmTimber);
    col.position.set(3.65, 2.25, z);
    col.castShadow = true;
    group.add(col);
  });

  // East glass front & side windows
  const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 5.4), glassMat);
  eastGlass.position.set(3.32, 2.1, 0);
  group.add(eastGlass);

  // Skylight cupola dome
  const cupolaBase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.72, 16), wallMat);
  cupolaBase.position.y = 4.78;
  cupolaBase.castShadow = true;
  group.add(cupolaBase);

  const cupolaDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.35,
      metalness: 0.5,
    })
  );
  cupolaDome.position.y = 5.1;
  cupolaDome.castShadow = true;
  group.add(cupolaDome);

  const plaque = createPlaqueMesh(tex, 'STAFF & ADMIN', 'Faculty · Leaves', 4.4, 0.96);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(4.52, 4.05, 0);
  group.add(plaque);

  const beacon = createBeaconCluster(0, 6.2, 0, 1.25);
  group.add(beacon.group);

  const selectionRing = createSelectionRing(9.6, 10.6);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('staff_villa', 9.2, 7.2, 10.4, 3.6);
  group.add(proxyMesh);

  return {
    id: 'staff_villa',
    group,
    beaconMat: beacon.beaconMat,
    beaconRing: beacon.beaconRing,
    beaconSpire: beacon.beaconSpire,
    proxyMesh,
    selectionRing,
    baseHeight: 6.2,
  };
}

/** Modern Accounts & Finance Atrium (east side). */
export function buildFinanceAtrium(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'finance_atrium';
  group.position.set(14.6, 0, 2.5);

  const navyMat = new THREE.MeshStandardMaterial({
    color: 0x0b1628,
    roughness: 0.42,
    metalness: 0.52,
  });
  const tealFinMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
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

  addShadow(group, tex, 10.0, 11.4, 0.03);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.45, 9.4), stoneMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  group.add(plinth);

  const glassCube = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.1, 7.8), glassMat);
  glassCube.position.y = 2.5;
  glassCube.castShadow = true;
  glassCube.receiveShadow = true;
  group.add(glassCube);

  // Corner piers
  [-3.25, 3.25].forEach((x) => {
    [-3.95, 3.95].forEach((z) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.35, 0.45), navyMat);
      pier.position.set(x, 2.6, z);
      pier.castShadow = true;
      group.add(pier);
    });
  });

  // Cantilevered roof canopy facing west toward courtyard
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.48, 9.6), navyMat);
  roof.position.set(-0.5, 4.75, 0);
  roof.castShadow = true;
  group.add(roof);

  // Clerestory lantern box
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 5.4), tealFinMat);
  lantern.position.y = 5.42;
  lantern.castShadow = true;
  group.add(lantern);

  // Vertical anodized teal solar fins along courtyard facade
  for (let i = -3; i <= 3; i += 1) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.0, 0.46), tealFinMat);
    fin.position.set(-3.45, 2.45, i * 1.05);
    fin.castShadow = true;
    group.add(fin);
  }

  const plaque = createPlaqueMesh(tex, 'FINANCE ATRIUM', 'Fees · Accounts', 4.6, 0.98);
  plaque.rotation.y = -Math.PI / 2;
  plaque.position.set(-4.84, 4.68, 0);
  group.add(plaque);

  const beacon = createBeaconCluster(0, 5.9, 0, 1.3);
  group.add(beacon.group);

  const selectionRing = createSelectionRing(9.8, 10.6);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('finance_atrium', 9.4, 7.2, 10.4, 3.6);
  group.add(proxyMesh);

  return {
    id: 'finance_atrium',
    group,
    beaconMat: beacon.beaconMat,
    beaconRing: beacon.beaconRing,
    beaconSpire: beacon.beaconSpire,
    proxyMesh,
    selectionRing,
    baseHeight: 5.9,
  };
}

/** Parent Helpdesk & Complaints Lodge near the main entrance. */
export function buildComplaintsLodge(tex: CampusTextureLibrary): CampusBuildingHandle {
  const group = new THREE.Group();
  group.name = 'complaints_lodge';
  group.position.set(-8.6, 0, 13.6);

  const wallMat = new THREE.MeshStandardMaterial({
    map: tex.stoneColor,
    roughnessMap: tex.stoneRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const terraMat = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    roughness: 0.72,
    metalness: 0.08,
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

  addShadow(group, tex, 7.8, 6.2, 0.03);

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

  const accentBand = new THREE.Mesh(new THREE.BoxGeometry(6.86, 0.16, 0.16), terraMat);
  accentBand.position.set(0, 3.08, 2.62);
  group.add(accentBand);

  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.9, 0.15), glassMat);
  frontGlass.position.set(0, 1.65, 2.08);
  group.add(frontGlass);

  const plaque = createPlaqueMesh(tex, 'PARENT HELPDESK', 'Queries · Support', 4.1, 0.88);
  plaque.position.set(0, 3.45, 2.66);
  group.add(plaque);

  const beacon = createBeaconCluster(0, 3.45, 0, 1.05);
  group.add(beacon.group);

  const selectionRing = createSelectionRing(7.4, 6.2);
  group.add(selectionRing);

  const proxyMesh = createProxyBox('complaints_lodge', 7.2, 5.2, 5.8, 2.6);
  group.add(proxyMesh);

  return {
    id: 'complaints_lodge',
    group,
    beaconMat: beacon.beaconMat,
    beaconRing: beacon.beaconRing,
    beaconSpire: beacon.beaconSpire,
    proxyMesh,
    selectionRing,
    baseHeight: 3.45,
  };
}

/** Main curved entrance gate arch with stone piers and lanterns. */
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
    const sh = addShadow(g, tex, 2.2, 2.2, 0.03);
    sh.position.x = x;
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
  const arch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.2, 12, false), metalMat);
  arch.castShadow = true;
  g.add(arch);

  const plaque = createPlaqueMesh(tex, title, 'Main Campus Gate', 5.2, 1.0);
  plaque.position.set(0, 5.8, 0.22);
  g.add(plaque);

  return g;
}

export function getClassPavilionPosition(index: number, total: number): [number, number, number] {
  // Position cleanly in two balanced wing rows framing the central plaza
  if (total <= 4) {
    const offsets: Array<[number, number]> = [
      [-14.6, -5.6],
      [14.6, -5.6],
      [-14.6, -12.6],
      [14.6, -12.6],
    ];
    const [x, z] = offsets[index] || [0, -18];
    return [x, 0, z];
  }
  const perRow = Math.ceil(total / 2);
  const row = index < perRow ? 0 : 1;
  const col = row === 0 ? index : index - perRow;
  if (row === 0) {
    const spacing = 6.8;
    const z = -10.8 + (col - (perRow - 1) / 2) * spacing;
    return [-19.4, 0, z];
  }
  const spacing = 6.8;
  const z = -10.8 + (col - (perRow - 1) / 2) * spacing;
  return [19.4, 0, z];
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
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    roughness: 0.36,
    metalness: 0.55,
  });

  addShadow(group, tex, 6.2, 6.2, 0.03);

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

  // Louver overhang & window facing courtyard
  const awning = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 3.6), accentMat);
  awning.position.set(2.35, 2.58, 0);
  awning.castShadow = true;
  group.add(awning);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 3.0), glassMat);
  glass.position.set(2.07, 1.65, 0);
  group.add(glass);

  const plaque = createPlaqueMesh(tex, title, subtitle, 3.4, 0.8);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(2.5, 3.26, 0);
  group.add(plaque);

  const beacon = createBeaconCluster(0, 3.42, 0, 0.92);
  group.add(beacon.group);

  const selectionRing = createSelectionRing(5.8, 5.8);
  group.add(selectionRing);

  const proxyMesh = createProxyBox(id, 5.2, 5.0, 5.4, 2.5);
  group.add(proxyMesh);

  return {
    id,
    group,
    beaconMat: beacon.beaconMat,
    beaconRing: beacon.beaconRing,
    beaconSpire: beacon.beaconSpire,
    proxyMesh,
    selectionRing,
    baseHeight: 3.42,
  };
}

/** Composite miniature school bus parked along the access drive. */
export function buildSchoolBus(tex: CampusTextureLibrary, x: number, z: number, rotY = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0.05, z);
  g.rotation.y = rotY;

  addShadow(g, tex, 5.2, 2.3, 0.02);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.34,
    metalness: 0.25,
  });
  const navyMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.45,
    metalness: 0.35,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.92,
    metalness: 0.05,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.08,
    metalness: 0.45,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.7,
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

  const ac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.78), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }));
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

/** Instanced multi-part trees and avenue lamp posts for rich scale at low draw cost. */
export function buildInstancedTreesAndLamps(scene: THREE.Scene): void {
  const treeCoords: Array<[number, number]> = [
    [-24, -18], [-19, -19], [-12, -19.5], [12, -19.5], [19, -19], [24, -18],
    [-24.5, -10], [-25, 0], [-24.5, 9], [-24.5, 16],
    [24.5, -10], [25, 0], [24.5, 9], [24.5, 16],
    [-16, 16.5], [-19.5, 16.5], [16, 16.5], [19.5, 16.5],
    [8.2, 12.8], [11.2, 14.4], [12.8, 10.6],
    [-34, -26], [-28, -32], [28, -30], [36, -24], [-36, 8], [36, 6],
    [-33, 28], [33, 28], [0, -32], [-14, -30], [16, -29],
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
    const scale = 0.85 + ((i * 37) % 30) / 100; // ±15% natural jitter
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
    [-2.4, 15.5], [2.4, 15.5],
    [-2.4, 9.8], [2.4, 9.8],
    [-9.5, 4.6], [9.5, 4.6],
    [-9.5, -2.6], [9.5, -2.6],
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
