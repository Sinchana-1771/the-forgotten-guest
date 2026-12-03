import * as THREE from 'three';
import { gsap } from 'gsap';
import * as T from './textures';
import { QUALITY, settings, type Tier } from '../core/settings';
import { clamp } from '../core/math';

/**
 * The hotel exterior: gate, forecourt, facade, entrance, planters, car, trees,
 * sky. Everything is real 3D geometry; there are no images standing in for it.
 *
 * World units are metres. The facade front plane is z = 0. The guest approaches
 * from +z and travels towards -z. The doorway is centred on x = 0.
 */

export interface World {
  group: THREE.Group;
  update(dt: number): void;
}

export interface Exterior extends World {
  /**
   * Opens the entrance doors in step with journey progress (0 = closed, 1 =
   * fully open). Driven by the scroll-smoothed progress value every frame, not
   * by elapsed time, so the doors are always exactly where the camera's
   * progress says they should be: paused scroll holds them still, scrolling
   * back closes them again, and there is no animation to desync or replay.
   */
  setDoorProgress(p: number): void;
}

/* Key dimensions (metres). Kept together so proportions are easy to tune. */
const DOOR_LEVEL = 0.72; // entrance floor height above the forecourt
const FLOOR_H = 3.6; // storey height of the wings
const GATE_Z = 24; // the line of the gate and fence

/** Entrance wall thickness (provisional) and where its back face sits, so
 * reception.ts can start its interior shell exactly where this wall ends. */
export const ENTRANCE_WALL_DEPTH = 0.9;
export const ENTRANCE_WALL_BACK = 0.3 - ENTRANCE_WALL_DEPTH; // -0.6
export const ENTRANCE_DOOR_LEVEL = DOOR_LEVEL;

interface Win {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  b: number; // brightness 0..1 (a few windows are dimmer)
}

export function createExterior(tier: Tier): Exterior {
  const q = QUALITY[tier];
  const rand = T.rng(7);
  const root = new THREE.Group();

  /* -------------------------------------------------------- materials */

  const stoneTex = T.makeStone();
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0xc2b3c4, roughness: 0.93 });
  const stoneDark = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x7d7283, roughness: 0.95 });
  const slateMat = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x4a4a5c, roughness: 0.75 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b242d, roughness: 0.9 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x0e0a13, roughness: 0.45, metalness: 0.6 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x1a2c1d, roughness: 1, flatShading: true });

  const glowTex = T.makeGlow();
  const barsTex = T.makeBars();

  // Emissive materials ignore tone mapping so they keep the reference's vivid warmth.
  const glassMat = new THREE.MeshBasicMaterial({ map: T.makeWindow(), toneMapped: false });
  const warmHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xff9a45,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const lanternGlassMat = new THREE.MeshBasicMaterial({ color: 0xffc47a, toneMapped: false });
  const lanternHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffa650,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const neonMat = new THREE.MeshBasicMaterial({ map: T.makeFacadeSign(), toneMapped: false });
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xc89a4e, toneMapped: false });
  const neonHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xd9a050,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const barsMat = new THREE.MeshBasicMaterial({
    map: barsTex,
    color: 0x0c0911,
    transparent: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });

  /* ---------------------------------------------------------- helpers */

  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const scaleUV = (g: THREE.BufferGeometry, su: number, sv: number) => {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
  };

  /** A block of masonry whose texture tiles at a fixed real-world size (3 m). */
  const stoneBox = (
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    mat: THREE.Material = stoneMat,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    scaleUV(g, w / 3, h / 3);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };

  /** An iron railing/fence panel. UVs repeat one bar every 0.22 m. */
  const rail = (len: number, h: number, x: number, y: number, z: number, rotY = 0) => {
    const g = new THREE.PlaneGeometry(len, h);
    scaleUV(g, len / 0.22, 1);
    const m = new THREE.Mesh(g, barsMat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    root.add(m);
  };

  /* --------------------------------------------------- scene data */

  // Windows on the two wings (three bays x three storeys each side).
  const wins: Win[] = [];
  for (const side of [-1, 1]) {
    for (let floor = 0; floor < 3; floor++) {
      for (const bx of [5.6, 9.6, 13.6]) {
        wins.push({
          x: side * bx,
          y: DOOR_LEVEL + FLOOR_H * floor + 1.9,
          z: 0,
          w: 1.4,
          h: 2.4,
          b: rand() < 0.12 ? 0.4 : 0.72 + rand() * 0.28,
        });
      }
    }
    // Dormer windows on the roof slope.
    wins.push({ x: side * 14.3, y: 12.95, z: 0.58, w: 0.9, h: 1.15, b: 0.9 });
    wins.push({ x: side * 7.5, y: 12.95, z: 0.58, w: 0.9, h: 1.15, b: 0.8 });
  }
  // Central bay: balcony window, upper window.
  wins.push({ x: 0, y: 7.4, z: 0.3, w: 1.5, h: 2.6, b: 1 });
  wins.push({ x: 0, y: 11.5, z: 0.3, w: 1.5, h: 2.4, b: 0.95 });

  // Lanterns: [x, y, z, lightIntensity]. Door pair first so they keep their
  // light on low-end devices where the light budget is smaller.
  const lanternSpots: { x: number; y: number; z: number; light: number }[] = [
    { x: -2.7, y: 3.2, z: 1.45, light: 22 },
    { x: 2.7, y: 3.2, z: 1.45, light: 22 },
    { x: -6.8, y: 3.7, z: GATE_Z - 1.4, light: 30 }, // lamp post, left
    { x: 3.55, y: 3.15, z: GATE_Z + 0.9, light: 20 }, // above hanging sign, right
  ];

  /* ---------------------------------------------- emissive elements */

  /**
   * Everything that glows is built by this function, which is called TWICE:
   * once for the real world and once into a mirrored group below the ground.
   * That mirrored copy is what shows through the wet paving as reflections.
   * Because it is real geometry, the reflections are always correct from any
   * camera position (a flat "decal" fake would slide as the camera moves).
   * It is cheap because only the glowing parts are duplicated.
   */
  const buildEmissive = (parent: THREE.Group) => {
    // Windows: one instanced draw call for glass, one for halos.
    const glass = new THREE.InstancedMesh(unitPlane, glassMat, wins.length);
    const halos = new THREE.InstancedMesh(unitPlane, warmHaloMat, wins.length);
    glass.frustumCulled = false;
    halos.frustumCulled = false;
    const m = new THREE.Matrix4();
    const qn = new THREE.Quaternion();
    const col = new THREE.Color();
    wins.forEach((w, i) => {
      m.compose(new THREE.Vector3(w.x, w.y, w.z + 0.11), qn, new THREE.Vector3(w.w, w.h, 1));
      glass.setMatrixAt(i, m);
      col.setScalar(w.b);
      glass.setColorAt(i, col);
      m.compose(new THREE.Vector3(w.x, w.y, w.z + 0.2), qn, new THREE.Vector3(w.w * 2.5, w.h * 1.8, 1));
      halos.setMatrixAt(i, m);
    });
    parent.add(glass, halos);

    // Lanterns: glass body and a soft halo.
    for (const l of lanternSpots) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.55, 0.3), lanternGlassMat);
      body.position.set(l.x, l.y, l.z);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), lanternHaloMat);
      halo.position.set(l.x, l.y, l.z + 0.3);
      parent.add(body, halo);
    }

    // Main enamel signboard and its two brass uprights.
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 2.0), neonMat);
    sign.position.set(0, 9.55, 1.3);
    parent.add(sign);
    for (const side of [-1, 1]) {
      const tube = new THREE.Mesh(unitBox, tubeMat);
      tube.scale.set(0.07, 3.6, 0.07);
      tube.position.set(side * 2.6, 7.7, 1.25);
      parent.add(tube);
      const tubeHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 4.4), neonHaloMat);
      tubeHalo.position.set(side * 2.6, 7.7, 1.2);
      parent.add(tubeHalo);
    }
    const signHalo = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), neonHaloMat);
    signHalo.position.set(0, 9.55, 1.15);
    parent.add(signHalo);
  };

  const lit = new THREE.Group();
  buildEmissive(lit);
  root.add(lit);

  const mirrored = new THREE.Group();
  buildEmissive(mirrored);
  mirrored.scale.y = -1; // reflect through the ground plane (y = 0)
  // Draw order: facade glow (0), mirrored copy (1), then the ground over it (2).
  mirrored.traverse((o) => (o.renderOrder = 1));
  root.add(mirrored);

  /* ------------------------------------------------------ the facade */

  // Wings and the projecting central bay.
  stoneBox(14, 11.6, 10, -10, 5.8, -5);
  stoneBox(14, 11.6, 10, 10, 5.8, -5);

  // Central bay: was one solid block (x in [-3,3], z in [-9.9,0.3]) with no
  // passage through it. Replaced with a genuine entrance wall (side piers +
  // lintel, leaving the doorway's footprint open) so the camera can actually
  // cross the threshold into reception beyond. The outer silhouette (x in
  // [-3,3], y in [0,13.8], front face at z=0.3) is kept identical to the old
  // block, so nothing changes seen from outside.
  //
  // Doorway hole, measured from the existing pilasters/fanlight (untouched):
  // x in [-1.6, 1.6]. The fanlight is a half-circle radius 1.3 centred at
  // y = DOOR_LEVEL + 3.3, so its top is at DOOR_LEVEL + 4.6 = 5.32.
  // ENTRANCE_WALL_DEPTH (0.9 m) is provisional, a believable masonry
  // thickness, not a measured value. Exported so reception.ts can align its
  // interior shell to exactly where this wall ends.
  const DOORWAY_HALF_W = 1.6; // measured: inner pilaster face
  const DOORWAY_TOP = DOOR_LEVEL + 4.6; // measured: fanlight top
  const ENTRANCE_WALL_MID = (0.3 + ENTRANCE_WALL_BACK) / 2;

  for (const side of [-1, 1]) {
    const pierW = 3 - DOORWAY_HALF_W; // 1.4
    const pierX = side * (DOORWAY_HALF_W + pierW / 2); // side * 2.3
    stoneBox(pierW, 13.8, ENTRANCE_WALL_DEPTH, pierX, 6.9, ENTRANCE_WALL_MID);
  }
  {
    const lintelH = 13.8 - DOORWAY_TOP;
    stoneBox(DOORWAY_HALF_W * 2, lintelH, ENTRANCE_WALL_DEPTH, 0, DOORWAY_TOP + lintelH / 2, ENTRANCE_WALL_MID);
  }

  // Window surrounds (instanced) and balconies.
  const frames = new THREE.InstancedMesh(unitBox, frameMat, wins.length);
  frames.frustumCulled = false;
  {
    const m = new THREE.Matrix4();
    const qn = new THREE.Quaternion();
    wins.forEach((w, i) => {
      m.compose(new THREE.Vector3(w.x, w.y, w.z), qn, new THREE.Vector3(w.w + 0.5, w.h + 0.45, 0.2));
      frames.setMatrixAt(i, m);
    });
    root.add(frames);
  }
  const balconies: { x: number; y: number; z: number; w: number }[] = [];
  for (const side of [-1, 1]) {
    for (const bx of [5.6, 13.6]) {
      for (const floor of [1, 2]) {
        balconies.push({ x: side * bx, y: DOOR_LEVEL + FLOOR_H * floor + 0.55, z: 0.45, w: 2.2 });
      }
    }
  }
  balconies.push({ x: 0, y: 6.05, z: 1.5, w: 2.8 });
  for (const b of balconies) {
    stoneBox(b.w, 0.14, 0.8, b.x, b.y, b.z, stoneDark);
    rail(b.w, 0.95, b.x, b.y + 0.55, b.z + 0.38);
  }

  // String courses and cornice give the flat facade some relief.
  for (const side of [-1, 1]) {
    for (const y of [DOOR_LEVEL + FLOOR_H, DOOR_LEVEL + FLOOR_H * 2]) {
      stoneBox(14.2, 0.16, 0.3, side * 10, y, 0.1, stoneDark);
    }
    stoneBox(14.5, 0.35, 0.7, side * 10, 11.7, 0.25, stoneDark);
  }
  stoneBox(6.4, 0.35, 0.7, 0, 13.9, 1.2, stoneDark);

  // Mansard roof: a steep sloping front plus a flat deck behind it.
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(14.4, 3.9, 0.35), slateMat);
    slope.position.set(side * 10, 13.2, -0.78);
    slope.rotation.x = -0.612;
    root.add(slope);
    stoneBox(14.4, 0.4, 8, side * 10, 14.9, -5.8, slateMat);
    // Dormers.
    for (const dx of [14.3, 7.5]) {
      stoneBox(1.6, 1.9, 1.2, side * dx, 12.95, 0.0, slateMat);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), slateMat);
      cap.scale.set(1, 0.8, 0.9);
      cap.position.set(side * dx, 13.9, 0.0);
      root.add(cap);
    }
  }
  // Central pavilion: slope, dome and finial.
  {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.1, 0.35), slateMat);
    slope.position.set(0, 15.35, 0.35);
    slope.rotation.x = -0.6;
    root.add(slope);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), slateMat);
    dome.scale.set(1, 0.85, 1);
    dome.position.set(0, 16.2, -1.6);
    root.add(dome);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.6, 8), ironMat);
    finial.position.set(0, 19.0, -1.6);
    root.add(finial);
  }

  /* ----------------------------------------------- the entrance portal */

  // Pilasters, lintel, fanlight and doors. The doors are closed here; how they
  // open is deliberately not decided yet.
  for (const side of [-1, 1]) {
    stoneBox(0.7, 5.6, 0.7, side * 1.95, DOOR_LEVEL + 2.8, 1.45, stoneMat);
    stoneBox(0.9, 0.35, 0.9, side * 1.95, DOOR_LEVEL + 0.18, 1.45, stoneDark);
    stoneBox(0.9, 0.3, 0.9, side * 1.95, DOOR_LEVEL + 5.55, 1.45, stoneDark);
  }
  stoneBox(5.0, 0.5, 1.0, 0, DOOR_LEVEL + 5.75, 1.4, stoneDark); // canopy / balcony base
  stoneBox(5.2, 0.28, 1.2, 0, DOOR_LEVEL + 6.05, 1.45, stoneMat);

  // The doorway opening itself (between the inner pilaster faces, x = ±1.6) is
  // wider than the two door leaves together (x = ±1.3), which already leaves
  // room for each leaf to swing on a hinge at its OUTER edge without the leaf
  // ever passing through the pilaster stone. No invented clearance was needed
  // for that part.
  //
  // What the reference images and existing geometry do NOT establish is any
  // depth behind the door plane to swing into, so the leaves hinge OUTWARD,
  // toward the guest/camera (a welcoming "opening towards you" reads better
  // here too). The only genuinely new geometry is a thin reveal strip lining
  // the inside of the opening, so the cutout doesn't look paper-thin once the
  // doors swing clear of it. Its depth (0.22 m) is a provisional placeholder,
  // not a measured or approved dimension.
  const REVEAL_DEPTH = 0.22;
  const revealMat = new THREE.MeshStandardMaterial({ color: 0x1c1420, roughness: 0.95 });
  // Two thin strips lining the SIDES of the opening (from the door plane back
  // to the stone face), one behind each leaf's hinge line, so the cutout
  // reads as a real wall thickness once a leaf swings clear of it. Centred in
  // x on the hinge line (side * 1.3), not across the doorway itself.
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(REVEAL_DEPTH, 3.5, 0.7);
    const jamb = new THREE.Mesh(g, revealMat);
    jamb.position.set(side * 1.3, DOOR_LEVEL + 1.75, 0.65);
    root.add(jamb);
  }

  const doorTex = T.makeDoorLeaf();
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xc9a15a, roughness: 0.35, metalness: 0.8 });
  const doorLeaves: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    // Hinge pivot sits at the OUTER edge of the leaf (x = side * 1.3), flush
    // with the inner pilaster face, so rotating the group swings the leaf
    // about that edge instead of its centre.
    const hinge = new THREE.Group();
    hinge.position.set(side * 1.3, 0, 1.0);
    root.add(hinge);
    doorLeaves.push(hinge);

    const leaf = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 3.3),
      new THREE.MeshBasicMaterial({ map: doorTex, toneMapped: false, side: THREE.DoubleSide }),
    );
    // Offset from the hinge by half the leaf width, on the side towards x = 0.
    leaf.position.set(side * -0.65, DOOR_LEVEL + 1.65, 0);
    if (side === 1) leaf.scale.x = -1;
    hinge.add(leaf);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), handleMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(side * -1.12, DOOR_LEVEL + 1.55, 0.07);
    hinge.add(handle);
  }
  const fan = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 32, 0, Math.PI),
    new THREE.MeshBasicMaterial({ map: T.makeFanlight(), toneMapped: false }),
  );
  fan.position.set(0, DOOR_LEVEL + 3.3, 1.0);
  root.add(fan);
  stoneBox(2.9, 0.12, 0.16, 0, DOOR_LEVEL + 3.33, 1.02, frameMat);

  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.67),
    new THREE.MeshBasicMaterial({ map: T.makeForgottenGuestPlaque(), toneMapped: true }),
  );
  plaque.position.set(-2.55, 1.95, 1.16);
  root.add(plaque);

  // Lantern fittings (the glowing glass lives in `buildEmissive`).
  for (const l of lanternSpots) {
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.26, 4), ironMat);
    cap.position.set(l.x, l.y + 0.4, l.z);
    cap.rotation.y = Math.PI / 4;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), ironMat);
    base.position.set(l.x, l.y - 0.31, l.z);
    root.add(cap, base);
  }

  // Stone ledge and dark timber backing make the sign part of the facade.
  stoneBox(6.0, 0.2, 0.5, 0, 8.45, 1.35, stoneDark);
  const signBacking = new THREE.Mesh(
    new THREE.BoxGeometry(6.3, 2.3, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x170e0b, roughness: 0.84 }),
  );
  signBacking.position.set(0, 9.55, 1.2);
  root.add(signBacking);
  for (const side of [-1, 1]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.45), ironMat);
    bracket.position.set(side * 2.7, 8.8, 1.3);
    root.add(bracket);
  }

  /* ------------------------------------------------------ steps etc. */

  // Five risers rising to the door level.
  const landingDepth = 1.2;
  const stepDepth = 0.7;
  const riser = DOOR_LEVEL / 5;
  let z = 1.1;
  for (let i = 0; i < 5; i++) {
    const depth = i === 0 ? landingDepth : stepDepth;
    const top = DOOR_LEVEL - riser * i;
    stoneBox(5.2, top, depth, 0, top / 2, z + depth / 2, i % 2 ? stoneDark : stoneMat);
    z += depth;
  }
  const stepsEndZ = z; // about 5.1 m

  // Low side walls with end piers and ball finials, plus iron rails on top.
  for (const side of [-1, 1]) {
    stoneBox(0.5, 0.95, stepsEndZ - 1.1, side * 3.05, 0.5, 1.1 + (stepsEndZ - 1.1) / 2, stoneMat);
    rail(stepsEndZ - 1.8, 0.7, side * 3.05, 1.3, 1.5 + (stepsEndZ - 1.8) / 2, Math.PI / 2);
    for (const pz of [1.5, stepsEndZ - 0.3]) {
      stoneBox(0.7, 1.5, 0.7, side * 3.05, 0.75, pz, stoneMat);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), stoneDark);
      ball.position.set(side * 3.05, 1.78, pz);
      root.add(ball);
    }
  }

  // Four stone planters with clipped shrubs, flanking the approach.
  for (const px of [-3.9, -6.3, 3.9, 6.3]) {
    stoneBox(1.05, 0.85, 1.05, px, 0.43, 4.4, stoneMat);
    const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), shrubMat);
    shrub.scale.set(1, 0.85, 1);
    shrub.position.set(px, 1.2, 4.4);
    root.add(shrub);
  }

  /* ---------------------------------------------- gate, fence, post */

  for (const side of [-1, 1]) {
    // Fence runs from each gate pier out towards the edge of the property.
    const len = 30;
    rail(len, 2.0, side * (5.2 + len / 2 + 0.45), 1.0, GATE_Z);
    // Gate leaf, shown swung open against the approach.
    rail(4.2, 2.2, side * 4.6, 1.1, GATE_Z - 2.1, Math.PI / 2);
    // Pier.
    stoneBox(0.95, 3.4, 0.95, side * 5.2, 1.7, GATE_Z, stoneMat);
    stoneBox(1.15, 0.28, 1.15, side * 5.2, 3.5, GATE_Z, stoneDark);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), stoneDark);
    ball.position.set(side * 5.2, 3.95, GATE_Z);
    root.add(ball);
  }

  // Lamp post (left), standing just inside the gate.
  {
    const lx = -6.8;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 3.2, 10), ironMat);
    pole.position.set(lx, 1.6, GATE_Z - 1.4);
    root.add(pole);
  }

  // Hanging sign (right): bracket from the pier, plate, small lamp above.
  {
    const bracket = new THREE.Mesh(unitBox, ironMat);
    bracket.scale.set(1.7, 0.07, 0.07);
    bracket.position.set(4.35, 3.05, GATE_Z + 0.9);
    root.add(bracket);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.35),
      new THREE.MeshBasicMaterial({ map: T.makeHotelSign(), side: THREE.DoubleSide }),
    );
    plate.position.set(3.7, 2.2, GATE_Z + 0.95);
    plate.rotation.y = 0.28;
    root.add(plate);
  }

  /* ------------------------------------------------------- the car */

  {
    const car = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: 0x0d0c13, roughness: 0.35, metalness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.9, 1.75), paint);
    body.position.y = 0.85;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.55), paint);
    cabin.position.set(-0.3, 1.6, 0);
    const fenderL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 2.1), paint);
    fenderL.position.set(1.5, 0.75, 0);
    const fenderR = fenderL.clone();
    fenderR.position.x = -1.7;
    car.add(body, cabin, fenderL, fenderR);
    const tyre = new THREE.MeshStandardMaterial({ color: 0x050407, roughness: 0.9 });
    for (const [wx, wz] of [[1.6, 0.95], [1.6, -0.95], [-1.6, 0.95], [-1.6, -0.95]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), tyre);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.42, wz);
      car.add(wheel);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), lanternGlassMat);
    lamp.position.set(2.35, 0.95, 0.5);
    const lamp2 = lamp.clone();
    lamp2.position.z = -0.5;
    car.add(lamp, lamp2);
    car.position.set(-9.6, 0, 13.5);
    car.rotation.y = -0.32;
    root.add(car);
  }

  /* --------------------------------------------- ground and backdrop */

  // Opaque dark floor far below, so the sky never shows through the wet ground.
  const underlay = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshBasicMaterial({ color: 0x07040b }),
  );
  underlay.rotation.x = -Math.PI / 2;
  underlay.position.y = -40;
  root.add(underlay);

  // The wet forecourt: semi-transparent so the mirrored glow shows through it.
  // Where the opacity map is lower (puddles) the reflection is stronger.
  const flags = T.makeFlagstones();
  flags.repeat.set(70, 70);
  const puddles = T.makePuddleAlpha();
  puddles.repeat.set(10, 10);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({
      map: flags,
      alphaMap: puddles,
      transparent: true,
      roughness: 0.22,
      metalness: 0.15,
      color: 0xb7a9c4,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = 2;
  root.add(ground);

  // Sky dome (not affected by fog, so the horizon glow survives).
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 16),
    new THREE.MeshBasicMaterial({ map: T.makeSky(), side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false }),
  );
  sky.renderOrder = -10;
  root.add(sky);

  // Pine silhouettes, instanced. Behind the hotel and along both sides.
  {
    const cone = new THREE.ConeGeometry(2.6, 1, 8);
    cone.translate(0, 0.5, 0);
    const trees = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color: 0x0b0913 }), q.trees);
    trees.frustumCulled = false;
    const m = new THREE.Matrix4();
    const qn = new THREE.Quaternion();
    for (let i = 0; i < q.trees; i++) {
      const behind = rand() < 0.6;
      const tx = behind ? (rand() - 0.5) * 170 : (rand() < 0.5 ? -1 : 1) * (26 + rand() * 40);
      const tz = behind ? -16 - rand() * 60 : -10 + rand() * 26;
      const h = 9 + rand() * 9;
      m.compose(new THREE.Vector3(tx, 0, tz), qn, new THREE.Vector3(1 + rand() * 0.6, h, 1 + rand() * 0.6));
      trees.setMatrixAt(i, m);
    }
    root.add(trees);
  }

  /* --------------------------------------------------------- lighting */

  root.add(new THREE.HemisphereLight(0x6b5aa8, 0x241418, 0.85));
  // Very dim frontal fill, so the facade stays readable without looking floodlit.
  const fill = new THREE.DirectionalLight(0x6c5b9a, 0.35);
  fill.position.set(-8, 14, 40);
  root.add(fill);

  const lights: { light: THREE.PointLight; base: number }[] = [];
  const addLight = (color: number, intensity: number, dist: number, x: number, y: number, z: number) => {
    if (lights.length >= q.pointLights) return;
    const light = new THREE.PointLight(color, intensity, dist, 2);
    light.position.set(x, y, z);
    root.add(light);
    lights.push({ light, base: intensity });
    return light;
  };
  // Order = priority; low-tier devices only get the first few.
  const NEON_BASE = 110;
  const neonLight = addLight(0xe0a050, NEON_BASE, 26, 0, 8.6, 4.5);
  lanternSpots.forEach((l) => addLight(0xffb36b, l.light * 3, 12, l.x, l.y, l.z + 0.7));

  /* ------------------------------------------------- neon instability */

  /**
   * The sign occasionally dips and recovers: restrained and infrequent, never
   * more than two dips per second, so it stays within photosensitivity limits.
   * It is a GSAP timeline on a plain object; `update()` copies the value onto
   * the materials, and only when it changed.
   */
  const neon = { level: 1 };
  let applied = -1;
  const applyNeon = () => {
    // The lamps dip; the enamel remains legible instead of vanishing.
    neonMat.color.setScalar(0.45 + 0.55 * neon.level);
    tubeMat.color.setHex(0xc89a4e).multiplyScalar(0.25 + 0.75 * neon.level);
    neonHaloMat.opacity = 0.32 * neon.level;
    if (neonLight) neonLight.intensity = NEON_BASE * neon.level;
    applied = neon.level;
  };
  const scheduleDip = () => {
    gsap.delayedCall(gsap.utils.random(8, 16), () => {
      if (settings.reducedMotion) {
        scheduleDip();
        return;
      }
      const tl = gsap.timeline({ onComplete: scheduleDip });
      tl.to(neon, { level: 0.32, duration: 0.16, ease: 'power2.in' })
        .to(neon, { level: 1, duration: 0.45, ease: 'power2.out' });
      if (Math.random() < 0.3) {
        tl.to(neon, { level: 0.55, duration: 0.14, ease: 'power2.in' }, '+=0.4')
          .to(neon, { level: 1, duration: 0.5, ease: 'power2.out' });
      }
    });
  };
  scheduleDip();

  // Full swing: enough to clear a passing guest without the leaf visually
  // overlapping the facade stone beside it. 100 degrees, outward.
  const DOOR_OPEN_RAD = (100 * Math.PI) / 180;
  let doorProgress = 0;

  return {
    group: root,
    update() {
      if (neon.level !== applied) applyNeon();
    },
    setDoorProgress(p: number) {
      doorProgress = clamp(p, 0, 1);
      const angle = doorProgress * DOOR_OPEN_RAD;
      doorLeaves[0].rotation.y = angle; // left leaf swings toward -x
      doorLeaves[1].rotation.y = -angle; // right leaf swings toward +x
    },
  };
}
