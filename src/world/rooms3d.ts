import * as THREE from 'three';
import {
  box,
  carpetTexture,
  createArmchair,
  createCabinet,
  createRoundTable,
  createTableLamp,
  createWallLamp,
  mats,
  tiledPlane,
} from './decor';
import type { RoomPlacement } from '../journey/sequence';

/**
 * The twelve rooms' environments. One shell (walnut, damask, brass, carpet)
 * dressed per room from a small prop kit, so each room says what it is for
 * while the hotel stays one hotel. Rooms are built on first visit and cached;
 * only the visible room costs anything, and each has two point lights.
 */

const W = 6.4;
const D = 7.6;
const H = 3.4;
const HALF = W / 2;
const ROOM_Y = -300; // far below everything else
const PAL = [0x5a1f26, 0x3a2a1c, 0x2c3a2e, 0x4a3a52, 0x6a4a2a, 0x24303e, 0x5c4a30];

interface Theme {
  wall: number;
  floor: number;
  rug: number;
  light: number;
  lightI: number;
  hemi: number;
  sky: number;
  ground: number;
}
const THEMES: Record<1 | 2 | 3 | 4, Theme> = {
  1: { wall: 0x62553c, floor: 0x614027, rug: 0x7a2026, light: 0xffb66f, lightI: 14, hemi: 0.34, sky: 0x65563b, ground: 0x120b07 },
  2: { wall: 0x5b4752, floor: 0x4b3c36, rug: 0x67424d, light: 0xd8ad86, lightI: 11, hemi: 0.25, sky: 0x4d5260, ground: 0x0d090d },
  3: { wall: 0x654d2f, floor: 0x65472e, rug: 0x765932, light: 0xe39a55, lightI: 13, hemi: 0.21, sky: 0x554735, ground: 0x100907 },
  4: { wall: 0x37394d, floor: 0x342b2c, rug: 0x392936, light: 0xaeb8c9, lightI: 13, hemi: 0.24, sky: 0x34435b, ground: 0x06070b },
};

type Anim = (t: number, dt: number) => void;

interface Built {
  group: THREE.Group;
  anim: Anim[];
}

const paper = new THREE.MeshStandardMaterial({ color: 0xd8cdb0, roughness: 0.9 });
const darkLeather = new THREE.MeshStandardMaterial({ color: 0x2a1410, roughness: 0.7 });
const flameMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, toneMapped: false });

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* -------------------------------------------------------------- prop kit */

function candle(g: THREE.Group, x: number, y: number, z: number, anim: Anim[], phase = 0): void {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.16, 10), paper);
  c.position.set(x, y + 0.08, z);
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), flameMat);
  f.position.set(x, y + 0.19, z);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.015, 12), mats.brass);
  dish.position.set(x, y + 0.008, z);
  g.add(dish, c, f);
  anim.push((t) => f.scale.set(1, 0.9 + Math.sin(t * 9 + phase) * 0.15, 1));
}

function table(g: THREE.Group, x: number, z: number, w: number, d: number, h = 0.78, rotY = 0): THREE.Group {
  const t = new THREE.Group();
  t.add(box(w, 0.06, d, mats.darkWood, 0, h, 0));
  t.add(box(w + 0.04, 0.012, d + 0.04, mats.brass, 0, h - 0.035, 0));
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) t.add(box(0.07, h, 0.07, mats.darkWood, lx * (w / 2 - 0.08), h / 2, lz * (d / 2 - 0.08)));
  t.position.set(x, 0, z);
  t.rotation.y = rotY;
  g.add(t);
  return t;
}

function book(open: boolean, scale = 1): THREE.Group {
  const b = new THREE.Group();
  if (open) {
    b.add(box(0.52 * scale, 0.04, 0.38 * scale, darkLeather, 0, 0.02, 0));
    for (const s of [-1, 1]) {
      const page = box(0.24 * scale, 0.025, 0.34 * scale, paper, s * 0.125 * scale, 0.05, 0);
      page.rotation.z = -s * 0.06;
      b.add(page);
    }
  } else {
    b.add(box(0.3 * scale, 0.07, 0.4 * scale, darkLeather, 0, 0.035, 0));
    b.add(box(0.012, 0.072, 0.4 * scale, mats.brass, -0.12 * scale, 0.036, 0));
  }
  return b;
}

/** A wall of books or ledgers: one instanced mesh, random heights and colours. */
function bookshelf(g: THREE.Group, x: number, z: number, w: number, rows: number, rotY: number, seed = 1, colours = PAL): void {
  const s = new THREE.Group();
  const rowH = 0.42;
  const h = rows * rowH + 0.1;
  s.add(box(w, h, 0.04, mats.darkWood, 0, h / 2, -0.17));
  for (let i = 0; i <= rows; i++) s.add(box(w, 0.04, 0.36, mats.darkWood, 0, 0.02 + i * rowH, 0));
  for (const sx of [-1, 1]) s.add(box(0.05, h, 0.36, mats.darkWood, sx * (w / 2 - 0.025), h / 2, 0));
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), Math.floor((w / 0.06) * rows));
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let n = 0;
  for (let row = 0; row < rows; row++) {
    let bx = -w / 2 + 0.08;
    while (bx < w / 2 - 0.1 && n < books.count) {
      const bw = 0.035 + rnd() * 0.035;
      const bh = rowH * (0.62 + rnd() * 0.3);
      m.compose(new THREE.Vector3(bx + bw / 2, 0.04 + row * rowH + bh / 2, -0.01), new THREE.Quaternion(), new THREE.Vector3(bw, bh, 0.24));
      books.setMatrixAt(n, m);
      books.setColorAt(n, c.setHex(colours[Math.floor(rnd() * colours.length)]));
      n++;
      bx += bw + 0.004;
    }
  }
  books.count = n;
  s.add(books);
  s.position.set(x, 0, z);
  s.rotation.y = rotY;
  g.add(s);
}

/** A grid of small labelled drawers with brass pulls (instanced). */
function drawerWall(g: THREE.Group, x: number, y: number, z: number, cols: number, rows: number, cell = 0.3, rotY = 0): THREE.Group {
  const wall = new THREE.Group();
  wall.add(box(cols * cell + 0.1, rows * cell + 0.1, 0.4, mats.darkWood, 0, 0, -0.2));
  const drawers = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.9, cell * 0.9, 0.04), mats.wood(0x7a4c2e), cols * rows);
  const pulls = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.3, 0.02, 0.03), mats.brass, cols * rows);
  const tags = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 0.4, cell * 0.16, 0.012), paper, cols * rows);
  const m = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const px = (c - (cols - 1) / 2) * cell;
      const py = (r - (rows - 1) / 2) * cell;
      drawers.setMatrixAt(i, m.makeTranslation(px, py, 0.02));
      pulls.setMatrixAt(i, m.makeTranslation(px, py - cell * 0.12, 0.05));
      tags.setMatrixAt(i, m.makeTranslation(px, py + cell * 0.2, 0.034));
      i++;
    }
  wall.add(drawers, pulls, tags);
  wall.position.set(x, y, z);
  wall.rotation.y = rotY;
  g.add(wall);
  return wall;
}

function filingBank(g: THREE.Group, x: number, z: number, count: number, rotY: number): void {
  const bank = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const cab = new THREE.Group();
    cab.add(box(0.72, 1.5, 0.55, mats.darkWood, 0, 0.75, 0));
    for (let d = 0; d < 4; d++) {
      cab.add(box(0.62, 0.32, 0.02, mats.wood(0x6a4630), 0, 0.22 + d * 0.36, 0.285));
      cab.add(box(0.14, 0.03, 0.03, mats.brass, 0, 0.3 + d * 0.36, 0.31));
      cab.add(box(0.2, 0.07, 0.01, paper, 0, 0.36 + d * 0.36, 0.298));
    }
    cab.position.x = (i - (count - 1) / 2) * 0.76;
    bank.add(cab);
  }
  bank.position.set(x, 0, z);
  bank.rotation.y = rotY;
  g.add(bank);
}

function clock(g: THREE.Group, x: number, y: number, z: number, r = 0.38, rotY = 0): void {
  const c = new THREE.Group();
  c.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.04, 10, 28), mats.gilt));
  const face = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0xe8dcc0, toneMapped: false }));
  face.position.z = 0.01;
  c.add(face);
  const tick = new THREE.MeshBasicMaterial({ color: 0x2a1c10, toneMapped: false });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.05), tick);
    t.position.set(Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82, 0.015);
    t.rotation.z = -a;
    c.add(t);
  }
  const h1 = new THREE.Mesh(new THREE.PlaneGeometry(0.025, r * 0.5), tick);
  h1.position.set(0, r * 0.2, 0.02);
  h1.rotation.z = -2.6;
  const h2 = new THREE.Mesh(new THREE.PlaneGeometry(0.018, r * 0.78), tick);
  h2.position.set(0, r * 0.3, 0.02);
  h2.rotation.z = 0.3;
  c.add(h1, h2);
  c.position.set(x, y, z);
  c.rotation.y = rotY;
  g.add(c);
}

function blueprint(w: number, h: number, seed: number): THREE.Mesh {
  const tex = canvasTex(256, Math.round(256 * (h / w)), (g) => {
    const cw = g.canvas.width;
    const ch = g.canvas.height;
    g.fillStyle = '#244a78';
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = 'rgba(180,210,255,0.25)';
    g.lineWidth = 1;
    for (let x = 0; x < cw; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ch); g.stroke(); }
    for (let y = 0; y < ch; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(cw, y); g.stroke(); }
    g.strokeStyle = 'rgba(230,240,255,0.85)';
    g.lineWidth = 2;
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5; i++) g.strokeRect(20 + rnd() * cw * 0.4, 20 + rnd() * ch * 0.4, 30 + rnd() * cw * 0.35, 24 + rnd() * ch * 0.3);
    g.beginPath(); g.arc(cw * 0.7, ch * 0.65, 24 + rnd() * 20, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(20, ch - 24); g.lineTo(cw - 20, ch - 24); g.stroke();
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
}

function gramophone(g: THREE.Group, x: number, y: number, z: number): void {
  const gr = new THREE.Group();
  gr.add(box(0.42, 0.18, 0.42, mats.darkWood, 0, 0.09, 0));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 24), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 }));
  disc.position.y = 0.19;
  gr.add(disc);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.04, 0.55, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xd0a050, roughness: 0.3, metalness: 0.4, side: THREE.DoubleSide }));
  horn.position.set(0.12, 0.5, 0);
  horn.rotation.z = -1.1;
  gr.add(horn);
  gr.position.set(x, y, z);
  g.add(gr);
}

function sealedCabinet(g: THREE.Group, x: number, z: number, rotY = 0): void {
  const c = new THREE.Group();
  c.add(box(1.0, 2.0, 0.55, new THREE.MeshStandardMaterial({ color: 0x2a2530, roughness: 0.6, metalness: 0.2 }), 0, 1.0, 0));
  c.add(box(0.9, 1.9, 0.02, mats.darkWood, 0, 1.0, 0.285));
  for (const ty of [0.7, 1.3]) {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.014, 6, 24), mats.brass);
    chain.position.set(0, ty, 0.3);
    c.add(chain);
  }
  c.add(box(0.1, 0.13, 0.04, mats.brass, 0, 1.0, 0.31));
  c.position.set(x, 0, z);
  c.rotation.y = rotY;
  g.add(c);
}

function pendant(g: THREE.Group, x: number, z: number): void {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, H - 2.4, 6), mats.brass);
  c.position.set(x, (H + 2.4) / 2, z);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.2, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x2c4a3a, roughness: 0.4, side: THREE.DoubleSide, emissive: 0x6a5a20, emissiveIntensity: 0.5 }));
  shade.position.set(x, 2.35, z);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff1cf, toneMapped: false }));
  bulb.position.set(x, 2.3, z);
  g.add(c, shade, bulb);
}

interface RoomLightSpec {
  centre: [number, number, number];
  focal: [number, number, number];
}

const ROOM_LIGHTS: Record<number, RoomLightSpec> = {
  101: { centre: [-0.8, 2.7, -2.7], focal: [0, 1.75, -5.35] },
  102: { centre: [0, 2.65, -2.1], focal: [0, 1.7, -4.45] },
  103: { centre: [0, 2.6, -4.5], focal: [0, 1.55, -4.85] },
  201: { centre: [0, 2.7, -2.7], focal: [0, 2.25, -7.15] },
  202: { centre: [-0.35, 2.7, -3.5], focal: [0, 1.55, -5.15] },
  203: { centre: [0, 2.75, -4.2], focal: [0, 1.5, -5.0] },
  301: { centre: [0.5, 2.55, -3.3], focal: [0, 1.65, -5.0] },
  302: { centre: [-0.7, 2.55, -3.0], focal: [-0.45, 1.55, -4.6] },
  303: { centre: [0, 2.75, -3.6], focal: [0, 1.7, -4.6] },
  401: { centre: [0, 2.55, -2.9], focal: [0, 1.55, -5.35] },
  402: { centre: [-0.8, 2.5, -3.0], focal: [0.6, 1.55, -4.4] },
  403: { centre: [0, 2.65, -2.6], focal: [0, 1.75, -4.35] },
};

/** Low-cost movement that suggests the room is occupied without adding another creature. */
function roomPresence(g: THREE.Group, floor: 1 | 2 | 3 | 4, roomNumber: number, anim: Anim[]): void {
  let seed = roomNumber * 97;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const count = floor === 1 ? 70 : floor === 2 ? 54 : floor === 3 ? 44 : 34;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (random() - 0.5) * (W - 0.45);
    positions[i * 3 + 1] = 0.28 + random() * (H - 0.55);
    positions[i * 3 + 2] = -0.7 - random() * (D - 1.0);
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: floor === 4 ? 0x9aa8b8 : 0xd8c9a0,
      size: floor === 1 ? 0.022 : 0.018,
      transparent: true,
      opacity: floor === 1 ? 0.28 : floor === 2 ? 0.18 : 0.14,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  g.add(dust);
  anim.push((t) => {
    dust.rotation.y = Math.sin(t * 0.05 + roomNumber) * 0.018;
    dust.position.y = Math.sin(t * 0.12 + roomNumber * 0.2) * 0.015;
  });

  if (floor === 1) {
    const slip = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshStandardMaterial({ color: 0xcdbb90, side: THREE.DoubleSide, roughness: 0.95 }));
    slip.rotation.x = -Math.PI / 2;
    slip.position.set(-2.45 + (roomNumber % 3) * 0.35, 1.2, -5.9);
    g.add(slip);
    anim.push((t) => {
      const disturbance = Math.max(0, Math.sin(t * 0.23 + roomNumber) - 0.9) * 0.12;
      slip.position.y = 1.2 + disturbance;
      slip.rotation.z = disturbance * 1.8;
    });
  } else if (floor === 2) {
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x020304, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.55), shadowMat);
    shadow.position.set(-HALF + 0.035, 1.25, -4.2);
    shadow.rotation.y = Math.PI / 2;
    g.add(shadow);
    anim.push((t) => {
      const presence = Math.max(0, Math.sin(t * 0.31 + roomNumber * 0.7) - 0.78) / 0.22;
      shadowMat.opacity = presence * 0.22;
      shadow.position.z = -4.2 + Math.sin(t * 0.18 + roomNumber) * 0.35;
    });
  } else if (floor === 3) {
    const hanging = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.25, 6), mats.darkWood);
    cord.position.y = 0.62;
    const board = box(0.55, 0.035, 0.22, mats.wood(0x8a704d), 0, 0, 0);
    hanging.add(cord, board);
    hanging.position.set(2.25, 1.55, -3.4 - (roomNumber % 3) * 0.55);
    g.add(hanging);
    anim.push((t) => {
      hanging.rotation.z = Math.sin(t * 0.68 + roomNumber) * 0.035 + Math.sin(t * 0.17) * 0.015;
      hanging.rotation.x = Math.sin(t * 0.41 + roomNumber * 0.3) * 0.018;
    });
  } else {
    const distantMat = new THREE.MeshBasicMaterial({ color: 0x020306, transparent: true, opacity: 0.14, depthWrite: false });
    const distant = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.45), distantMat);
    distant.position.set(1.65 - (roomNumber % 3) * 0.45, 1.15, BACK + 0.045);
    g.add(distant);
    anim.push((t) => {
      distantMat.opacity = 0.08 + Math.max(0, Math.sin(t * 0.13 + roomNumber) - 0.35) * 0.08;
      distant.position.x += Math.sin(t * 0.1 + roomNumber) * 0.00035;
    });
  }
}

/* ------------------------------------------------------------------ shell */

function shell(roomNumber: number): Built {
  const floor = Math.floor(roomNumber / 100) as 1 | 2 | 3 | 4;
  const th = THEMES[floor];
  const g = new THREE.Group();
  const anim: Anim[] = [];

  const floorMesh = new THREE.Mesh(tiledPlane(W, D, 1.4), mats.wood(th.floor, 0.45));
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, -D / 2);
  g.add(floorMesh);
  const rug = new THREE.Mesh(tiledPlane(3.0, 4.6, 3.0), new THREE.MeshStandardMaterial({ map: carpetTexture(), color: th.rug, roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.01, -3.9);
  g.add(rug);

  const ceilingColors: Record<1 | 2 | 3 | 4, number> = { 1: 0x493727, 2: 0x302930, 3: 0x382d21, 4: 0x181b25 };
  const beamColors: Record<1 | 2 | 3 | 4, number> = { 1: 0x4c2d1b, 2: 0x38272b, 3: 0x3b291b, 4: 0x1d1a22 };
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: ceilingColors[floor], roughness: 0.94 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, -D / 2);
  g.add(ceil);
  const ceilingBeamMat = mats.wood(beamColors[floor]);
  for (let z = -1; z > -D; z -= 2) {
    g.add(box(W, 0.14, 0.2, ceilingBeamMat, 0, H - 0.07, z));
    g.add(box(W, 0.014, 0.22, mats.brass, 0, H - 0.15, z));
  }

  const wp = mats.wallpaper(th.wall);
  const wainMat = mats.wood(0x6a4630);
  const wallPlane = (w: number, h: number, mat: THREE.Material, tile: number) => new THREE.Mesh(tiledPlane(w, h, tile), mat);
  const back = wallPlane(W, H - 1.05, wp, 1.4);
  back.position.set(0, 1.05 + (H - 1.05) / 2, -D);
  g.add(back);
  const backWain = wallPlane(W, 1.05, wainMat, 1.05);
  backWain.position.set(0, 0.525, -D + 0.005);
  g.add(backWain);
  g.add(box(W, 0.06, 0.05, wainMat, 0, 1.05, -D + 0.03));
  const front = wallPlane(W, H, wp, 1.4); // the door wall, behind the guest
  front.rotation.y = Math.PI;
  front.position.set(0, H / 2, 0);
  g.add(front);
  for (const s of [-1, 1]) {
    const up = wallPlane(D, H - 1.05, wp, 1.4);
    up.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    up.position.set(s * HALF, 1.05 + (H - 1.05) / 2, -D / 2);
    g.add(up);
    const wain = wallPlane(D, 1.05, wainMat, 1.05);
    wain.rotation.y = up.rotation.y;
    wain.position.set(s * (HALF - 0.005), 0.525, -D / 2);
    g.add(wain);
    g.add(box(0.05, 0.06, D, wainMat, s * (HALF - 0.025), 1.05, -D / 2));
    g.add(box(0.1, 0.14, D, wainMat, s * (HALF - 0.05), H - 0.07, -D / 2));
  }
  g.add(box(W, 0.14, 0.1, wainMat, 0, H - 0.07, -D + 0.05));

  // Wall lamps either side of the focal wall.
  for (const x of [-2.3, 2.3]) {
    const l = createWallLamp(1.3);
    l.position.set(x, 1.9, -D + 0.01);
    l.rotation.y = 0;
    g.add(l);
  }

  // Two tightly ranged lights create readable focal pools while corners fall away naturally.
  const lightSpec = ROOM_LIGHTS[roomNumber];
  const centre = new THREE.PointLight(th.light, th.lightI, floor === 4 ? 6.5 : 6.4, 2.25);
  centre.position.set(...lightSpec.centre);
  const focal = new THREE.PointLight(th.light, th.lightI * 0.78, floor === 4 ? 5.0 : 4.8, 2.35);
  focal.position.set(...lightSpec.focal);
  g.add(centre, focal);
  g.add(new THREE.HemisphereLight(th.sky, th.ground, th.hemi));
  const phase = roomNumber * 0.37;
  anim.push((t) => {
    let centreLevel = 1;
    let focalLevel = 1;
    if (floor === 1) {
      const disturbance = Math.max(0, Math.sin(t * 0.21 + phase) - 0.965) * 5;
      centreLevel = 0.98 + Math.sin(t * 1.7 + phase) * 0.012 - disturbance * 0.08;
      focalLevel = 1 + Math.sin(t * 3.4 + phase) * 0.018 - disturbance * 0.16;
    } else if (floor === 2) {
      const shadowPass = Math.max(0, Math.sin(t * 0.29 + phase) - 0.82) / 0.18;
      centreLevel = 0.94 + Math.sin(t * 0.83 + phase) * 0.025 - shadowPass * 0.18;
      focalLevel = 0.98 + Math.sin(t * 2.15 + phase) * 0.035 - shadowPass * 0.28;
    } else if (floor === 3) {
      const interrupted = Math.max(0, Math.sin(t * 0.57 + phase) * Math.sin(t * 1.91) - 0.8) / 0.2;
      centreLevel = 0.94 + Math.sin(t * 2.4 + phase) * 0.025 - interrupted * 0.2;
      focalLevel = 0.98 + Math.sin(t * 5.3 + phase) * 0.045 - interrupted * 0.38;
    } else {
      const absence = Math.max(0, Math.sin(t * 0.12 + phase) - 0.92) / 0.08;
      centreLevel = 0.93 + Math.sin(t * 0.32 + phase) * 0.018 - absence * 0.08;
      focalLevel = 0.98 + Math.sin(t * 0.19 + phase) * 0.025 - absence * 0.24;
    }
    centre.intensity = th.lightI * Math.max(0.62, centreLevel);
    focal.intensity = th.lightI * 0.78 * Math.max(0.48, focalLevel);
  });
  roomPresence(g, floor, roomNumber, anim);
  return { group: g, anim };
}

/* ------------------------------------------------------------- the rooms */

type Dress = (g: THREE.Group, anim: Anim[]) => void;

const BACK = -D; // z of the far wall

const DRESS: Record<number, Dress> = {
  // ---- Floor 1: The Archive
  101: (g) => {
    drawerWall(g, 0, 1.9, BACK + 0.2, 10, 4, 0.3);
    table(g, 0, -5.4, 2.4, 0.9, 0.9);
    const lg = book(true, 1.3);
    lg.position.set(0.3, 0.96, -5.4);
    g.add(lg);
    const lamp = createTableLamp();
    lamp.position.set(-0.8, 0.96, -5.5);
    g.add(lamp);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.brass);
    bell.position.set(-0.2, 0.96, -5.2);
    g.add(bell);
    const stamp = box(0.08, 0.1, 0.08, mats.darkWood, 0.9, 1.0, -5.3);
    g.add(stamp);
    clock(g, 0, 3.0, BACK + 0.06, 0.3);
  },
  102: (g) => {
    filingBank(g, -HALF + 0.4, -3.4, 3, Math.PI / 2);
    filingBank(g, HALF - 0.4, -3.4, 3, -Math.PI / 2);
    bookshelf(g, 0, BACK + 0.2, 4.6, 6, 0, 3);
    table(g, 0, -4.4, 2.0, 1.0, 0.85);
    const lg = book(true, 1.6);
    lg.position.set(0, 0.89, -4.4);
    g.add(lg);
    const lamp = createTableLamp();
    lamp.position.set(-0.8, 0.89, -4.4);
    g.add(lamp);
  },
  103: (g, anim) => {
    const wall = drawerWall(g, 0, 1.75, BACK + 0.22, 14, 6, 0.3);
    // One drawer left open and glowing.
    const open = new THREE.Group();
    open.add(box(0.26, 0.2, 0.34, mats.wood(0x7a4c2e), 0, 0, 0.17));
    const glow = box(0.2, 0.02, 0.28, new THREE.MeshBasicMaterial({ color: 0xffd48a, toneMapped: false }), 0, 0.09, 0.17);
    open.add(glow);
    open.position.set(0.15, 0.3, 0.06);
    wall.add(open);
    const t = createRoundTable(0.45, 0.8);
    t.position.set(0, 0, -4.8);
    g.add(t);
    const lamp = createTableLamp();
    lamp.position.set(0, 0.83, -4.8);
    g.add(lamp);
    for (const x of [-1.6, 1.6]) {
      const c = createArmchair();
      c.position.set(x, 0, -4.8);
      c.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(c);
    }
    anim.push((tt) => (glow.scale.x = 1 + Math.sin(tt * 2) * 0.05));
  },
  // ---- Floor 2: The Forgotten
  201: (g) => {
    for (const row of [-3.6, -5.2]) {
      for (const x of [-1.6, 0, 1.6]) {
        const c = createArmchair();
        c.position.set(x, 0, row);
        c.rotation.y = Math.PI; // facing the back wall? chairs face -z when rotated PI? (their front is +z)
        g.add(c);
      }
    }
    clock(g, 0, 2.4, BACK + 0.06, 0.6);
    for (const x of [-2.5, 2.5]) {
      const t = createRoundTable(0.3, 0.6);
      t.position.set(x, 0, -4.4);
      g.add(t);
      for (let i = 0; i < 4; i++) g.add(box(0.28, 0.012, 0.2, paper, x, 0.64 + i * 0.012, -4.4));
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.4), new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.1, metalness: 0.8 }));
    m.position.set(-HALF + 0.03, 1.8, -2.6);
    m.rotation.y = Math.PI / 2;
    g.add(m);
  },
  202: (g, anim) => {
    table(g, 0, -5.2, 2.4, 1.1, 0.8);
    candle(g, -0.8, 0.83, -5.2, anim);
    candle(g, 0.9, 0.83, -5.0, anim, 2);
    for (let i = 0; i < 7; i++) g.add(box(0.24, 0.01 + (i % 3) * 0.004, 0.17, paper, -0.4 + i * 0.13, 0.835 + (i % 3) * 0.005, -5.3 + (i % 2) * 0.1));
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12), new THREE.MeshStandardMaterial({ color: 0x8a1018, roughness: 0.5 }));
    seal.position.set(0.55, 0.85, -5.2);
    g.add(seal);
    // Envelope pigeonholes on the back wall.
    drawerWall(g, 0, 1.8, BACK + 0.2, 12, 5, 0.34);
    // A few letters adrift in the air.
    const drift: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.14), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide, roughness: 0.9 }));
      e.position.set(-1.8 + i * 0.7, 1.6 + (i % 3) * 0.3, -3.2 - (i % 2) * 0.6);
      drift.push(e);
      g.add(e);
    }
    anim.push((t) => drift.forEach((e, i) => {
      e.position.y += Math.sin(t * 0.8 + i) * 0.0008;
      e.rotation.set(Math.sin(t * 0.5 + i) * 0.4, t * 0.2 + i, Math.cos(t * 0.4 + i) * 0.3);
    }));
    const c = createArmchair();
    c.position.set(0, 0, -6.4);
    g.add(c);
  },
  203: (g, anim) => {
    const t = createRoundTable(0.4, 0.8);
    t.position.set(0, 0, -5.0);
    g.add(t);
    gramophone(g, 0, 0.82, -5.0);
    for (const s of [-1, 1]) {
      const frame = new THREE.Group();
      frame.add(box(1.3, 2.4, 0.06, mats.gilt, 0, 0, 0));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.05, metalness: 0.9 }));
      glass.position.z = 0.04;
      frame.add(glass);
      frame.position.set(s * (HALF - 0.05), 1.7, -3.2);
      frame.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(frame);
    }
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      r.rotation.x = -Math.PI / 2;
      r.position.set(0, 0.03, -5.0);
      rings.push(r);
      g.add(r);
    }
    anim.push((tt) => rings.forEach((r, i) => {
      const p = ((tt * 0.25 + i / 3) % 1);
      r.scale.setScalar(0.3 + p * 3);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - p);
    }));
  },
  // ---- Floor 3: The Unfinished
  301: (g) => {
    table(g, 0, -5.0, 2.8, 1.1, 0.9);
    // Half-built wooden model.
    const wood = mats.wood(0xaa8a5c);
    for (const [x, z] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]] as const) g.add(box(0.04, 0.5, 0.04, wood, x, 1.2, -5.0 + z));
    g.add(box(0.7, 0.03, 0.5, wood, 0, 0.96, -5.0));
    g.add(box(0.7, 0.03, 0.04, wood, 0, 1.45, -5.2));
    g.add(box(0.5, 0.04, 0.2, new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.7, roughness: 0.4 }), 1.0, 0.95, -5.0)); // vise
    // Tool wall.
    g.add(box(4.4, 1.6, 0.05, mats.wood(0x6a4630), 0, 1.9, BACK + 0.04));
    for (let i = 0; i < 9; i++) {
      const x = -1.9 + i * 0.47;
      const tool = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3 + (i % 3) * 0.1, 6), mats.brass);
      tool.position.set(x, 1.9, BACK + 0.09);
      g.add(tool);
      g.add(box(0.07, 0.1 + (i % 2) * 0.05, 0.03, mats.darkWood, x, 1.72 - (i % 3) * 0.02, BACK + 0.09));
    }
    bookshelf(g, -HALF + 0.3, -3.6, 2.6, 4, Math.PI / 2, 9, [0x3a2a1c, 0x5c4a30, 0x2c3a2e]);
    pendant(g, 0, -4.8);
  },
  302: (g, anim) => {
    table(g, 0, -4.6, 2.8, 1.5, 0.8);
    for (let i = 0; i < 6; i++) {
      const p = box(0.3, 0.008, 0.22, paper, -0.9 + i * 0.36, 0.835 + i * 0.002, -4.5 + ((i * 7) % 5) * 0.06 - 0.12);
      p.rotation.y = (i - 3) * 0.2;
      g.add(p);
    }
    const nb = book(true, 1.1);
    nb.position.set(0.2, 0.83, -4.4);
    g.add(nb);
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12), new THREE.MeshStandardMaterial({ color: 0xcfc4a8, roughness: 0.5 }));
    mug.position.set(1.0, 0.88, -4.6);
    g.add(mug);
    const lamp = createTableLamp();
    lamp.position.set(-1.1, 0.83, -4.9);
    g.add(lamp);
    candle(g, 1.1, 0.83, -4.2, anim, 1);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x4a6a58, roughness: 0.6 }));
    globe.position.set(-2.2, 1.0, -6.4);
    g.add(globe);
    g.add(box(0.05, 0.8, 0.05, mats.darkWood, -2.2, 0.4, -6.4));
    bookshelf(g, 0, BACK + 0.2, 4.4, 5, 0, 5);
    const c = createArmchair();
    c.position.set(0, 0, -3.5);
    c.rotation.y = Math.PI;
    g.add(c);
  },
  303: (g) => {
    for (const x of [-1.6, 1.6]) {
      table(g, x, -4.6, 1.6, 1.0, 0.95);
      const sheet = blueprint(1.3, 0.8, x < 0 ? 4 : 9);
      sheet.rotation.x = -Math.PI / 2;
      sheet.position.set(x, 1.0, -4.6);
      g.add(sheet);
    }
    for (let i = 0; i < 3; i++) {
      const b = blueprint(1.2, 1.5, 11 + i * 3);
      b.position.set(-1.8 + i * 1.8, 1.9, BACK + 0.05);
      g.add(b);
      g.add(box(1.3, 0.04, 0.03, mats.brass, -1.8 + i * 1.8, 2.68, BACK + 0.06));
    }
    for (let i = 0; i < 5; i++) {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 10), paper);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(HALF - 0.9, 0.4 + i * 0.12, -2.0 + (i % 2) * 0.12);
      g.add(roll);
    }
    pendant(g, -1.6, -4.6);
    pendant(g, 1.6, -4.6);
  },
  // ---- Floor 4: The Departed
  401: (g, anim) => {
    const altar = new THREE.Group();
    altar.add(box(1.6, 0.9, 0.7, new THREE.MeshStandardMaterial({ color: 0x3a3640, roughness: 0.8 }), 0, 0.45, 0));
    altar.add(box(1.7, 0.06, 0.8, new THREE.MeshStandardMaterial({ color: 0x4a4650, roughness: 0.6 }), 0, 0.93, 0));
    altar.position.set(0, 0, -5.4);
    g.add(altar);
    candle(g, -0.5, 0.96, -5.4, anim);
    candle(g, 0.0, 0.96, -5.4, anim, 1.3);
    candle(g, 0.5, 0.96, -5.4, anim, 2.6);
    // A tall window onto nothing.
    const win = new THREE.Group();
    win.add(box(1.4, 2.4, 0.08, mats.gilt, 0, 0, 0));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), new THREE.MeshBasicMaterial({ color: 0x141a2c, toneMapped: false }));
    pane.position.z = 0.05;
    win.add(pane);
    win.position.set(0, 1.9, BACK + 0.05);
    g.add(win);
    // Empty hooks along the side walls.
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const hook = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 10, Math.PI), mats.brass);
        hook.position.set(s * (HALF - 0.04), 1.6, -1.8 - i * 1.0);
        hook.rotation.y = Math.PI / 2;
        g.add(hook);
      }
  },
  402: (g, anim) => {
    // Shelves of things left behind.
    for (const x of [-2.2, 0, 2.2]) {
      g.add(box(1.8, 0.04, 0.5, mats.darkWood, x, 1.0, BACK + 0.3));
      g.add(box(1.8, 0.04, 0.5, mats.darkWood, x, 1.8, BACK + 0.3));
      g.add(box(1.8, 2.4, 0.04, mats.darkWood, x, 1.2, BACK + 0.05));
      for (let i = 0; i < 5; i++) {
        const h = 0.2 + ((i * 7 + x * 3) % 3) * 0.08;
        g.add(box(0.22, h, 0.22, new THREE.MeshStandardMaterial({ color: PAL[(i + Math.floor(x + 3)) % PAL.length], roughness: 0.7 }), x - 0.7 + i * 0.34, 1.02 + h / 2, BACK + 0.3));
        g.add(box(0.2, 0.16, 0.2, new THREE.MeshStandardMaterial({ color: PAL[(i + 2) % PAL.length], roughness: 0.7 }), x - 0.7 + i * 0.34, 1.82 + 0.08, BACK + 0.3));
      }
    }
    // Suitcases and umbrellas on the floor.
    for (let i = 0; i < 3; i++) g.add(box(0.7, 0.4, 0.3, new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.7 }), -2.4 + i * 0.8, 0.2 + i * 0.4, -6.2));
    for (let i = 0; i < 4; i++) {
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), darkLeather);
      u.position.set(2.6, 0.45, -3.0 - i * 0.12);
      u.rotation.z = 0.08 * i;
      g.add(u);
    }
    // Counter with a bell and a key board.
    g.add(box(2.2, 1.0, 0.7, mats.darkWood, 0, 0.5, -4.4));
    g.add(box(2.3, 0.05, 0.8, mats.wood(0x6a4630), 0, 1.02, -4.4));
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.brass);
    bell.position.set(-0.4, 1.05, -4.3);
    g.add(bell);
    g.add(box(1.0, 0.6, 0.04, mats.darkWood, 2.4, 1.9, -4.6));
    for (let i = 0; i < 8; i++) {
      const key = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 6), mats.brass);
      key.position.set(2.0 + i * 0.1, 1.82, -4.57);
      g.add(key);
    }
    candle(g, 0.5, 1.05, -4.4, anim);
  },
  403: (g, anim) => {
    // Lectern with the great ledger.
    const lec = new THREE.Group();
    lec.add(box(0.8, 1.1, 0.6, mats.darkWood, 0, 0.55, 0));
    const top = box(0.9, 0.05, 0.7, mats.darkWood, 0, 1.12, 0);
    top.rotation.x = -0.25;
    lec.add(top);
    const lg = book(true, 1.7);
    lg.position.set(0, 1.18, 0);
    lg.rotation.x = -0.25;
    lec.add(lg);
    lec.position.set(0, 0, -4.4);
    g.add(lec);
    candle(g, -0.7, 1.0, -4.4, anim);
    candle(g, 0.7, 1.0, -4.4, anim, 1.7);
    bookshelf(g, -HALF + 0.3, -3.6, 4.4, 6, Math.PI / 2, 17, [0x1c1818, 0x2a1c1c, 0x1c2024, 0x3a2a24]);
    bookshelf(g, HALF - 0.3, -3.6, 4.4, 6, -Math.PI / 2, 23, [0x1c1818, 0x2a1c1c, 0x1c2024, 0x3a2a24]);
    sealedCabinet(g, 0, BACK + 0.4);
    const k = createCabinet(1.2, 0.8, 0.4);
    k.position.set(-2.0, 0, BACK + 0.3);
    g.add(k);
  },
};

export interface Rooms {
  group: THREE.Group;
  /** Builds (if needed) and shows the room; returns where the camera should be. */
  show(roomNumber: number): RoomPlacement;
  hide(): void;
  update(dt: number): void;
  debug(): { activeRoom: number | null; builtRooms: number; activeAnimations: number };
}

export function createRooms(): Rooms {
  const root = new THREE.Group();
  root.position.set(0, ROOM_Y, 0);
  root.visible = false;
  const built = new Map<number, Built>();
  let active: Built | null = null;
  let activeRoom: number | null = null;
  let t = 0;

  return {
    group: root,
    show(roomNumber: number): RoomPlacement {
      active?.group && (active.group.visible = false);
      let b = built.get(roomNumber);
      if (!b) {
        b = shell(roomNumber);
        DRESS[roomNumber]?.(b.group, b.anim);
        root.add(b.group);
        built.set(roomNumber, b);
      }
      b.group.visible = true;
      active = b;
      activeRoom = roomNumber;
      root.visible = true;
      return {
        pos: new THREE.Vector3(0, ROOM_Y + 1.6, -0.8),
        look: new THREE.Vector3(0, ROOM_Y + 1.25, -D + 1.0),
      };
    },
    hide() {
      if (active) active.group.visible = false;
      active = null;
      activeRoom = null;
      root.visible = false;
    },
    debug() {
      return { activeRoom, builtRooms: built.size, activeAnimations: active?.anim.length ?? 0 };
    },
    update(dt: number) {
      if (!active) return;
      t += dt;
      for (const a of active.anim) a(t, dt);
    },
  };
}

