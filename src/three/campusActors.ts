import * as THREE from 'three';
import type { CampusTextureLibrary } from './campusTextures';

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  head: THREE.Group;
}

export interface WalkingActor {
  rig: CharacterRig;
  waypoints: THREE.Vector3[];
  segment: number;
  t: number;
  speed: number;
  phase: number;
  loopPause: number;
}

export interface PlaygroundActor {
  rig: CharacterRig;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  facingBall?: THREE.Mesh;
}

export interface CampusLifeRegistry {
  group: THREE.Group;
  walkers: WalkingActor[];
  footballPlayers: PlaygroundActor[];
  basketballPlayers: PlaygroundActor[];
  football: THREE.Mesh;
  basketball: THREE.Mesh;
  swings: THREE.Group[];
  heroWalker: WalkingActor;
}

const SKIN_TONES = [0xe8be9e, 0xd49c74, 0xc1855b, 0xf0c9ab, 0xb0754a];
const HAIR_TONES = [0x1c1917, 0x292524, 0x3b2a1a, 0x0f172a];
const BACKPACK_COLORS = [0x0d9488, 0xdc2626, 0x2563eb, 0xd97706, 0x7c3aed];

/** Articulated composite student figure (bottom-center pivot flush on Y=0). */
export function buildStudentCharacter(options: {
  uniformTop?: number;
  uniformBottom?: number;
  skinColor?: number;
  hairColor?: number;
  backpackColor?: number;
  hasBackpack?: boolean;
  scale?: number;
  seated?: boolean;
}): CharacterRig {
  const {
    uniformTop = 0xf8fafc,
    uniformBottom = 0x1e3a5f,
    skinColor = 0xdba57e,
    hairColor = 0x1c1917,
    backpackColor = 0x0d9488,
    hasBackpack = true,
    scale = 1,
    seated = false,
  } = options;

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65, metalness: 0.0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: uniformTop, roughness: 0.78, metalness: 0.02 });
  const pantMat = new THREE.MeshStandardMaterial({ color: uniformBottom, roughness: 0.82, metalness: 0.02 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9, metalness: 0.0 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65, metalness: 0.05 });

  const body = new THREE.Group();
  body.position.y = seated ? 0.46 : 0.62;
  root.add(body);

  // Torso (school shirt + collar tie stripe)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.2), shirtMat);
  torso.position.y = 0.21;
  torso.castShadow = true;
  body.add(torso);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.03), tieMat);
  tie.position.set(0, 0.24, 0.105);
  body.add(tie);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.05, 0.21), shoeMat);
  belt.position.y = 0.02;
  body.add(belt);

  // School Backpack (with front pocket detail)
  if (hasBackpack) {
    const bagMat = new THREE.MeshStandardMaterial({ color: backpackColor, roughness: 0.72, metalness: 0.06 });
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.13), bagMat);
    bag.position.set(0, 0.22, -0.16);
    bag.castShadow = true;
    body.add(bag);
    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.13, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
    );
    pocket.position.set(0, 0.15, -0.235);
    body.add(pocket);
  }

  // Head + Hair Cap
  const head = new THREE.Group();
  head.position.set(0, 0.46, 0);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), skinMat);
  skull.position.y = 0.12;
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 0.135, -0.01);
  head.add(hair);

  // Minimalist eyes so character reads warmly up close
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  [-0.045, 0.045].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), eyeMat);
    eye.position.set(ex, 0.125, 0.125);
    head.add(eye);
  });

  // Arms pivoting from shoulder
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.2, 0.37, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.042, 0.26, 8), shirtMat);
    sleeve.position.y = -0.13;
    sleeve.castShadow = true;
    arm.add(sleeve);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.position.y = -0.28;
    arm.add(hand);
    body.add(arm);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Legs pivoting from hip
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, seated ? 0.46 : 0.62, 0);
    if (seated) {
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.34), pantMat);
      thigh.position.set(0, -0.02, 0.16);
      leg.add(thigh);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.1), pantMat);
      shin.position.set(0, -0.22, 0.3);
      leg.add(shin);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.18), shoeMat);
      shoe.position.set(0, -0.42, 0.34);
      leg.add(shoe);
    } else {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.54, 8), pantMat);
      limb.position.y = -0.27;
      limb.castShadow = true;
      leg.add(limb);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.18), shoeMat);
      shoe.position.set(0, -0.57, 0.03);
      shoe.castShadow = true;
      leg.add(shoe);
    }
    root.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return { root, body, leftLeg, rightLeg, leftArm, rightArm, head };
}

/** Taller articulated adult teacher figure with blazer & teaching pointer. */
export function buildTeacherCharacter(options?: {
  coatColor?: number;
  skinColor?: number;
  hairColor?: number;
}): CharacterRig {
  const { coatColor = 0x0f766e, skinColor = 0xd49c74, hairColor = 0x1c1917 } = options || {};
  const rig = buildStudentCharacter({
    uniformTop: coatColor,
    uniformBottom: 0x0f172a,
    skinColor,
    hairColor,
    hasBackpack: false,
    scale: 1.28,
  });
  // Add teaching wooden pointer in right hand
  const pointer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.018, 0.68, 6),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 })
  );
  pointer.rotation.x = Math.PI / 2;
  pointer.position.set(0, -0.28, 0.32);
  rig.rightArm.add(pointer);
  return rig;
}

/** Build all living animated actors across the exterior campus. */
export function buildCampusLifeActors(): CampusLifeRegistry {
  const group = new THREE.Group();
  group.name = 'campus_life';

  const walkers: WalkingActor[] = [];

  // 1. Hero Student (boy with bright red-teal backpack walking from outside the gate right into the school!)
  const heroRig = buildStudentCharacter({
    uniformTop: 0xffffff,
    uniformBottom: 0x1e3a5f,
    skinColor: 0xdba57e,
    hairColor: 0x1c1917,
    backpackColor: 0xe11d48,
    hasBackpack: true,
    scale: 1.12,
  });
  const heroPath = [
    new THREE.Vector3(-0.8, 0.06, 26.2),
    new THREE.Vector3(-0.7, 0.06, 20.4), // enters main gate arch
    new THREE.Vector3(-0.6, 0.06, 12.2),
    new THREE.Vector3(-2.6, 0.08, 6.2),  // curves around central fountain plaza
    new THREE.Vector3(-5.0, 0.08, 0.0),
    new THREE.Vector3(-2.4, 0.08, -5.8),
    new THREE.Vector3(0, 0.08, -9.8),    // enters Main Academic Block stairs!
  ];
  heroRig.root.position.copy(heroPath[0]);
  group.add(heroRig.root);
  const heroWalker: WalkingActor = {
    rig: heroRig,
    waypoints: heroPath,
    segment: 0,
    t: 0,
    speed: 2.35,
    phase: 0,
    loopPause: 0,
  };
  walkers.push(heroWalker);

  // Additional students walking from gate / buses toward class wings, library & courtyard
  const extraRoutes: Array<{ path: THREE.Vector3[]; speed: number; phase: number; color: number }> = [
    {
      path: [
        new THREE.Vector3(1.1, 0.06, 25.0),
        new THREE.Vector3(1.0, 0.06, 18.8),
        new THREE.Vector3(1.2, 0.06, 9.5),
        new THREE.Vector3(4.2, 0.08, 3.0),
        new THREE.Vector3(11.5, 0.06, 2.5),
      ],
      speed: 2.05,
      phase: 1.4,
      color: 0x2563eb,
    },
    {
      path: [
        new THREE.Vector3(-10.5, 0.06, 22.8), // walking off parked yellow school bus!
        new THREE.Vector3(-4.2, 0.06, 20.6),
        new THREE.Vector3(-0.4, 0.06, 17.5),
        new THREE.Vector3(-0.4, 0.06, 8.8),
        new THREE.Vector3(-9.2, 0.06, 7.2),
        new THREE.Vector3(-14.5, 0.06, 7.2), // heading to Library!
      ],
      speed: 1.85,
      phase: 2.8,
      color: 0xd97706,
    },
    {
      path: [
        new THREE.Vector3(-1.4, 0.06, 21.8),
        new THREE.Vector3(-1.4, 0.06, 11.2),
        new THREE.Vector3(-1.6, 0.08, -4.6),
        new THREE.Vector3(-12.5, 0.06, -4.6),
        new THREE.Vector3(-16.5, 0.06, -12.0), // heading to Primary Class Wing
      ],
      speed: 2.1,
      phase: 4.1,
      color: 0x0d9488,
    },
    {
      path: [
        new THREE.Vector3(0.6, 0.06, 19.6),
        new THREE.Vector3(0.6, 0.06, 6.2),
        new THREE.Vector3(3.2, 0.08, -4.6),
        new THREE.Vector3(13.5, 0.06, -4.6),
        new THREE.Vector3(16.5, 0.06, -12.0), // heading to Senior Class Wing
      ],
      speed: 1.95,
      phase: 0.7,
      color: 0x7c3aed,
    },
    {
      path: [
        new THREE.Vector3(-4.2, 0.08, 2.2),
        new THREE.Vector3(0, 0.08, 5.2),
        new THREE.Vector3(4.2, 0.08, 2.2),
        new THREE.Vector3(0, 0.08, -4.8),
        new THREE.Vector3(-4.2, 0.08, 2.2),
      ],
      speed: 1.25,
      phase: 2.2,
      color: 0x0f766e,
    },
    {
      path: [
        new THREE.Vector3(-8.5, 0.06, -5.2),
        new THREE.Vector3(0, 0.06, -5.2),
        new THREE.Vector3(8.5, 0.06, -5.2),
        new THREE.Vector3(0, 0.06, -5.2),
        new THREE.Vector3(-8.5, 0.06, -5.2),
      ],
      speed: 1.35,
      phase: 3.5,
      color: 0x0284c7,
    },
  ];

  extraRoutes.forEach((r, idx) => {
    const isTeacherStroll = idx === 5;
    const rig = isTeacherStroll
      ? buildTeacherCharacter({ coatColor: 0x0f766e, skinColor: SKIN_TONES[idx % SKIN_TONES.length] })
      : buildStudentCharacter({
          uniformTop: idx % 2 === 0 ? 0xf8fafc : 0xe0f2fe,
          uniformBottom: 0x1e3a5f,
          skinColor: SKIN_TONES[idx % SKIN_TONES.length],
          hairColor: HAIR_TONES[idx % HAIR_TONES.length],
          backpackColor: r.color,
          hasBackpack: idx < 4,
          scale: 0.94 + (idx % 3) * 0.06,
        });
    rig.root.position.copy(r.path[0]);
    group.add(rig.root);
    walkers.push({
      rig,
      waypoints: r.path,
      segment: 0,
      t: (idx * 0.27) % 0.9,
      speed: r.speed,
      phase: r.phase,
      loopPause: 0,
    });
  });

  // 2. Active Football Pitch Kids (4 players chasing animated bouncing soccer ball!)
  const footballPlayers: PlaygroundActor[] = [];
  const pitchCenterX = 20.6;
  const pitchCenterZ = 13.4;
  const jerseyColors = [0x0d9488, 0xe11d48, 0x0d9488, 0xe11d48];
  for (let i = 0; i < 4; i += 1) {
    const rig = buildStudentCharacter({
      uniformTop: jerseyColors[i],
      uniformBottom: 0x0f172a,
      skinColor: SKIN_TONES[i % SKIN_TONES.length],
      hairColor: HAIR_TONES[i % HAIR_TONES.length],
      hasBackpack: false,
      scale: 0.95,
    });
    group.add(rig.root);
    footballPlayers.push({
      rig,
      centerX: pitchCenterX + (i < 2 ? -2.1 : 2.1),
      centerZ: pitchCenterZ + (i % 2 === 0 ? -1.4 : 1.4),
      radiusX: 1.9,
      radiusZ: 1.6,
      speed: 1.4 + (i % 2) * 0.35,
      phase: i * 1.55,
    });
  }

  const football = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  football.castShadow = true;
  football.position.set(pitchCenterX, 0.24, pitchCenterZ);
  group.add(football);

  // 3. Active Basketball Court Kids (2 players + bouncing orange basketball!)
  const basketballPlayers: PlaygroundActor[] = [];
  const courtCenterX = 9.4;
  const courtCenterZ = 13.4;
  for (let i = 0; i < 2; i += 1) {
    const rig = buildStudentCharacter({
      uniformTop: i === 0 ? 0xf59e0b : 0x2563eb,
      uniformBottom: 0x1e293b,
      skinColor: SKIN_TONES[(i + 2) % SKIN_TONES.length],
      hairColor: HAIR_TONES[(i + 1) % HAIR_TONES.length],
      hasBackpack: false,
      scale: 1.0,
    });
    group.add(rig.root);
    basketballPlayers.push({
      rig,
      centerX: courtCenterX,
      centerZ: courtCenterZ,
      radiusX: 2.2,
      radiusZ: 1.4,
      speed: 1.75,
      phase: i * Math.PI,
    });
  }

  const basketball = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.52 })
  );
  basketball.castShadow = true;
  basketball.position.set(courtCenterX, 0.26, courtCenterZ);
  group.add(basketball);

  // 4. Playground Animated Double Swing Set (beside the basketball court)
  const swings: THREE.Group[] = [];
  const swingSet = new THREE.Group();
  swingSet.position.set(14.8, 0.04, 18.2);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.38, metalness: 0.65 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });

  // A-frame supports
  [-1.9, 1.9].forEach((sx) => {
    [-0.55, 0.55].forEach((tilt) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.75, 8), frameMat);
      leg.position.set(sx, 1.32, tilt * 1.15);
      leg.rotation.x = -tilt * 0.42;
      leg.castShadow = true;
      swingSet.add(leg);
    });
  });
  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.1, 10), frameMat);
  topBar.rotation.z = Math.PI / 2;
  topBar.position.y = 2.6;
  topBar.castShadow = true;
  swingSet.add(topBar);

  [-0.75, 0.75].forEach((ox, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(ox, 2.6, 0);
    [-0.26, 0.26].forEach((rx) => {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.9, 6), ropeMat);
      chain.position.set(rx, -0.95, 0);
      pivot.add(chain);
    });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.28), seatMat);
    seat.position.set(0, -1.9, 0);
    seat.castShadow = true;
    pivot.add(seat);

    // Put a little child sitting on the first swing!
    if (idx === 0) {
      const kid = buildStudentCharacter({
        uniformTop: 0xfef3c7,
        uniformBottom: 0x0f766e,
        hasBackpack: false,
        scale: 0.74,
        seated: true,
      });
      kid.root.position.set(0, -1.9, 0);
      pivot.add(kid.root);
    }
    swingSet.add(pivot);
    swings.push(pivot);
  });
  group.add(swingSet);

  return {
    group,
    walkers,
    footballPlayers,
    basketballPlayers,
    football,
    basketball,
    swings,
    heroWalker,
  };
}

const _tmpTarget = new THREE.Vector3();

/** Update all exterior campus characters, sports balls & playground swings (zero GC allocations). */
export function updateCampusLife(life: CampusLifeRegistry, dt: number, elapsed: number): void {
  // Walking students & teachers
  for (let i = 0; i < life.walkers.length; i += 1) {
    const w = life.walkers[i];
    if (w.loopPause > 0) {
      w.loopPause -= dt;
      w.rig.leftLeg.rotation.x = 0;
      w.rig.rightLeg.rotation.x = 0;
      w.rig.leftArm.rotation.x = 0;
      w.rig.rightArm.rotation.x = 0;
      continue;
    }

    const from = w.waypoints[w.segment];
    const to = w.waypoints[(w.segment + 1) % w.waypoints.length];
    const dist = Math.max(0.2, from.distanceTo(to));
    w.t += (dt * w.speed) / dist;

    if (w.t >= 1) {
      w.t = 0;
      w.segment += 1;
      if (w.segment >= w.waypoints.length - 1) {
        w.segment = 0;
        // Loop walkers return cleanly to the gate for continuous arrival storytelling
        const isClosedLoop = w.waypoints[0].distanceTo(w.waypoints[w.waypoints.length - 1]) < 0.5;
        if (!isClosedLoop) {
          w.rig.root.position.copy(w.waypoints[0]);
          w.loopPause = 1.1;
          continue;
        }
      }
    }

    const curFrom = w.waypoints[w.segment];
    const curTo = w.waypoints[(w.segment + 1) % w.waypoints.length];
    w.rig.root.position.lerpVectors(curFrom, curTo, w.t);
    _tmpTarget.set(curTo.x, w.rig.root.position.y, curTo.z);
    w.rig.root.lookAt(_tmpTarget);

    // Smooth walking limb swing & gentle bounce
    const swing = Math.sin(elapsed * 7.2 + w.phase) * 0.58;
    w.rig.leftLeg.rotation.x = swing;
    w.rig.rightLeg.rotation.x = -swing;
    w.rig.leftArm.rotation.x = -swing * 0.72;
    w.rig.rightArm.rotation.x = swing * 0.72;
    w.rig.body.position.y = 0.62 + Math.abs(Math.sin(elapsed * 7.2 + w.phase)) * 0.045;
  }

  // Football pitch players + bouncing soccer ball
  const fbx = 20.6 + Math.sin(elapsed * 1.1) * 2.8;
  const fbz = 13.4 + Math.cos(elapsed * 0.85) * 1.9;
  life.football.position.set(fbx, 0.22 + Math.abs(Math.sin(elapsed * 4.4)) * 0.42, fbz);
  life.football.rotation.x += dt * 3.8;
  life.football.rotation.z += dt * 2.6;

  for (let i = 0; i < life.footballPlayers.length; i += 1) {
    const p = life.footballPlayers[i];
    const x = p.centerX + Math.cos(elapsed * p.speed + p.phase) * p.radiusX;
    const z = p.centerZ + Math.sin(elapsed * p.speed + p.phase) * p.radiusZ;
    p.rig.root.position.set(x, 0.06, z);
    _tmpTarget.set(fbx, 0.06, fbz);
    p.rig.root.lookAt(_tmpTarget);
    const run = Math.sin(elapsed * 10.5 + p.phase) * 0.72;
    p.rig.leftLeg.rotation.x = run;
    p.rig.rightLeg.rotation.x = -run;
    p.rig.leftArm.rotation.x = -run * 0.8;
    p.rig.rightArm.rotation.x = run * 0.8;
    p.rig.body.position.y = 0.62 + Math.abs(Math.sin(elapsed * 10.5 + p.phase)) * 0.07;
  }

  // Basketball court players + bouncing orange ball
  const bbx = 9.4 + Math.sin(elapsed * 1.9) * 2.2;
  const bbz = 13.4 + Math.cos(elapsed * 1.2) * 1.1;
  life.basketball.position.set(bbx, 0.24 + Math.abs(Math.sin(elapsed * 5.8)) * 0.92, bbz);
  life.basketball.rotation.y += dt * 4.0;

  for (let i = 0; i < life.basketballPlayers.length; i += 1) {
    const p = life.basketballPlayers[i];
    const x = p.centerX + Math.cos(elapsed * p.speed + p.phase) * p.radiusX;
    const z = p.centerZ + Math.sin(elapsed * p.speed + p.phase) * p.radiusZ;
    p.rig.root.position.set(x, 0.07, z);
    _tmpTarget.set(bbx, 0.07, bbz);
    p.rig.root.lookAt(_tmpTarget);
    const dribble = Math.sin(elapsed * 9.0 + p.phase) * 0.65;
    p.rig.leftLeg.rotation.x = dribble;
    p.rig.rightLeg.rotation.x = -dribble;
    p.rig.rightArm.rotation.x = -0.9 + Math.sin(elapsed * 5.8) * 0.35;
    p.rig.leftArm.rotation.x = -0.45;
  }

  // Playground Swings
  life.swings.forEach((sw, idx) => {
    sw.rotation.x = Math.sin(elapsed * 2.1 + idx * 1.2) * (idx === 0 ? 0.52 : 0.18);
  });
}

export interface ClassroomInteriorHandle {
  group: THREE.Group;
  teacher: CharacterRig;
  students: CharacterRig[];
  fans: THREE.Group[];
  curtains: THREE.Mesh[];
  chalkParticles: THREE.Points;
  dispose: () => void;
}

export interface ClassroomBuildInfo {
  className: string;
  sectionName: string;
  teacherName: string;
  studentCount: number;
  attPct: number | null;
  lessonTopic: string;
}

/** Rich interactive walk-inside 3D Classroom diorama with animated teacher, seated students & lesson board. */
export function buildClassroomInterior(
  tex: CampusTextureLibrary,
  info: ClassroomBuildInfo
): ClassroomInteriorHandle {
  const group = new THREE.Group();
  group.name = 'classroom_interior';

  const roomW = 14.4;
  const roomD = 11.4;
  const roomH = 5.0;

  // Floor (warm oak planks)
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.woodFloorColor,
    roughness: 0.68,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.2, roomD), floorMat);
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  group.add(floor);

  // Cream plaster walls + sage dado wainscoting
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.9, metalness: 0.0 });
  const sageMat = new THREE.MeshStandardMaterial({ color: 0xdce7e3, roughness: 0.85, metalness: 0.0 });
  const woodTrim = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.72, metalness: 0.04 });
  const slateTrim = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.2 });

  // Front Teaching Wall (Z = -roomD/2)
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, 0.25), creamMat);
  frontWall.position.set(0, roomH / 2, -roomD / 2);
  frontWall.receiveShadow = true;
  group.add(frontWall);

  const frontDado = new THREE.Mesh(new THREE.BoxGeometry(roomW, 1.15, 0.28), sageMat);
  frontDado.position.set(0, 0.575, -roomD / 2 + 0.02);
  group.add(frontDado);

  // Right Wall (X = +roomW/2) with Classroom Door & Section Plaque
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, roomH, roomD), creamMat);
  rightWall.position.set(roomW / 2, roomH / 2, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 1.3), woodTrim);
  door.position.set(roomW / 2 - 0.12, 1.25, -2.8);
  group.add(door);

  const doorHandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.25, metalness: 0.85 })
  );
  doorHandle.position.set(roomW / 2 - 0.22, 1.18, -2.35);
  group.add(doorHandle);

  const roomPlaqueTex = tex.createPlaque(info.className, `Section ${info.sectionName} · Active`);
  const roomPlaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.42, 1.45),
    new THREE.MeshStandardMaterial({ map: roomPlaqueTex, roughness: 0.35 })
  );
  roomPlaque.position.set(roomW / 2 - 0.15, 2.75, -2.8);
  group.add(roomPlaque);

  // Left Window Wall (X = -roomW/2) with two bright sunlit panoramic windows & swaying curtains
  const leftWallLower = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.2, roomD), sageMat);
  leftWallLower.position.set(-roomW / 2, 0.6, 0);
  group.add(leftWallLower);

  const leftWallUpper = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.0, roomD), creamMat);
  leftWallUpper.position.set(-roomW / 2, roomH - 0.5, 0);
  group.add(leftWallUpper);

  [-roomD / 2 + 1.0, 0, roomD / 2 - 1.0].forEach((pz) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.3, roomH, 1.8), creamMat);
    pillar.position.set(-roomW / 2, roomH / 2, pz);
    group.add(pillar);
  });

  const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.72 });
  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xe6f4f1,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const curtains: THREE.Mesh[] = [];

  [-2.6, 2.6].forEach((wz) => {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.8), windowGlowMat);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(-roomW / 2 + 0.04, 2.6, wz);
    group.add(pane);

    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 0.08), slateTrim);
    mullion.position.set(-roomW / 2 + 0.1, 2.6, wz);
    group.add(mullion);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 3.6), woodTrim);
    sill.position.set(-roomW / 2 + 0.12, 1.2, wz);
    group.add(sill);

    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 2.9, 4, 6), curtainMat);
    curtain.rotation.y = Math.PI / 2;
    curtain.position.set(-roomW / 2 + 0.28, 2.62, wz - 1.3);
    group.add(curtain);
    curtains.push(curtain);
  });

  // Back ceiling beam & glowing recessed LED panels (no solid back wall so camera orbits cleanly!)
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide });
  const backBeam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.35, 0.35), slateTrim);
  backBeam.position.set(0, roomH, roomD / 2);
  group.add(backBeam);

  // Subtle side ceiling strip lights
  [-3.8, 3.8].forEach((lx) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.08, 7.6),
      new THREE.MeshBasicMaterial({ color: 0xfefce8 })
    );
    strip.position.set(lx, roomH - 0.1, -0.5);
    group.add(strip);
  });

  // Two smoothly spinning Ceiling Fans
  const fans: THREE.Group[] = [];
  [-3.4, 3.4].forEach((fx) => {
    const fan = new THREE.Group();
    fan.position.set(fx, roomH - 0.55, 0.4);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 14), slateTrim);
    fan.add(hub);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), slateTrim);
    rod.position.y = 0.28;
    fan.add(rod);
    for (let b = 0; b < 3; b += 1) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.03, 0.2), ceilingMat);
      const ang = (b * Math.PI * 2) / 3;
      blade.position.set(Math.cos(ang) * 0.78, 0, Math.sin(ang) * 0.78);
      blade.rotation.y = -ang;
      fan.add(blade);
    }
    group.add(fan);
    fans.push(fan);
  });

  // Front Raised Teaching Platform
  const stage = new THREE.Mesh(
    new THREE.BoxGeometry(roomW - 1.2, 0.18, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xb0845c, roughness: 0.72 })
  );
  stage.position.set(0, 0.09, -roomD / 2 + 1.55);
  stage.receiveShadow = true;
  group.add(stage);

  // Wide Framed Live Chalkboard
  const boardTex = tex.createChalkboard(
    info.className,
    info.sectionName,
    info.teacherName,
    info.studentCount,
    info.attPct,
    info.lessonTopic
  );
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.1, 0.18), woodTrim);
  boardFrame.position.set(-0.2, 2.65, -roomD / 2 + 0.16);
  boardFrame.castShadow = true;
  group.add(boardFrame);

  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(7.85, 2.75),
    new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.85,
      metalness: 0.0,
      emissive: 0x0b261c,
      emissiveIntensity: 0.22,
    })
  );
  boardFace.position.set(-0.2, 2.65, -roomD / 2 + 0.27);
  group.add(boardFace);

  const chalkTray = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.09, 0.24), woodTrim);
  chalkTray.position.set(-0.2, 1.2, -roomD / 2 + 0.34);
  group.add(chalkTray);

  // Wall Clock above the board + Educational Posters
  const clock = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshStandardMaterial({ map: tex.clockDial, roughness: 0.3 })
  );
  clock.position.set(5.1, 3.85, -roomD / 2 + 0.16);
  group.add(clock);

  const poster1Tex = tex.createPoster('CORE VALUES', '#0f766e', [
    '• Curiosity',
    '• Respect',
    '• Discipline',
    '• Teamwork',
    '• Excellence',
  ]);
  const poster1 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.65),
    new THREE.MeshStandardMaterial({ map: poster1Tex, roughness: 0.65 })
  );
  poster1.position.set(-5.6, 2.8, -roomD / 2 + 0.16);
  group.add(poster1);

  const poster2Tex = tex.createPoster('CLASS GOALS', '#1e3a5f', [
    '• 95%+ Attendance',
    '• Daily Reading',
    '• Lab Curiosity',
    '• Kindness First',
  ]);
  const poster2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.65),
    new THREE.MeshStandardMaterial({ map: poster2Tex, roughness: 0.65 })
  );
  poster2.position.set(5.2, 2.2, -roomD / 2 + 0.16);
  group.add(poster2);

  // Bookshelf along Right Rear Corner
  const shelfFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.6, 2.8), woodTrim);
  shelfFrame.position.set(roomW / 2 - 0.5, 1.3, 2.2);
  shelfFrame.castShadow = true;
  group.add(shelfFrame);
  const shelfFace = new THREE.Mesh(
    new THREE.PlaneGeometry(2.58, 2.38),
    new THREE.MeshStandardMaterial({ map: tex.bookshelfColor, roughness: 0.78 })
  );
  shelfFace.rotation.y = -Math.PI / 2;
  shelfFace.position.set(roomW / 2 - 0.82, 1.3, 2.2);
  group.add(shelfFace);

  // Teacher's Desk with Laptop, Globe & Stack of Books
  const tDesk = new THREE.Group();
  tDesk.position.set(3.4, 0.18, -roomD / 2 + 2.15);
  const tdTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 1.1), woodTrim);
  tdTop.position.y = 0.85;
  tdTop.castShadow = true;
  tDesk.add(tdTop);
  const tdFront = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.78, 0.08), woodTrim);
  tdFront.position.set(0, 0.44, 0.48);
  tDesk.add(tdFront);
  [-0.95, 0.95].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.96), slateTrim);
    leg.position.set(lx, 0.425, 0);
    tDesk.add(leg);
  });
  // Globe
  const globeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.16, 12), slateTrim);
  globeBase.position.set(0.68, 0.98, 0);
  tDesk.add(globeBase);
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.15 })
  );
  globe.position.set(0.68, 1.24, 0);
  tDesk.add(globe);
  // Laptop
  const lapBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.32), slateTrim);
  lapBase.position.set(-0.25, 0.92, 0.05);
  tDesk.add(lapBase);
  const lapScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.3, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35 })
  );
  lapScreen.position.set(-0.25, 1.07, -0.09);
  lapScreen.rotation.x = -0.2;
  tDesk.add(lapScreen);
  group.add(tDesk);

  // Potted Ficus Plant near Window
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.24, 0.48, 12),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
  );
  pot.position.set(-5.8, 0.24, -4.4);
  group.add(pot);
  const plant = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55, 1),
    new THREE.MeshStandardMaterial({ color: 0x2f6840, roughness: 0.88 })
  );
  plant.position.set(-5.8, 0.95, -4.4);
  group.add(plant);

  // Animated Teacher standing on stage facing students & board
  const teacher = buildTeacherCharacter({ coatColor: 0x0f766e, skinColor: 0xd49c74 });
  teacher.root.position.set(-0.4, 0.18, -roomD / 2 + 1.45);
  teacher.root.rotation.y = 0.25;
  group.add(teacher.root);

  // Rows of Student Desks & Seated Animated Students proportional to live student count!
  const students: CharacterRig[] = [];
  const totalSeats = 12;
  const occupiedCount = Math.min(totalSeats, Math.max(4, info.studentCount));
  const deskMat = new THREE.MeshStandardMaterial({ color: 0xd6a674, roughness: 0.7 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65 });
  const bookMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });

  const rowZs = [-1.2, 1.1, 3.4];
  const colXs = [-4.2, -1.4, 1.4, 4.2];
  let seatIdx = 0;

  for (let r = 0; r < rowZs.length; r += 1) {
    for (let c = 0; c < colXs.length; c += 1) {
      const x = colXs[c];
      const z = rowZs[r];
      const unit = new THREE.Group();
      unit.position.set(x, 0, z);

      // Desk
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.78), deskMat);
      top.position.set(0, 0.76, -0.3);
      top.castShadow = true;
      top.receiveShadow = true;
      unit.add(top);

      [-0.65, 0.65].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.76, 0.62), slateTrim);
        leg.position.set(lx, 0.38, -0.3);
        unit.add(leg);
      });

      // Open notebook on desk
      const notebook = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.28), bookMat);
      notebook.position.set(0, 0.815, -0.3);
      unit.add(notebook);

      // Chair
      const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.56), chairMat);
      cSeat.position.set(0, 0.44, 0.26);
      unit.add(cSeat);
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.06), chairMat);
      cBack.position.set(0, 0.68, 0.52);
      unit.add(cBack);

      if (seatIdx < occupiedCount) {
        const kid = buildStudentCharacter({
          uniformTop: seatIdx % 3 === 0 ? 0xe0f2fe : 0xf8fafc,
          uniformBottom: 0x1e3a5f,
          skinColor: SKIN_TONES[seatIdx % SKIN_TONES.length],
          hairColor: HAIR_TONES[seatIdx % HAIR_TONES.length],
          backpackColor: BACKPACK_COLORS[seatIdx % BACKPACK_COLORS.length],
          hasBackpack: false,
          scale: 0.96,
          seated: true,
        });
        kid.root.rotation.y = Math.PI; // facing the chalkboard!
        kid.root.position.set(0, 0, 0.22);
        unit.add(kid.root);
        students.push(kid);
      }

      group.add(unit);
      seatIdx += 1;
    }
  }

  // Subtle floating sunlit chalk-dust particles for cinematic depth
  const dustCount = 56;
  const positions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * (roomW - 2);
    positions[i * 3 + 1] = 0.8 + Math.random() * 3.6;
    positions[i * 3 + 2] = (Math.random() - 0.5) * (roomD - 2);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfef3c7,
    size: 0.065,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const chalkParticles = new THREE.Points(dustGeo, dustMat);
  group.add(chalkParticles);

  return {
    group,
    teacher,
    students,
    fans,
    curtains,
    chalkParticles,
    dispose: () => {
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
    },
  };
}

/** Smoothly animate the teacher teaching, students nodding/raising hands, ceiling fans & chalk dust. */
export function updateClassroomInterior(
  room: ClassroomInteriorHandle,
  dt: number,
  elapsed: number
): void {
  // Teacher gently paces along the chalkboard and gestures while teaching
  room.teacher.root.position.x = -0.3 + Math.sin(elapsed * 0.55) * 2.1;
  room.teacher.root.rotation.y = Math.sin(elapsed * 0.55) * 0.35 + (Math.cos(elapsed * 0.55) > 0 ? 0.15 : -0.15);
  room.teacher.rightArm.rotation.x = -1.15 + Math.sin(elapsed * 3.2) * 0.28;
  room.teacher.rightArm.rotation.z = Math.cos(elapsed * 2.2) * 0.18;
  room.teacher.leftArm.rotation.x = -0.35 + Math.sin(elapsed * 2.1) * 0.18;
  room.teacher.head.rotation.y = Math.sin(elapsed * 1.1) * 0.22;

  // Seated students listen, take notes, and periodically raise hands to answer!
  for (let i = 0; i < room.students.length; i += 1) {
    const s = room.students[i];
    s.head.rotation.x = Math.sin(elapsed * 1.4 + i * 0.9) * 0.08;
    s.head.rotation.y = Math.sin(elapsed * 0.8 + i * 1.3) * 0.12;
    const raiseWave = Math.sin(elapsed * 0.65 + i * 2.1);
    if (raiseWave > 0.82) {
      // Enthusiastically raising right hand!
      s.rightArm.rotation.x = THREE.MathUtils.damp(s.rightArm.rotation.x, -2.55, 6, dt);
    } else {
      // Writing in notebook
      s.rightArm.rotation.x = THREE.MathUtils.damp(
        s.rightArm.rotation.x,
        -0.85 + Math.sin(elapsed * 6.5 + i) * 0.08,
        6,
        dt
      );
    }
    s.leftArm.rotation.x = -0.78;
  }

  // Spinning ceiling fans
  room.fans.forEach((f) => {
    f.rotation.y += dt * 4.2;
  });

  // Gentle swaying sunlit curtains
  room.curtains.forEach((c, idx) => {
    const attr = c.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i += 1) {
      const y = attr.getY(i);
      const sway = Math.max(0, (1.4 - y) / 2.8) * 0.14;
      attr.setZ(i, Math.sin(elapsed * 1.8 + y * 1.5 + idx) * sway);
    }
    attr.needsUpdate = true;
  });

  // Subtle floating dust particles
  room.chalkParticles.rotation.y += dt * 0.025;
  room.chalkParticles.position.y = Math.sin(elapsed * 0.45) * 0.08;
}
