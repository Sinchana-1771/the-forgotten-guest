import * as THREE from 'three';
import * as T from './textures';
import {
  box,
  carpetTexture,
  createArmchair,
  createCabinet,
  createPainting,
  createRoundTable,
  createTableLamp,
  createWallLamp,
  mats,
  tiledPlane,
} from './decor';
import { ENTRANCE_WALL_BACK, ENTRANCE_DOOR_LEVEL, type World } from './exterior';

/**
 * The reception interior, directly behind the entrance doorway. No separate
 * lobby/vestibule: this volume starts right where the entrance wall ends
 * (ENTRANCE_WALL_BACK, imported from exterior.ts so the two modules cannot
 * drift apart) and is what the camera is inside once it crosses the
 * threshold.
 *
 * Built from four reference photos of one continuous space: a wide shot
 * through the open doors (chandelier, dark panelled walls, red runner), a
 * medium shot showing a staircase to one side and the counter ahead, and two
 * closer shots of the counter itself (arched clock/key-cabinet niche, two
 * table lamps, a floral centrepiece, "RECEPTION" and "FORGOTTEN GUEST"
 * plaques, and a bell). Dimensions not visible/measurable in the references
 * are provisional and labelled as such.
 */

/* ---- shared with exterior.ts, imported rather than duplicated ---- */
const FLOOR_Y = ENTRANCE_DOOR_LEVEL; // continuous with the threshold, no step
const FRONT_Z = ENTRANCE_WALL_BACK; // where the entrance wall ends (-0.6)

/* ---- provisional interior shell dimensions, scaled to match the doorway ---- */
const CEILING_Y = 5.8; // clears the fanlight top (5.32) with margin
const SIDE_X = 2.95; // the facade wings are solid masonry whose inner faces sit at x = +-3.0 (exterior.ts), so the lobby is bounded there
const ROOM_LENGTH = 10; // provisional depth, deep enough for an approach + counter + some space behind it
const REAR_Z = FRONT_Z - ROOM_LENGTH;
const COUNTER_Z = REAR_Z + 2.2; // counter stands off the rear wall, with the key-cabinet niche above/behind it

export const RECEPTION_FLOOR_Y = FLOOR_Y;
export const RECEPTION_COUNTER_Z = COUNTER_Z;
export const RECEPTION_COUNTER_FRONT_Z = COUNTER_Z + 0.55; // measured below, front face of the counter body

export interface Reception extends World {
  readonly bell: THREE.Group;
  ringBell(): void;
}

export function createReception(): Reception {
  const root = new THREE.Group();

  /* ---------------------------------------------------------- materials */
  // Walnut and damask, shared with the elevator and corridor (see decor.ts).
  const panelMat = mats.wood(0x7a4c2e);
  const panelDarkMat = mats.wood(0x4a2c1a);
  const wallpaperMat = mats.wallpaper(0x80504e);
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x6a5440, roughness: 0.9 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x14100f, roughness: 0.18, metalness: 0.25 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0x3a2113, roughness: 0.4 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0x1d1109, roughness: 0.25 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9b45e, roughness: 0.3, metalness: 0.8 });
  const goldFrameMat = new THREE.MeshStandardMaterial({ color: 0xcfa24a, roughness: 0.35, metalness: 0.7 });
  const clockFaceMat = new THREE.MeshBasicMaterial({ color: 0xf1e6c4, toneMapped: false });
  const lampshadeMat = new THREE.MeshBasicMaterial({ color: 0xffdca0, toneMapped: false, side: THREE.DoubleSide });
  const plantMat = new THREE.MeshStandardMaterial({ color: 0x1f3a22, roughness: 1, flatShading: true });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.6, metalness: 0.3 });

  /* --------------------------------------------------------------- shell */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(SIDE_X * 2, ROOM_LENGTH), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR_Y, FRONT_Z - ROOM_LENGTH / 2);
  root.add(floor);

  // Red runner rug from the threshold most of the way to the counter.
  const rug = new THREE.Mesh(tiledPlane(2.6, ROOM_LENGTH * 0.72, 2.6), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, FLOOR_Y + 0.01, FRONT_Z - ROOM_LENGTH * 0.4);
  root.add(rug);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(SIDE_X * 2, ROOM_LENGTH), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CEILING_Y, FRONT_Z - ROOM_LENGTH / 2);
  root.add(ceiling);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(tiledPlane(ROOM_LENGTH, CEILING_Y - FLOOR_Y, 1.4), wallpaperMat);
    wall.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    wall.position.set(side * SIDE_X, (FLOOR_Y + CEILING_Y) / 2, FRONT_Z - ROOM_LENGTH / 2);
    root.add(wall);
  }

  /* ----------------------------------------------- rear wall / counter niche */
  const rear = new THREE.Mesh(tiledPlane(SIDE_X * 2, CEILING_Y - FLOOR_Y, 1.4), mats.wallpaper(0x5a3438));
  rear.position.set(0, (FLOOR_Y + CEILING_Y) / 2, REAR_Z);
  root.add(rear);

  // Arched niche behind the counter: a darker recessed panel holding the
  // clock above a grid of small key-cabinet pigeonholes, matching the
  // references. Built as flat dressing on the rear wall rather than a true
  // recess, to keep this stage's draw calls low.
  const niche = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.0), panelMat);
  niche.position.set(0, FLOOR_Y + 2.6, REAR_Z + 0.02);
  root.add(niche);

  // Key cabinet: a small grid of pigeonholes, instanced.
  {
    const cols = 8;
    const rows = 5;
    const cellW = 2.3 / cols;
    const cellH = 1.3 / rows;
    const hole = new THREE.BoxGeometry(cellW * 0.8, cellH * 0.8, 0.08);
    const holes = new THREE.InstancedMesh(hole, panelDarkMat, cols * rows);
    holes.frustumCulled = false;
    const m = new THREE.Matrix4();
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * cellW;
        const y = FLOOR_Y + 1.9 + (r - (rows - 1) / 2) * cellH;
        m.setPosition(x, y, REAR_Z + 0.08);
        holes.setMatrixAt(i++, m);
      }
    }
    root.add(holes);
  }

  // Clock: round face in a brass surround, with hour-tick marks and hands so
  // it reads as a clock rather than a plain lit disc.
  {
    const clock = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 24), goldFrameMat);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), clockFaceMat);
    face.position.z = 0.02;
    clock.add(rim, face);

    const tickMat = new THREE.MeshBasicMaterial({ color: 0x2a1c10, toneMapped: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.02, i % 3 === 0 ? 0.06 : 0.035), tickMat);
      tick.position.set(Math.sin(a) * 0.33, Math.cos(a) * 0.33, 0.025);
      tick.rotation.z = -a;
      clock.add(tick);
    }
    const hourHand = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.18), tickMat);
    hourHand.position.set(0, 0.08, 0.03);
    hourHand.rotation.z = -0.9;
    const minuteHand = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.28), tickMat);
    minuteHand.position.set(0, 0.13, 0.03);
    minuteHand.rotation.z = 1.4;
    clock.add(hourHand, minuteHand);

    clock.position.set(0, FLOOR_Y + 3.55, REAR_Z + 0.06);
    root.add(clock);
  }

  /* --------------------------------------------------------------- counter */
  const counter = new THREE.Group();
  const counterW = 4.6;
  // Recessed plinth so the body doesn't read as one flat-footed box sitting
  // straight on the floor.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(counterW - 0.12, 0.08, 0.78), counterTopMat);
  plinth.position.y = FLOOR_Y + 0.04;
  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(counterW, 1.0, 0.9), counterMat);
  counterBody.position.y = FLOOR_Y + 0.58;
  // Raised front panels (a shallow grid of inset rectangles) so the front
  // face reads as panelled woodwork rather than a flat slab.
  const panelInsetMat = counterTopMat;
  const panelCount = 5;
  const panelW = (counterW - 0.5) / panelCount - 0.08;
  for (let i = 0; i < panelCount; i++) {
    const px = -counterW / 2 + 0.25 + i * ((counterW - 0.5) / panelCount) + panelW / 2;
    const inset = new THREE.Mesh(new THREE.BoxGeometry(panelW, 0.7, 0.02), panelInsetMat);
    inset.position.set(px, FLOOR_Y + 0.58, 0.455);
    counter.add(inset);
  }
  // Moulded top: a slightly overhanging slab plus a thin brass trim line
  // under the lip, instead of one flat board.
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(counterW + 0.14, 0.07, 1.0), counterTopMat);
  counterTop.position.y = FLOOR_Y + 1.09;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(counterW + 0.02, 0.025, 0.92), brassMat);
  trim.position.y = FLOOR_Y + 1.045;
  counter.add(plinth, counterBody, counterTop, trim);
  counter.position.set(0, 0, COUNTER_Z);
  root.add(counter);
  const COUNTER_TOP_Y = FLOOR_Y + 1.125;

  // Floral centrepiece: a proper vase profile (lathed, not a plain cylinder)
  // with a cluster of individual bloom heads + thin stems, instead of one
  // blobby icosahedron standing in for "flowers".
  {
    const vaseProfile = [
      new THREE.Vector2(0.1, 0),
      new THREE.Vector2(0.11, 0.02),
      new THREE.Vector2(0.08, 0.08),
      new THREE.Vector2(0.065, 0.16),
      new THREE.Vector2(0.075, 0.2),
      new THREE.Vector2(0.09, 0.21),
    ];
    const vase = new THREE.Mesh(new THREE.LatheGeometry(vaseProfile, 16), goldFrameMat);
    vase.position.set(0, COUNTER_TOP_Y, COUNTER_Z);
    root.add(vase);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2c4a24, roughness: 0.8 });
    const petalMats = [0xb3344a, 0xd9657a, 0xe8c25a].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }),
    );
    const bloomBase = COUNTER_TOP_Y + 0.21;
    const stemCount = 7;
    for (let i = 0; i < stemCount; i++) {
      const a = (i / stemCount) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.035;
      const sx = Math.cos(a) * r;
      const sz = Math.sin(a) * r;
      const h = 0.1 + (i % 3) * 0.035;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, h, 5), stemMat);
      stem.position.set(sx, bloomBase + h / 2, COUNTER_Z + sz);
      root.add(stem);
      // Each bloom: a small cluster of flattened petal lobes around a centre,
      // not a single primitive — reads as a flower silhouette instead of a ball.
      const bloom = new THREE.Group();
      const petalMat = petalMats[i % petalMats.length];
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), petalMat);
        petal.scale.set(1, 0.55, 1.6);
        petal.position.set(Math.cos(pa) * 0.03, 0, Math.sin(pa) * 0.03);
        petal.rotation.y = pa;
        bloom.add(petal);
      }
      const centre = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), new THREE.MeshStandardMaterial({ color: 0xe8c25a, roughness: 0.6 }));
      bloom.add(centre);
      bloom.position.set(sx, bloomBase + h, COUNTER_Z + sz);
      root.add(bloom);
    }
    // A few trailing leaves low on the vase for a fuller silhouette.
    for (const [lx, lz] of [[-0.09, 0.02], [0.08, -0.03]] as const) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 5), stemMat);
      leaf.rotation.z = lx > 0 ? -1.0 : 1.0;
      leaf.position.set(lx, bloomBase - 0.03, COUNTER_Z + lz);
      root.add(leaf);
    }
  }

  // Two table lamps flanking the centrepiece: a lathed base/stem (not a bare
  // cylinder) under a lathed, slightly tapered shade (not a plain cone).
  const addLamp = (x: number) => {
    const baseProfile = [
      new THREE.Vector2(0.08, 0),
      new THREE.Vector2(0.085, 0.015),
      new THREE.Vector2(0.03, 0.03),
      new THREE.Vector2(0.025, 0.14),
      new THREE.Vector2(0.045, 0.15),
    ];
    const base = new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 14), brassMat);
    base.position.set(x, COUNTER_TOP_Y, COUNTER_Z);
    root.add(base);

    const shadeProfile = [
      new THREE.Vector2(0.1, 0),
      new THREE.Vector2(0.14, 0.03),
      new THREE.Vector2(0.16, 0.2),
      new THREE.Vector2(0.17, 0.22),
    ];
    const shade = new THREE.Mesh(new THREE.LatheGeometry(shadeProfile, 16), lampshadeMat);
    shade.position.set(x, COUNTER_TOP_Y + 0.17, COUNTER_Z);
    root.add(shade);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), brassMat);
    finial.position.set(x, COUNTER_TOP_Y + 0.4, COUNTER_Z);
    root.add(finial);

    const light = new THREE.PointLight(0xffc98a, 10, 6, 2);
    light.position.set(x, COUNTER_TOP_Y + 0.3, COUNTER_Z);
    root.add(light);
  };
  addLamp(-1.3);
  addLamp(1.3);

  // "RECEPTION" and "FORGOTTEN GUEST" plaques on the counter top, reusing
  // the exterior's plaque-texture helper.
  const recSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.22),
    new THREE.MeshBasicMaterial({ map: T.makeForgottenGuestPlaque(), toneMapped: true }),
  );
  recSign.rotation.x = -Math.PI / 2;
  recSign.position.set(0.55, COUNTER_TOP_Y + 0.001, COUNTER_Z + 0.3);
  root.add(recSign);

  // Bell: on the counter top, between the lamps, in front of the centrepiece.
  // Exposed via the returned object so main.ts can wire pointer interaction.
  const bell = new THREE.Group();
  const bellBody = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), brassMat);
  const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 16), brassMat);
  bellBase.position.y = -0.005;
  const bellKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), brassMat);
  bellKnob.position.y = 0.065;
  // A generous invisible target: the bell itself is only a few centimetres across, too small to tap on a phone.
  const bellPick = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  bellPick.position.y = 0.05;
  bell.add(bellBody, bellBase, bellKnob, bellPick);
  bell.position.set(-0.2, COUNTER_TOP_Y, COUNTER_Z + 0.3);
  bell.name = 'bell';
  bell.userData.interactive = true;
  root.add(bell);

  /* --------------------------------------------------------------- plants */
  const addPlant = (x: number, z: number) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 10), potMat);
    pot.position.set(x, FLOOR_Y + 0.2, z);
    root.add(pot);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 6), plantMat);
    leaves.position.set(x, FLOOR_Y + 0.95, z);
    root.add(leaves);
  };
  addPlant(-SIDE_X + 1.0, COUNTER_Z + 0.7);
  addPlant(SIDE_X - 1.0, COUNTER_Z + 0.7);

  // No staircase here: the earlier block of floating steps read as unfinished construction.

  /* ------------------------------------------------------ hotel dressing */
  {
    const H = CEILING_Y - FLOOR_Y;
    const WAIN = 1.25;
    const midZ = FRONT_Z - ROOM_LENGTH / 2;
    const rail = mats.wood(0x6a4630);
    const darkWood = mats.darkWood;
    // Lighter tiles over the dark polished floor, so the floor reads as inlaid marble like the corridor's.
    {
      const tileSize = 0.7;
      const cols = Math.floor((SIDE_X * 2) / tileSize);
      const rows = Math.floor(ROOM_LENGTH / tileSize);
      const tiles = new THREE.InstancedMesh(new THREE.PlaneGeometry(tileSize * 0.98, tileSize * 0.98), new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.2, metalness: 0.2 }), Math.ceil((cols * rows) / 2));
      tiles.frustumCulled = false;
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      let n = 0;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2) continue;
          m.compose(new THREE.Vector3(-(cols * tileSize) / 2 + tileSize / 2 + c * tileSize, FLOOR_Y + 0.003, FRONT_Z - tileSize / 2 - r * tileSize), q, new THREE.Vector3(1, 1, 1));
          tiles.setMatrixAt(n++, m);
        }
      tiles.count = n;
      root.add(tiles);
    }
    // Ceiling: cross beams with brass beads, cornice, and a rose + chain for the chandelier.
    for (let z = FRONT_Z - 1.2; z > REAR_Z; z -= 2.4) {
      root.add(box(SIDE_X * 2, 0.34, 0.34, rail, 0, CEILING_Y - 0.17, z));
      root.add(box(SIDE_X * 2, 0.02, 0.36, mats.brass, 0, CEILING_Y - 0.35, z));
    }
    for (const side of [-1, 1]) {
      root.add(box(0.28, 0.3, ROOM_LENGTH, rail, side * (SIDE_X - 0.14), CEILING_Y - 0.15, midZ));
      root.add(box(0.29, 0.02, ROOM_LENGTH, mats.brass, side * (SIDE_X - 0.145), CEILING_Y - 0.31, midZ));
    }
    root.add(box(SIDE_X * 2, 0.3, 0.28, rail, 0, CEILING_Y - 0.15, REAR_Z + 0.14));
    const chZ = FRONT_Z - ROOM_LENGTH * 0.42;
    const rose = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 10, 28), rail);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(0, CEILING_Y - 0.06, chZ);
    root.add(rose);
    root.add(box(0.1, 0.1, 0.1, mats.brass, 0, CEILING_Y - 0.05, chZ));
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 6), mats.brass);
    chain.position.set(0, CEILING_Y - 0.45, chZ);
    root.add(chain);

    // Walls: wainscot with raised panels, chair rail, skirting; tall portraits above.
    const wainscotMat = mats.wood(0x6a4630);
    for (const side of [-1, 1] as const) {
      const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const inward = -side;
      const wx = side * SIDE_X;
      const wain = new THREE.Mesh(tiledPlane(ROOM_LENGTH, WAIN, 1.05), wainscotMat);
      wain.rotation.y = ry;
      wain.position.set(wx + inward * 0.01, FLOOR_Y + WAIN / 2, midZ);
      root.add(wain);
      root.add(box(0.07, 0.08, ROOM_LENGTH, rail, wx + inward * 0.035, FLOOR_Y + WAIN, midZ));
      root.add(box(0.05, 0.22, ROOM_LENGTH, darkWood, wx + inward * 0.025, FLOOR_Y + 0.11, midZ));
      for (let z = FRONT_Z - 0.9; z > REAR_Z + 0.6; z -= 1.2) root.add(box(0.014, 0.8, 0.9, darkWood, wx + inward * 0.018, FLOOR_Y + 0.7, z));
      // Pilasters between bays.
      for (const z of [FRONT_Z - 3.0, FRONT_Z - 5.0, FRONT_Z - 7.2]) {
        root.add(box(0.1, H - 0.4, 0.22, rail, wx + inward * 0.05, FLOOR_Y + (H - 0.4) / 2, z));
      }
    }
    // Rear wall wainscot.
    {
      const w = new THREE.Mesh(tiledPlane(SIDE_X * 2, WAIN, 1.05), wainscotMat);
      w.position.set(0, FLOOR_Y + WAIN / 2, REAR_Z + 0.01);
      root.add(w);
    }

    // Per side: wall lamps, portraits, a console with lamp and picture, and a chair pair around a table.
    for (const side of [-1, 1] as const) {
      const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const wx = side * SIDE_X;
      const face = (o: THREE.Object3D, x: number, y: number, z: number) => {
        o.rotation.y = ry;
        o.position.set(x, y, z);
        root.add(o);
        return o;
      };
      for (const z of [FRONT_Z - 1.5, FRONT_Z - ROOM_LENGTH * 0.55, REAR_Z + 1.0]) face(createWallLamp(1.6), wx, FLOOR_Y + 2.1, z);
      face(createPainting(1.0, 1.35, side < 0 ? 'man' : 'woman', side < 0 ? 5 : 8), wx, FLOOR_Y + 3.7, FRONT_Z - 1.5);
      face(createPainting(1.6, 1.15, 'landscape', side < 0 ? 4 : 6), wx, FLOOR_Y + 3.7, FRONT_Z - ROOM_LENGTH * 0.55);
      face(createPainting(0.9, 1.2, side < 0 ? 'woman' : 'man', side < 0 ? 9 : 12), wx, FLOOR_Y + 3.0, REAR_Z + 1.0);
      // Console cabinet at z = -3.9, back to the wall.
      const cab = createCabinet(1.5, 0.95, 0.46);
      face(cab, wx + -side * 0.23, FLOOR_Y, FRONT_Z - 3.3);
      const lamp = createTableLamp();
      lamp.position.set(wx + -side * 0.23, FLOOR_Y + 1.11, FRONT_Z - 3.3);
      root.add(lamp);
      face(createPainting(1.0, 0.75, 'landscape', side < 0 ? 14 : 15), wx, FLOOR_Y + 2.45, FRONT_Z - 3.3);
      // Seating group.
      const tz = FRONT_Z - ROOM_LENGTH * 0.55;
      const tbl = createRoundTable();
      tbl.position.set(wx + -side * 0.55, FLOOR_Y, tz);
      root.add(tbl);
      for (const dz of [-0.85, 0.85]) {
        const ch = createArmchair();
        ch.rotation.y = ry + (dz < 0 ? -0.25 : 0.25) * -side;
        ch.position.set(wx + -side * 0.6, FLOOR_Y, tz + dz);
        root.add(ch);
      }
    }
  }

  /* --------------------------------------------------------------- lighting */
  root.add(new THREE.HemisphereLight(0x8a6a4a, 0x1a120a, 0.6));

  // Chandelier: a ring of small warm point-light bulbs plus one central
  // light carrying most of the room's illumination, matching the references'
  // single dominant ceiling fixture over the rug.
  const chandelier = new THREE.Group();
  const chandelierArmMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.5, metalness: 0.6 });
  // Central stem + canopy the arms hang from, instead of a bare ring floating
  // with no visible support.
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.1, 10), chandelierArmMat);
  canopy.position.y = 0.08;
  chandelier.add(canopy);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.22, 8), chandelierArmMat);
  chandelier.add(stem);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 16), chandelierArmMat);
  ring.position.y = -0.12;
  chandelier.add(ring);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  const candleCupMat = chandelierArmMat;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ax = Math.cos(a) * 0.5;
    const az = Math.sin(a) * 0.5;
    // Angled arm from the ring up to each candle, rather than bulbs with no
    // visible connection to the fixture.
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), chandelierArmMat);
    arm.position.set(ax * 0.55, -0.02, az * 0.55);
    arm.lookAt(0, 0.08, 0);
    arm.rotateX(Math.PI / 2);
    chandelier.add(arm);
    const cup = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.04, 8), candleCupMat);
    cup.position.set(ax * 0.52, -0.1, az * 0.52);
    chandelier.add(cup);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), bulbMat);
    bulb.position.set(ax * 0.52, -0.06, az * 0.52);
    chandelier.add(bulb);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 6), bulbMat);
    flame.position.set(ax * 0.52, -0.02, az * 0.52);
    chandelier.add(flame);
  }
  chandelier.position.set(0, CEILING_Y - 0.9, FRONT_Z - ROOM_LENGTH * 0.42);
  root.add(chandelier);
  const chandelierLight = new THREE.PointLight(0xffb36b, 34, 13, 2);
  chandelierLight.position.copy(chandelier.position);
  root.add(chandelierLight);

  // Sconces along the side walls, matching the references' wall lamps.
  const addSconce = (x: number, z: number) => {
    const light = new THREE.PointLight(0xffb36b, 14, 8, 2);
    light.position.set(x, FLOOR_Y + 2.1, z);
    root.add(light);
  };
  for (const z of [FRONT_Z - 1.5, FRONT_Z - ROOM_LENGTH * 0.55, REAR_Z + 1.0]) {
    addSconce(-SIDE_X + 0.1, z);
    addSconce(SIDE_X - 0.1, z);
  }
  // Fill light behind the counter (rear-wall side, lights the niche/clock).
  const counterFill = new THREE.PointLight(0xffc98a, 16, 8, 2);
  counterFill.position.set(0, FLOOR_Y + 2.0, COUNTER_Z - 1.2);
  root.add(counterFill);
  // Fill light in FRONT of the counter, on the approach side: without this
  // the counter's front face (the side facing the camera on the final
  // approach) has no light hitting its normal and renders near-black, even
  // though the room behind it is well lit.
  const counterApproachFill = new THREE.PointLight(0xffc98a, 14, 7, 2);
  counterApproachFill.position.set(0, FLOOR_Y + 1.6, COUNTER_Z + 1.6);
  root.add(counterApproachFill);

  // Bell-ring feedback: a brief downward bob + rotation wobble, started by
  // calling the returned `ringBell()` and advanced each frame in
  // `update(dt)`. Self-contained damped oscillation, no tween library needed.
  let ringT = -1; // seconds since last ring; < 0 means "not ringing"
  const RING_DURATION = 0.5;

  return {
    group: root,
    bell,
    ringBell() {
      ringT = 0;
    },
    update(dt: number) {
      if (ringT >= 0) {
        ringT += dt;
        if (ringT > RING_DURATION) {
          ringT = -1;
          bell.rotation.z = 0;
          bell.position.y = COUNTER_TOP_Y;
        } else {
          const t = ringT / RING_DURATION;
          const wobble = Math.sin(t * Math.PI * 5) * (1 - t) * 0.22;
          bell.rotation.z = wobble;
          bell.position.y = COUNTER_TOP_Y - Math.sin(t * Math.PI) * 0.012;
        }
      }
    },
  };
}
