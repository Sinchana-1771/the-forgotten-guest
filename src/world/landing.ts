import * as THREE from 'three';
import type { World } from './exterior';
import { FLOORS, type FloorNo, type RoomSlot } from '../data/floors';
import { createFloorDressing } from './floorDressing';
import { createApparition, type ApparitionMode, type ApparitionState } from './apparition';
import {
  box,
  carpetTexture,
  createArmchair,
  createCabinet,
  createPainting,
  createRoomDoor,
  createTableLamp,
  createWallLamp,
  DOOR_H,
  DOOR_W,
  mats,
  sharedShadeMaterial,
  tiledPlane,
  type RoomDoor,
} from './decor';

/**
 * The hotel-floor corridor outside the elevator. ONE shared geometry for all
 * three floors; only the room numbers change (see setRoomNumber).
 *
 * Spatial structure (local frame, +z toward the elevator, -z far end; main.ts
 * turns the whole group 180 degrees so the elevator is behind the guest):
 *   - elevator wall at +z with the door opening cut out of it,
 *   - a short lobby (luggage cart, portraits, chandelier),
 *   - a long central passage with a burgundy runner and checker floor,
 *   - four recessed room doors on each side (architrave, reveals, brass
 *     furniture, number plates), one side ending in a dark arch to a
 *     cross-corridor, and the far end closed by a console, portrait and lamp,
 *   - the selected room is the second door on the right, with a lit plate
 *     and an "ENTER ROOM" plaque above it. Its number is always N02 for
 *     floor N (102 / 202 / 302); the others are N01, N03..N08.
 *
 * Haunting: `setHaunt(0..1)` drives a single "wrongness" value (warm light to
 * cold dim red, plus a door standing ajar). `flicker(strength)` is a short
 * one-shot pulse layered on top.
 */

const FLOOR_Y = 0;
const WIDTH = 4.4;
export const LANDING_DEPTH = 16;
const DEPTH = LANDING_DEPTH;
const CEILING_Y = 3.3;
const WAINSCOT = 1.05;
// Three guest rooms per floor (slot 1..3) are real destinations; the other doors are staff and
// linen cupboards with no number, knob or plate, so they do not read as destinations.
const SLOTS: Array<{ side: -1 | 1; z: number; slot: RoomSlot }> = [
  { side: -1, z: 3.0, slot: 1 },
  { side: 1, z: -0.2, slot: 2 },
  { side: -1, z: -3.4, slot: 3 },
];
const DECOR_DOORS: Array<{ side: -1 | 1; z: number; ajar?: boolean }> = [
  { side: 1, z: 3.0 },
  { side: -1, z: -0.2 },
  { side: 1, z: -3.4 },
  { side: -1, z: -6.6, ajar: true },
];
const ARCH_Z = -6.9;
const ARCH_W = 1.4;
const ARCH_H = 2.6;

export interface Landing extends World {
  /** Dress the corridor for a floor: palette, props, door numbers and names, directory board. */
  configureFloor(floor: FloorNo): void;
  /** Clickable room doors (userData.slot = 1..3). */
  readonly doors: THREE.Object3D[];
  /** World-space point in the corridor opposite a room door, and the door's centre. */
  doorStand(slot: RoomSlot): THREE.Vector3;
  doorCentre(slot: RoomSlot): THREE.Vector3;
  /** World-space point at the far end of the corridor, for looking down it. */
  farEnd(): THREE.Vector3;
  setHaunt(amount: number): void;
  /** Staged reveal from presentable hotel to its floor-specific haunted state. */
  setTransform(amount: number): void;
  playApparition(mode: ApparitionMode): void;
  cancelApparition(): void;
  readonly apparitionState: ApparitionState;
  debug(): { floor: FloorNo; transform: number; wall: number; runner: number; dressingMeshes: number; apparitionX: number; apparitionZ: number; apparition: ApparitionState };
  /** One-shot flicker pulse (0..1 strength), decays on its own over ~0.3s. */
  flicker(strength: number): void;
}

interface Opening {
  z: number;
  w: number;
  h: number;
}

/**
 * `doorW`/`doorH` are the elevator's door opening; the front (+z) wall is cut
 * to match, so the car sits in a closed wall instead of opening onto the void.
 */
export function createLanding(doorW = 1.92, doorH = 2.3): Landing {
  const root = new THREE.Group();
  const dressing = createFloorDressing();
  root.add(dressing.group);
  const apparition = createApparition();
  root.add(apparition.group);

  const wallpaper = mats.wallpaper(0x7a4a4e); // faded oxblood damask
  const wainscotMat = mats.wood(0x6a4630);
  const floorLightMat = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.3, metalness: 0.1 });
  const floorDarkMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.3, metalness: 0.1 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.9 });
  const beamMat = mats.wood(0x6a4630);
  const woodMat = mats.darkWood;
  const brassMat = mats.brass;
  const plantMat = new THREE.MeshStandardMaterial({ color: 0x1f3a22, roughness: 1, flatShading: true });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x4a4236, roughness: 0.6, metalness: 0.2 });

  /* ---------------------------------------------------------------- floor */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH), floorLightMat);
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);
  {
    const tileSize = 0.55;
    const cols = Math.floor(WIDTH / tileSize);
    const rows = Math.floor(DEPTH / tileSize);
    const tiles = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(tileSize * 0.98, tileSize * 0.98),
      floorDarkMat,
      Math.ceil((cols * rows) / 2),
    );
    tiles.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const x0 = -(cols * tileSize) / 2 + tileSize / 2;
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2 !== 0) continue;
        m.compose(new THREE.Vector3(x0 + c * tileSize, FLOOR_Y + 0.002, -DEPTH / 2 + tileSize / 2 + r * tileSize), q, new THREE.Vector3(1, 1, 1));
        tiles.setMatrixAt(i++, m);
      }
    }
    tiles.count = i;
    root.add(tiles);
  }
  // Patterned runner the full length of the passage.
  const runnerW = 1.5;
  const runnerMat = new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.95 });
  const runner = new THREE.Mesh(tiledPlane(runnerW, DEPTH - 0.6, runnerW), runnerMat);
  runner.rotation.x = -Math.PI / 2;
  runner.rotation.z = 0;
  runner.position.set(0, FLOOR_Y + 0.01, -0.1);
  root.add(runner);

  /* -------------------------------------------------------------- ceiling */
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CEILING_Y, 0);
  root.add(ceiling);
  // Cross beams every 2 m with a brass bead, giving the ceiling a coffered rhythm.
  for (let z = -7; z <= 7; z += 2) {
    root.add(box(WIDTH, 0.14, 0.22, beamMat, 0, CEILING_Y - 0.07, z));
    root.add(box(WIDTH, 0.014, 0.24, brassMat, 0, CEILING_Y - 0.15, z));
  }

  /* ---------------------------------------------------------------- walls */
  const openingsFor = (side: -1 | 1): Opening[] => {
    const o: Opening[] = [...SLOTS, ...DECOR_DOORS].filter((d) => d.side === side).map((d) => ({ z: d.z, w: DOOR_W + 0.1, h: DOOR_H + 0.05 }));
    if (side === 1) o.push({ z: ARCH_Z, w: ARCH_W, h: ARCH_H });
    return o.sort((a, b) => a.z - b.z);
  };

  const addSegment = (side: -1 | 1, a: number, b: number, y0: number, y1: number, mat: THREE.Material, tileM: number) => {
    const len = b - a;
    if (len < 0.001 || y1 - y0 < 0.001) return;
    const m = new THREE.Mesh(tiledPlane(len, y1 - y0, tileM), mat);
    m.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    m.position.set(side * (WIDTH / 2), (y0 + y1) / 2, (a + b) / 2);
    root.add(m);
  };

  const buildWall = (side: -1 | 1) => {
    const ops = openingsFor(side);
    let cursor = -DEPTH / 2;
    const inward = -side; // direction toward the corridor centre
    const trims: Array<[number, number]> = [];
    for (const o of ops) {
      trims.push([cursor, o.z - o.w / 2]);
      // Above the opening: wallpaper lintel.
      addSegment(side, o.z - o.w / 2, o.z + o.w / 2, o.h, CEILING_Y, wallpaper, 1.4);
      cursor = o.z + o.w / 2;
    }
    trims.push([cursor, DEPTH / 2]);
    for (const [a, b] of trims) {
      const len = b - a;
      if (len < 0.001) continue;
      addSegment(side, a, b, WAINSCOT, CEILING_Y, wallpaper, 1.4);
      addSegment(side, a, b, 0, WAINSCOT, wainscotMat, 1.05);
      // Chair rail and skirting.
      root.add(box(0.05, 0.06, len, beamMat, side * (WIDTH / 2) + inward * 0.025, WAINSCOT, (a + b) / 2));
      root.add(box(0.04, 0.16, len, woodMat, side * (WIDTH / 2) + inward * 0.02, 0.08, (a + b) / 2));
      // Raised panels in the wainscot.
      const n = Math.floor(len / 0.9);
      for (let k = 0; k < n; k++) {
        const pz = a + (len / n) * (k + 0.5);
        root.add(box(0.012, 0.62, Math.min(0.7, len / n - 0.2), woodMat, side * (WIDTH / 2) + inward * 0.008, 0.62, pz));
      }
    }
    // Cornice the whole length.
    root.add(box(0.12, 0.14, DEPTH, beamMat, side * (WIDTH / 2) + inward * 0.06, CEILING_Y - 0.07, 0));
    root.add(box(0.125, 0.014, DEPTH, brassMat, side * (WIDTH / 2) + inward * 0.062, CEILING_Y - 0.16, 0));
  };
  buildWall(-1);
  buildWall(1);

  // Arch to a cross-corridor on the right: moulded brass-edged opening into darkness.
  {
    const x = WIDTH / 2;
    for (const s of [-1, 1]) root.add(box(0.08, ARCH_H, 0.06, brassMat, x - 0.04, ARCH_H / 2, ARCH_Z + s * (ARCH_W / 2 + 0.03)));
    root.add(box(0.08, 0.08, ARCH_W + 0.12, brassMat, x - 0.04, ARCH_H + 0.04, ARCH_Z));
  }

  // Elevator-side wall (+z, facing into the corridor) with the door opening cut out.
  {
    const sideW = (WIDTH - doorW) / 2;
    for (const s of [-1, 1]) {
      const piece = new THREE.Mesh(tiledPlane(sideW, CEILING_Y, 1.4), wallpaper);
      piece.rotation.y = Math.PI;
      piece.position.set(s * (doorW / 2 + sideW / 2), CEILING_Y / 2, DEPTH / 2);
      root.add(piece);
    }
    const lintel = new THREE.Mesh(tiledPlane(doorW, CEILING_Y - doorH, 1.4), wallpaper);
    lintel.rotation.y = Math.PI;
    lintel.position.set(0, doorH + (CEILING_Y - doorH) / 2, DEPTH / 2);
    root.add(lintel);
  }

  // Far end wall (-z).
  {
    const w1 = new THREE.Mesh(tiledPlane(WIDTH, CEILING_Y - WAINSCOT, 1.4), wallpaper);
    w1.position.set(0, WAINSCOT + (CEILING_Y - WAINSCOT) / 2, -DEPTH / 2);
    root.add(w1);
    const w2 = new THREE.Mesh(tiledPlane(WIDTH, WAINSCOT, 1.05), wainscotMat);
    w2.position.set(0, WAINSCOT / 2, -DEPTH / 2);
    root.add(w2);
    root.add(box(WIDTH, 0.06, 0.05, beamMat, 0, WAINSCOT, -DEPTH / 2 + 0.025));
    root.add(box(WIDTH, 0.16, 0.04, woodMat, 0, 0.08, -DEPTH / 2 + 0.02));
  }

  /* ----------------------------------------------------------- room doors */
  const doorObjs: THREE.Object3D[] = [];
  const slotDoors = new Map<RoomSlot, RoomDoor>();
  const placeDoor = (side: -1 | 1, z: number, door: RoomDoor) => {
    door.group.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    door.group.position.set(side * (WIDTH / 2), FLOOR_Y, z);
    root.add(door.group);
  };
  for (const s of SLOTS) {
    const d = createRoomDoor(100 + s.slot);
    d.group.userData.slot = s.slot;
    placeDoor(s.side, s.z, d);
    slotDoors.set(s.slot, d);
    doorObjs.push(d.group);
  }
  for (const s of DECOR_DOORS) placeDoor(s.side, s.z, createRoomDoor(0, { ajar: s.ajar, decorative: true }));
  /* ---------------------------------------------------------- wall lamps */
  const lampZs = [5.6, 1.4, -1.8, -5.0];
  for (const side of [-1, 1] as const) {
    for (const z of lampZs) {
      if (side === 1 && z === 1.4) continue; // the floor directory hangs here
      const lamp = createWallLamp(1.25);
      lamp.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      lamp.position.set(side * (WIDTH / 2), 1.8, z);
      root.add(lamp);
    }
  }

  /* ------------------------------------------------------------ dressing */
  // Lobby: a portrait on the left, and on the right the floor directory (drawn per floor, below).
  {
    const p = createPainting(0.7, 0.95, 'man', 5);
    p.rotation.y = Math.PI / 2;
    p.position.set(-WIDTH / 2, 1.75, 6.9);
    root.add(p);
  }
  // Armchair pair and small table in the lobby, against the left wall.
  {
    const chair = createArmchair();
    chair.rotation.y = Math.PI / 2;
    chair.position.set(-WIDTH / 2 + 0.45, 0, 6.5);
    root.add(chair);
    const chair2 = createArmchair();
    chair2.rotation.y = Math.PI / 2 + 0.18;
    chair2.position.set(-WIDTH / 2 + 0.45, 0, 5.3);
    root.add(chair2);
  }
  // Luggage cart against the right wall, in the lobby.
  {
    const cart = new THREE.Group();
    const cageMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.5, metalness: 0.5 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.9), woodMat);
    base.position.y = 0.22;
    cart.add(base);
    for (const [cx, cz] of [[-0.22, -0.4], [0.22, -0.4], [-0.22, 0.4], [0.22, 0.4]] as const) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 6), brassMat);
      post.position.set(cx, 0.77, cz);
      cart.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.02, 0.88), brassMat);
    rail.position.y = 1.31;
    cart.add(rail);
    for (const [wx, wz] of [[-0.22, -0.38], [0.22, -0.38], [-0.22, 0.38], [0.22, 0.38]] as const) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 10), cageMat);
      wheel.rotation.y = Math.PI / 2;
      wheel.position.set(wx, 0.07, wz);
      cart.add(wheel);
    }
    // A single case on the cart.
    const bag = box(0.4, 0.28, 0.6, new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.7 }), 0, 0.4, 0);
    cart.add(bag);
    cart.position.set(WIDTH / 2 - 0.5, 0, 6.2);
    root.add(cart);
  }

  // Far end: console with lamp and flowers, a large portrait above, and a plant.
  {
    const cab = createCabinet(1.5, 0.9, 0.42);
    cab.position.set(0, 0, -DEPTH / 2 + 0.21);
    root.add(cab);
    const lamp = createTableLamp();
    lamp.position.set(-0.45, 1.01, -DEPTH / 2 + 0.22);
    root.add(lamp);
    const lamp2 = createTableLamp();
    lamp2.position.set(0.45, 1.01, -DEPTH / 2 + 0.22);
    root.add(lamp2);
    const painting = createPainting(1.1, 0.8, 'landscape', 4);
    painting.position.set(0, 2.15, -DEPTH / 2 + 0.01);
    root.add(painting);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.4, 10), potMat);
    pot.position.set(1.4, 0.2, -DEPTH / 2 + 0.35);
    root.add(pot);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 6), plantMat);
    leaves.position.set(1.4, 0.95, -DEPTH / 2 + 0.35);
    root.add(leaves);
  }

  /* ---------------------------------------------------------- chandelier */
  const chandelier = new THREE.Group();
  const armMat = new THREE.MeshStandardMaterial({ color: 0x3a2e18, roughness: 0.4, metalness: 0.5 });
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 6), armMat);
  chain.position.y = 0.2;
  chandelier.add(chain);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), armMat);
  body.position.y = -0.1;
  body.scale.y = 0.6;
  chandelier.add(body);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 5), armMat);
    arm.position.set(Math.cos(a) * 0.16, -0.14, Math.sin(a) * 0.16);
    arm.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    chandelier.add(arm);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), bulbMat);
    bulb.position.set(Math.cos(a) * 0.3, -0.04, Math.sin(a) * 0.3);
    chandelier.add(bulb);
  }
  chandelier.position.set(0, CEILING_Y - 0.5, 5.4);
  root.add(chandelier);
  const rose = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 8, 24), beamMat);
  rose.rotation.x = Math.PI / 2;
  rose.position.set(0, CEILING_Y - 0.03, 5.4);
  root.add(rose);
  const chandelierLight = new THREE.PointLight(0xffb36b, 22, 10, 2);
  chandelierLight.position.set(0, CEILING_Y - 0.9, 5.4);
  root.add(chandelierLight);

  // Flush ceiling lamps down the passage (glass bowls in brass rings).
  const bowlGeo = new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const ceilingLights: THREE.PointLight[] = [];
  for (const z of [1.4, -3.0, -7.0]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 20), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, CEILING_Y - 0.16, z);
    root.add(ring);
    const bowl = new THREE.Mesh(bowlGeo, sharedShadeMaterial());
    bowl.position.set(0, CEILING_Y - 0.16, z);
    root.add(bowl);
    const l = new THREE.PointLight(0xffb36b, 9, 8, 2);
    l.position.set(0, CEILING_Y - 0.5, z);
    root.add(l);
    ceilingLights.push(l);
  }

  // Enclosure: black behind everything, so arch openings and door reveals lead
  // into darkness instead of the world beyond the hotel.
  {
    const encl = new THREE.Mesh(
      new THREE.BoxGeometry(WIDTH + 2.8, CEILING_Y + 0.3, DEPTH + 0.3),
      new THREE.MeshBasicMaterial({ color: 0x0b0708, side: THREE.BackSide }),
    );
    encl.position.set(0.8, (CEILING_Y + 0.3) / 2 - 0.05, 0);
    root.add(encl);
  }

  /* ------------------------------------------------- floor identity */
  // Per-floor sign above the far-end console, and the directory by the elevator.
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 768;
  signCanvas.height = 120;
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.28), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  sign.position.set(0, 2.95, -DEPTH / 2 + 0.02);
  root.add(sign);

  const dirCanvas = document.createElement('canvas');
  dirCanvas.width = 320;
  dirCanvas.height = 440;
  const dirTex = new THREE.CanvasTexture(dirCanvas);
  dirTex.colorSpace = THREE.SRGBColorSpace;
  const dirBoard = new THREE.Group();
  dirBoard.add(new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.99), new THREE.MeshBasicMaterial({ map: dirTex, toneMapped: false })));
  for (const [w, h, x, y] of [[0.8, 0.045, 0, 0.51], [0.8, 0.045, 0, -0.51], [0.045, 1.0, -0.38, 0], [0.045, 1.0, 0.38, 0]] as const) dirBoard.add(box(w, h, 0.04, mats.gilt, x, y, 0.02));
  dirBoard.rotation.y = -Math.PI / 2;
  dirBoard.position.set(WIDTH / 2 - 0.01, 1.7, 1.4);
  root.add(dirBoard);

  const wrap = (g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) => {
    let line = '';
    for (const word of text.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > maxW && line) {
        g.fillText(line, x, y);
        line = word;
        y += lh;
      } else line = test;
    }
    g.fillText(line, x, y);
    return y + lh;
  };

  const drawSigns = (floor: FloorNo) => {
    const f = FLOORS[floor];
    const sg = signCanvas.getContext('2d')!;
    sg.fillStyle = '#140c08';
    sg.fillRect(0, 0, 768, 120);
    sg.strokeStyle = '#c89a4e';
    sg.lineWidth = 5;
    sg.strokeRect(6, 6, 756, 108);
    sg.fillStyle = '#e0bd70';
    sg.textAlign = 'center';
    sg.textBaseline = 'middle';
    sg.font = '600 24px Georgia, serif';
    sg.fillText(`FLOOR ${f.no}`, 384, 36);
    sg.font = '700 44px Georgia, serif';
    sg.fillText(f.name.toUpperCase(), 384, 80);
    signTex.needsUpdate = true;

    const dg = dirCanvas.getContext('2d')!;
    dg.fillStyle = '#140c08';
    dg.fillRect(0, 0, 320, 440);
    dg.strokeStyle = '#c89a4e';
    dg.lineWidth = 4;
    dg.strokeRect(8, 8, 304, 424);
    dg.textAlign = 'center';
    dg.fillStyle = '#e0bd70';
    dg.font = '700 22px Georgia, serif';
    dg.fillText(`FLOOR ${f.no}`, 160, 44);
    dg.font = '700 28px Georgia, serif';
    dg.fillText(f.name.toUpperCase(), 160, 82);
    dg.fillRect(40, 98, 240, 2);
    dg.textAlign = 'left';
    let y = 146;
    for (const r of f.rooms) {
      dg.fillStyle = '#ffd88a';
      dg.font = '700 40px Georgia, serif';
      dg.fillText(String(r.number), 28, y);
      dg.fillStyle = '#d8c8a0';
      dg.font = '600 20px Georgia, serif';
      wrap(dg, r.name, 112, y - 14, 190, 24);
      y += 86;
    }
    dg.fillStyle = '#8a7a5a';
    dg.font = 'italic 15px Georgia, serif';
    dg.textAlign = 'center';
    dg.fillText('The elevator is behind you.', 160, 418);
    dirTex.needsUpdate = true;
  };

  /* Floor-specific dressing at the far end (and a few pieces along the walls). */
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, toneMapped: false });
  const paper = new THREE.MeshStandardMaterial({ color: 0xd8cdb0, roughness: 0.9 });
  const FAR = -DEPTH / 2;
  const propGroups: Record<FloorNo, THREE.Group> = { 1: new THREE.Group(), 2: new THREE.Group(), 3: new THREE.Group(), 4: new THREE.Group() };
  {
    // Archive: filing cabinets either side of the console, a ledger on it.
    const g = propGroups[1];
    for (const x of [-1.5, 1.5]) {
      g.add(box(0.7, 1.5, 0.5, mats.darkWood, x, 0.75, FAR + 0.3));
      for (let i = 0; i < 4; i++) {
        g.add(box(0.6, 0.3, 0.02, mats.wood(0x6a4630), x, 0.2 + i * 0.35, FAR + 0.56));
        g.add(box(0.14, 0.03, 0.03, mats.brass, x, 0.27 + i * 0.35, FAR + 0.585));
      }
    }
    g.add(box(0.5, 0.05, 0.36, new THREE.MeshStandardMaterial({ color: 0x3a1a1a, roughness: 0.8 }), 0, 1.04, FAR + 0.24));
    g.add(box(0.46, 0.012, 0.32, paper, 0, 1.07, FAR + 0.24));
    // A registry desk in the lobby.
    g.add(box(1.0, 0.06, 0.5, mats.darkWood, -1.6, 0.8, 6.0));
    g.add(box(0.08, 0.8, 0.45, mats.darkWood, -2.0, 0.4, 6.0));
    g.add(box(0.08, 0.8, 0.45, mats.darkWood, -1.2, 0.4, 6.0));
    g.position.y = 0;
  }
  {
    // Forgotten: a stopped grandfather clock, a hat stand, letters on the console.
    const g = propGroups[2];
    g.add(box(0.5, 2.2, 0.38, mats.darkWood, -1.5, 1.1, FAR + 0.28));
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.17, 24), new THREE.MeshBasicMaterial({ color: 0xe8dcc0, toneMapped: false }));
    face.position.set(-1.5, 1.8, FAR + 0.48);
    g.add(face);
    g.add(box(0.015, 0.12, 0.01, mats.darkWood, -1.5, 1.84, FAR + 0.49));
    g.add(box(0.1, 0.012, 0.01, mats.darkWood, -1.46, 1.8, FAR + 0.49));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.7, 8), mats.darkWood);
    pole.position.set(1.6, 0.85, FAR + 0.4);
    g.add(pole);
    g.add(box(0.3, 0.02, 0.02, mats.brass, 1.6, 1.62, FAR + 0.4));
    for (let i = 0; i < 5; i++) g.add(box(0.2, 0.012, 0.14, paper, -0.25 + i * 0.12, 1.02 + i * 0.012, FAR + 0.24 + (i % 2) * 0.03));
  }
  {
    // Unfinished: drafting table with a blueprint, rolled plans, a half-built frame.
    const g = propGroups[3];
    const bp = new THREE.MeshStandardMaterial({ color: 0x2c4a74, roughness: 0.9 });
    const top = box(1.1, 0.04, 0.7, mats.darkWood, -1.3, 0.95, FAR + 0.6);
    top.rotation.x = -0.35;
    g.add(top);
    const sheet = box(0.95, 0.01, 0.58, bp, -1.3, 0.975, FAR + 0.6);
    sheet.rotation.x = -0.35;
    g.add(sheet);
    for (const lx of [-1.75, -0.85]) g.add(box(0.05, 0.95, 0.05, mats.darkWood, lx, 0.47, FAR + 0.6));
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.7, 12), mats.darkWood);
    barrel.position.set(1.5, 0.35, FAR + 0.4);
    g.add(barrel);
    for (let i = 0; i < 4; i++) {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), paper);
      roll.position.set(1.42 + i * 0.05, 0.9, FAR + 0.4 + (i % 2) * 0.05);
      roll.rotation.z = 0.08 * (i - 1.5);
      g.add(roll);
    }
    for (const [fx, fy, fw, fh] of [[0, 0.1, 0.6, 0.03], [-0.3, 0.45, 0.03, 0.7], [0.3, 0.45, 0.03, 0.7]] as const) g.add(box(fw, fh, 0.03, mats.wood(0x9a7a50), 0.5 + fx, fy + 1.1, FAR + 0.28));
  }
  {
    // Departed: a sealed cabinet with a chain, candles either side of the console, keys on a board.
    const g = propGroups[4];
    g.add(box(0.9, 1.9, 0.5, new THREE.MeshStandardMaterial({ color: 0x2a2530, roughness: 0.6, metalness: 0.2 }), 1.4, 0.95, FAR + 0.3));
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.014, 6, 24), mats.brass);
    chain.position.set(1.4, 1.0, FAR + 0.57);
    g.add(chain);
    g.add(box(0.1, 0.12, 0.04, mats.brass, 1.4, 0.82, FAR + 0.58));
    for (const x of [-0.7, 0.7]) {
      g.add(box(0.12, 0.012, 0.12, mats.brass, x, 1.02, FAR + 0.24));
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 10), paper);
      c.position.set(x, 1.12, FAR + 0.24);
      g.add(c);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), flameMat);
      fl.position.set(x, 1.25, FAR + 0.24);
      g.add(fl);
    }
    g.add(box(0.7, 0.5, 0.03, mats.darkWood, -1.5, 1.4, FAR + 0.04));
    for (let i = 0; i < 6; i++) {
      const key = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), mats.brass);
      key.position.set(-1.75 + i * 0.1, 1.28, FAR + 0.07);
      g.add(key);
    }
  }
  for (const f of [1, 2, 3, 4] as FloorNo[]) {
    propGroups[f].visible = false;
    root.add(propGroups[f]);
  }

  // Slow dust in the air, denser on the quieter floors.
  const DUST = 140;
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * (WIDTH - 0.4);
    dustPos[i * 3 + 1] = 0.3 + Math.random() * (CEILING_Y - 0.6);
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * (DEPTH - 1);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0xffd8a0, size: 0.025, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  root.add(dust);
  let dustTarget = 0;

  // The shared bones remain recognisably one hotel; each floor has its own finish and age.
  const THEMES: Record<FloorNo, { wall: number; runner: number; wain: number; light: number; dark: number; ceiling: number; beam: number }> = {
    1: { wall: 0x66573d, runner: 0x711b22, wain: 0x4b2d1d, light: 0x6a4a2f, dark: 0x2b1911, ceiling: 0x493424, beam: 0x321e14 },
    2: { wall: 0x69535e, runner: 0x69434e, wain: 0x3d2c2d, light: 0x58504a, dark: 0x222124, ceiling: 0x3b3034, beam: 0x291b1e },
    3: { wall: 0x745c38, runner: 0x826438, wain: 0x55391f, light: 0x6b4f2f, dark: 0x3a2819, ceiling: 0x46382a, beam: 0x271a12 },
    4: { wall: 0x34364b, runner: 0x3e2c39, wain: 0x251f27, light: 0x363944, dark: 0x15171d, ceiling: 0x20212b, beam: 0x15141a },
  };

  /* ------------------------------------------------------------- haunting */
  const LOOKS: Record<FloorNo, { warm: number; haunted: number; sky: number; hauntedSky: number; ground: number }> = {
    1: { warm: 0xffb66f, haunted: 0xa88758, sky: 0x65563b, hauntedSky: 0x4c4b3c, ground: 0x130c07 },
    2: { warm: 0xe8a66f, haunted: 0x8098a3, sky: 0x65505b, hauntedSky: 0x465866, ground: 0x120b0e },
    3: { warm: 0xffb05e, haunted: 0xc26d38, sky: 0x6b5735, hauntedSky: 0x634431, ground: 0x170d08 },
    4: { warm: 0xc6b18f, haunted: 0x657c9b, sky: 0x49485b, hauntedSky: 0x28384d, ground: 0x090a10 },
  };
  let currentFloor: FloorNo = 1;
  const hemi = new THREE.HemisphereLight(LOOKS[1].sky, LOOKS[1].ground, 0.55);
  root.add(hemi);

  const shadeMat = sharedShadeMaterial();

  const allLights = [chandelierLight, ...ceilingLights];
  const baseIntensities = allLights.map((l) => l.intensity);

  let haunt = 0;
  let flickerT = -1;
  let flickerStrength = 0;
  const FLICKER_DURATION = 0.3;
  let t = 0;

  const applyIntensities = (pulse: number) => {
    const strength = FLOORS[currentFloor].haunt;
    allLights.forEach((l, i) => {
      const farFailure = i === allLights.length - 1 ? 1 - THREE.MathUtils.smoothstep(haunt, 0.28, 0.86) * 0.94 : 1;
      l.intensity = Math.max(0, baseIntensities[i] * (1 - haunt * strength * 0.22) * farFailure * (1 + pulse));
    });
    shadeMat.emissiveIntensity = Math.max(0.08, 1.3 * (1 - haunt * strength * 0.5) * (1 + pulse));
  };

  const applyTransform = (amount: number) => {
    haunt = THREE.MathUtils.clamp(amount, 0, 1);
    const look = LOOKS[currentFloor];
    const strength = FLOORS[currentFloor].haunt;
    const reveal = haunt * strength;
    const lightColor = new THREE.Color(look.warm).lerp(new THREE.Color(look.haunted), reveal);
    allLights.forEach((light) => light.color.copy(lightColor));
    shadeMat.emissive.copy(new THREE.Color(look.warm)).lerp(new THREE.Color(look.haunted), reveal);
    hemi.color.set(look.sky).lerp(new THREE.Color(look.hauntedSky), reveal);
    hemi.groundColor.set(look.ground).lerp(new THREE.Color(0x05060a), reveal * 0.7);
    hemi.intensity = THREE.MathUtils.lerp(0.55, currentFloor === 4 ? 0.42 : 0.48, haunt);
    dressing.setTransform(haunt);
    applyIntensities(0);
  };

  const local = new THREE.Vector3();
  const slotOf = (slot: RoomSlot) => SLOTS.find((s) => s.slot === slot)!;

  return {
    group: root,
    doors: doorObjs,
    apparitionState: apparition.state,
    configureFloor(floor: FloorNo) {
      currentFloor = floor;
      apparition.cancel();
      const f = FLOORS[floor];
      for (const s of SLOTS) {
        const d = slotDoors.get(s.slot)!;
        const room = f.rooms[s.slot - 1];
        d.setNumber(room.number);
        d.setLabel(room.name);
        d.setSelected(false);
      }
      const th = THEMES[floor];
      wallpaper.color.set(th.wall);
      wainscotMat.color.set(th.wain);
      runnerMat.color.set(th.runner);
      floorLightMat.color.set(th.light);
      floorDarkMat.color.set(th.dark);
      ceilingMat.color.set(th.ceiling);
      beamMat.color.set(th.beam);
      for (const k of [1, 2, 3, 4] as FloorNo[]) propGroups[k].visible = k === floor;
      dressing.show(floor);
      dustTarget = floor === 2 ? 0.7 : floor === 4 ? 0.45 : floor === 3 ? 0.3 : 0.12;
      drawSigns(floor);
    },
    doorStand(slot: RoomSlot) {
      return root.localToWorld(local.set(0, 0, slotOf(slot).z).clone());
    },
    doorCentre(slot: RoomSlot) {
      const s = slotOf(slot);
      return root.localToWorld(local.set(s.side * (WIDTH / 2), 1.3, s.z).clone());
    },
    farEnd() {
      return root.localToWorld(local.set(0, 1.5, -DEPTH / 2).clone());
    },
    update(dt: number) {
      t += dt;
      dressing.update(dt);
      apparition.update(dt);
      dustMat.opacity += (dustTarget - dustMat.opacity) * Math.min(1, dt * 2);
      const arr = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < DUST; i++) {
        arr.setY(i, arr.getY(i) + Math.sin(t * 0.3 + i) * 0.0006);
        arr.setX(i, arr.getX(i) + Math.cos(t * 0.2 + i * 1.7) * 0.0006);
      }
      arr.needsUpdate = true;
      if (flickerT >= 0) {
        flickerT += dt;
        if (flickerT > FLICKER_DURATION) {
          flickerT = -1;
        } else {
          const p = flickerT / FLICKER_DURATION;
          applyIntensities(Math.sin(p * Math.PI * 9) * (1 - p) * flickerStrength);
          return;
        }
      }
      applyIntensities(0);
    },
    setHaunt(amount: number) {
      applyTransform(amount);
    },
    setTransform(amount: number) {
      applyTransform(amount);
    },
    playApparition(mode: ApparitionMode) {
      apparition.play(mode, currentFloor);
    },
    cancelApparition() {
      apparition.cancel();
    },
    debug() {
      return {
        floor: currentFloor,
        transform: haunt,
        wall: wallpaper.color.getHex(),
        runner: runnerMat.color.getHex(),
        dressingMeshes: dressing.meshCount(currentFloor),
        apparitionX: apparition.group.position.x,
        apparitionZ: apparition.group.position.z,
        apparition: { ...apparition.state },
      };
    },
    flicker(strength: number) {
      flickerT = 0;
      flickerStrength = THREE.MathUtils.clamp(strength, 0, 1);
    },
  };
}