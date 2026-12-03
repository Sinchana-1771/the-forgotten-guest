import * as THREE from 'three';
import { gsap } from 'gsap';
import type { World } from './exterior';

/**
 * The elevator car: dark grained walnut panelling with thin brass inlay on
 * every wall, two heavy door leaves that slide into a pocket behind the
 * frame piers, a lit amber ceiling border, lily-shaped frosted sconces on
 * brass brackets mounted on the piers either side of the doors, a vertical
 * floor indicator (9-8-7-6-4-3-2-1-bell, floor 5 skipped) beneath the "THE
 * FORGOTTEN GUEST" plaque, brass handrails, a patterned burgundy carpet and
 * a physical brass floor-button plate on the left wall.
 *
 * The car is a self-contained box; everything beyond the front (+z) door
 * plane belongs to the landing. The landing's front wall sits at
 * `landingWallZ`, 6 cm beyond the door plane, which leaves exactly enough
 * room for the door leaves to slide sideways in a hidden pocket between the
 * piers and that wall.
 */

const CAR_W = 2.8;
const CAR_D = 2.8;
const CAR_H = 2.7;
const FLOOR_Y = 0;

const PIER_W = 0.34; // front-wall piers either side of the opening
const DOOR_OPEN_W = CAR_W - PIER_W * 2; // 1.92
const DOOR_H = 2.3;
const POCKET = 0.06; // depth of the door pocket behind the piers

export interface Elevator extends World {
  /** 0 = closed, 1 = fully open. Not time-driven; the sequence controller tweens it. */
  setDoorOpen(t: number): void;
  /** Lights the given floor button (1..4); null = none lit. */
  setActiveFloor(floor: number | null): void;
  /** Local z where the camera rests inside the car. */
  readonly cameraRestZ: number;
  /** z where the car's interior ends (inner face of the door frame). */
  readonly doorPlaneZ: number;
  /** z of the landing's front wall, just beyond the door pocket. The landing's open edge must sit exactly here. */
  readonly landingWallZ: number;
  /** Width/height of the door opening, shared with the landing's wall cut-out. */
  readonly doorOpeningW: number;
  readonly doorOpeningH: number;
  /** Physical control assembly; its child meshes carry userData.floor. */
  readonly panel: THREE.Object3D;
  /** Local-space point to look at to frame the controls. */
  readonly panelLookAt: THREE.Vector3;
  /** Starts the mechanical press/release animation and illuminates the floor lamp. */
  pressFloor(floor: number): void;
  /** Gives the pointed-at button a restrained brass highlight. */
  setHover(floor: number | null): void;
  setPanelGlow(on: boolean): void;
}

/** Procedural vertical wood grain, tiled; avoids flat-colour walls without any image asset. */
function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a5236';
  g.fillRect(0, 0, 256, 256);
  let s = 1337;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    const x = r() * 256;
    const w = 1 + r() * 3;
    const a = 0.05 + r() * 0.16;
    g.fillStyle = r() < 0.5 ? `rgba(20,8,2,${a})` : `rgba(190,130,80,${a * 0.6})`;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= 256; y += 32) g.lineTo(x + Math.sin(y * 0.05 + i) * 2.5, y);
    for (let y = 256; y >= 0; y -= 32) g.lineTo(x + w + Math.sin(y * 0.05 + i) * 2.5, y);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,190,110,0.9)');
  grad.addColorStop(1, 'rgba(255,190,110,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createElevator(): Elevator {
  const root = new THREE.Group();

  // Wood: lighter grained frame vs. a darker recessed panel so the raised-panel
  // construction reads. Brass keeps moderate metalness: with no environment map a
  // metalness near 1 reflects nothing and renders black, so it relies on diffuse
  // colour plus a faint warm emissive instead of reflections.
  const grain = makeWoodTexture();
  const grainPanel = grain.clone();
  grainPanel.needsUpdate = true;
  grainPanel.repeat.set(0.6, 1);
  const walnut = new THREE.MeshStandardMaterial({ map: grain, color: 0x9a6a48, roughness: 0.5 });
  const walnutPanel = new THREE.MeshStandardMaterial({ map: grainPanel, color: 0x7a4c2e, roughness: 0.55 });
  // Header is wide and short; tile the grain so it isn't stretched into wavy bands.
  const grainHeader = grain.clone();
  grainHeader.needsUpdate = true;
  grainHeader.repeat.set(5, 1);
  const walnutHeader = new THREE.MeshStandardMaterial({ map: grainHeader, color: 0x9a6a48, roughness: 0.5 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89a4e, roughness: 0.35, metalness: 0.45, emissive: 0x4a2c08, emissiveIntensity: 0.6 });
  const rugMat = new THREE.MeshStandardMaterial({ color: 0x5a1520, roughness: 0.95 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.6 });
  const ceilingGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcf8a, toneMapped: false });

  const halfW = CAR_W / 2;
  const halfD = CAR_D / 2;

  /* ---------------------------------------------------------------- shell */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CAR_W, CAR_D), rugMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR_Y, 0);
  root.add(floor);

  // Gold lozenge repeat on the carpet.
  {
    const dot = new THREE.CircleGeometry(0.03, 4);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xa88038, toneMapped: false });
    const count = 40;
    const dots = new THREE.InstancedMesh(dot, dotMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    for (let i = 0; i < count; i++) {
      const x = (((i * 37) % 100) / 100 - 0.5) * CAR_W * 0.85;
      const z = (((i * 53) % 100) / 100 - 0.5) * CAR_D * 0.85;
      m.compose(new THREE.Vector3(x, FLOOR_Y + 0.002, z), q, new THREE.Vector3(1, 1, 1));
      dots.setMatrixAt(i, m);
    }
    root.add(dots);
  }

  // Brass threshold bridging car floor and landing floor (no visible gap).
  const sill = new THREE.Mesh(new THREE.BoxGeometry(DOOR_OPEN_W, 0.024, 0.16), brass);
  sill.position.set(0, FLOOR_Y + 0.012, halfD + POCKET / 2);
  root.add(sill);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(CAR_W, CAR_D), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CAR_H, 0);
  root.add(ceiling);
  {
    const border = CAR_W * 0.08;
    const stripLen = (axisLen: number) => axisLen - border * 2;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(stripLen(CAR_W), border), ceilingGlowMat);
    front.rotation.x = Math.PI / 2;
    front.position.set(0, CAR_H - 0.01, (CAR_D - border) / 2);
    root.add(front);
    const back2 = front.clone();
    back2.position.z = -(CAR_D - border) / 2;
    root.add(back2);
    const left2 = new THREE.Mesh(new THREE.PlaneGeometry(border, stripLen(CAR_D)), ceilingGlowMat);
    left2.rotation.x = Math.PI / 2;
    left2.position.set((CAR_W - border) / 2, CAR_H - 0.01, 0);
    root.add(left2);
    const right2 = left2.clone();
    right2.position.x = -(CAR_W - border) / 2;
    root.add(right2);
  }

  // Walls: tall raised panels with a thin brass inlay outline, plus a handrail.
  const addPanelledWall = (w: number, h: number) => {
    const wall = new THREE.Group();
    const base = new THREE.Mesh(new THREE.PlaneGeometry(w, h), walnut);
    wall.add(base);
    const cols = w > 1.5 ? 3 : 1;
    const padX = w * 0.07;
    const padY = h * 0.05;
    const pw = (w - padX * 2) / cols - 0.05;
    const ph = h - padY * 2;
    for (let cI = 0; cI < cols; cI++) {
      const x = -w / 2 + padX + cI * ((w - padX * 2) / cols) + (w - padX * 2) / cols / 2;
      const inset = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), walnutPanel);
      inset.position.set(x, 0, 0.008);
      wall.add(inset);
      const inlayT = 0.014;
      const top = new THREE.Mesh(new THREE.PlaneGeometry(pw, inlayT), brass);
      top.position.set(x, ph / 2, 0.012);
      wall.add(top);
      const bottom = top.clone();
      bottom.position.y = -ph / 2;
      wall.add(bottom);
      const l = new THREE.Mesh(new THREE.PlaneGeometry(inlayT, ph), brass);
      l.position.set(x - pw / 2, 0, 0.012);
      wall.add(l);
      const r = l.clone();
      r.position.x = x + pw / 2;
      wall.add(r);
    }
    // Brass handrail at ~0.9 m, on brackets.
    const railY = -h * 0.17;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, w * 0.82, 12), brass);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, railY, 0.075);
    wall.add(rail);
    for (const bx of [-w * 0.37, 0, w * 0.37]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.07), brass);
      bracket.position.set(bx, railY, 0.035);
      wall.add(bracket);
    }
    return wall;
  };

  const back = addPanelledWall(CAR_W, CAR_H);
  back.position.set(0, FLOOR_Y + CAR_H / 2, -halfD);
  root.add(back);

  const left = addPanelledWall(CAR_D, CAR_H);
  left.rotation.y = Math.PI / 2;
  left.position.set(-halfW, FLOOR_Y + CAR_H / 2, 0);
  root.add(left);

  const right = addPanelledWall(CAR_D, CAR_H);
  right.rotation.y = -Math.PI / 2;
  right.position.set(halfW, FLOOR_Y + CAR_H / 2, 0);
  root.add(right);

  /* ----------------------------------------------------- door frame (front) */
  // Piers either side of the opening and a header above it. Their inner faces
  // (toward the camera, -z) are at z = halfD - 0.1; the door leaves sit in a
  // pocket directly behind them.
  const frontZ = halfD - 0.05;
  const pierFaceZ = halfD - 0.1;
  for (const side of [-1, 1]) {
    const px = side * (halfW - PIER_W / 2);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(PIER_W, CAR_H, 0.1), walnut);
    pier.position.set(px, FLOOR_Y + CAR_H / 2, frontZ);
    root.add(pier);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.016, CAR_H, 0.104), brass);
    trim.position.set(side * (DOOR_OPEN_W / 2 + 0.008), FLOOR_Y + CAR_H / 2, frontZ);
    root.add(trim);
    // Recessed panel with brass outline on the pier face.
    const pw = PIER_W - 0.12;
    const ph = 1.5;
    const py = FLOOR_Y + 0.35 + ph / 2;
    const inset = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), walnutPanel);
    inset.rotation.y = Math.PI;
    inset.position.set(px, py, pierFaceZ - 0.002);
    root.add(inset);
    for (const [w, h, x, y] of [
      [pw, 0.012, 0, ph / 2],
      [pw, 0.012, 0, -ph / 2],
      [0.012, ph, -pw / 2, 0],
      [0.012, ph, pw / 2, 0],
    ] as const) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(w, h), brass);
      e.rotation.y = Math.PI;
      e.position.set(px + x, py + y, pierFaceZ - 0.004);
      root.add(e);
    }
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(CAR_W, CAR_H - DOOR_H, 0.1), walnutHeader);
  header.position.set(0, FLOOR_Y + DOOR_H + (CAR_H - DOOR_H) / 2, frontZ);
  root.add(header);
  const headerTrim = new THREE.Mesh(new THREE.BoxGeometry(DOOR_OPEN_W, 0.02, 0.104), brass);
  headerTrim.position.set(0, FLOOR_Y + DOOR_H - 0.01, frontZ);
  root.add(headerTrim);

  /* -------------------------------------------------------------- sconces */
  // Lily-shaped frosted shade on a brass backplate and arm, mounted on each
  // pier at head height, facing into the car. Group is built facing -z.
  const lilyProfile = [
    [0.012, 0],
    [0.022, 0.02],
    [0.040, 0.05],
    [0.052, 0.09],
    [0.050, 0.125],
    [0.040, 0.15],
    [0.046, 0.175],
    [0.060, 0.195],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const lilyGeo = new THREE.LatheGeometry(lilyProfile, 20);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xffe9c4,
    emissive: 0xffb060,
    emissiveIntensity: 1.3,
    roughness: 0.3,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6, toneMapped: false });
  const addSconce = (x: number) => {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 20), brass);
    plate.rotation.x = Math.PI / 2;
    plate.position.z = -0.008;
    g.add(plate);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.09, 8), brass);
    arm.rotation.x = Math.PI / 2;
    arm.position.z = -0.06;
    g.add(arm);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.018, 0.03, 14), brass);
    cup.position.set(0, -0.015, -0.105);
    g.add(cup);
    const shade = new THREE.Mesh(lilyGeo, shadeMat);
    shade.position.set(0, 0, -0.105);
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), bulbMat);
    bulb.position.set(0, 0.05, -0.105);
    g.add(bulb);
    const light = new THREE.PointLight(0xffb36b, 1.6, 3.5, 2);
    light.position.set(0, 0.1, -0.25);
    g.add(light);
    g.position.set(x, FLOOR_Y + 1.7, pierFaceZ);
    root.add(g);
  };
  addSconce(-(halfW - PIER_W / 2));
  addSconce(halfW - PIER_W / 2);

  /* --------------------------------------------------------- doors (slide) */
  // Each leaf: a heavy walnut slab with a large brass-framed inset on the
  // car-facing (-z) face. Leaves sit in the pocket behind the piers
  // (z = halfD .. halfD + POCKET) and slide sideways out of the opening.
  const leafW = DOOR_OPEN_W / 2 + 0.02;
  const buildDoorLeaf = (): THREE.Group => {
    const leaf = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(leafW, DOOR_H, POCKET), walnut);
    leaf.add(base);
    const insetW = leafW * 0.72;
    const insetH = DOOR_H * 0.8;
    const faceZ = -POCKET / 2 - 0.002;
    const inset = new THREE.Mesh(new THREE.PlaneGeometry(insetW, insetH), walnutPanel);
    inset.rotation.y = Math.PI;
    inset.position.set(0, 0, faceZ);
    leaf.add(inset);
    const t = 0.016;
    const mkEdge = (w: number, h: number, x: number, y: number) => {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(w, h), brass);
      e.rotation.y = Math.PI;
      e.position.set(x, y, faceZ - 0.002);
      leaf.add(e);
    };
    mkEdge(insetW, t, 0, insetH / 2);
    mkEdge(insetW, t, 0, -insetH / 2);
    mkEdge(t, insetH, -insetW / 2, 0);
    mkEdge(t, insetH, insetW / 2, 0);
    return leaf;
  };
  const doorL = buildDoorLeaf();
  const doorR = buildDoorLeaf();
  const leafY = FLOOR_Y + DOOR_H / 2;
  const leafZ = halfD + POCKET / 2;
  doorL.position.set(-DOOR_OPEN_W / 4, leafY, leafZ);
  doorR.position.set(DOOR_OPEN_W / 4, leafY, leafZ);
  root.add(doorL, doorR);
  const centerSeam = new THREE.Mesh(new THREE.BoxGeometry(0.022, DOOR_H, 0.02), brass);
  centerSeam.position.set(0, leafY, halfD - 0.012);
  root.add(centerSeam);
  const doorClosedX = DOOR_OPEN_W / 4;
  const doorOpenX = DOOR_OPEN_W / 2 + leafW / 2; // fully clear of the opening, in the pocket

  // Looking down +z, three.js puts -x on the viewer's RIGHT. The plaque, indicator and panel
  // are authored on the -x wall facing +x, then this group is turned 180 degrees about Y so
  // they land on the +x wall, which is the guest's LEFT. Their z values are therefore
  // negated (a world z of 0.9 is authored as -0.9).
  const sideItems = new THREE.Group();
  sideItems.rotation.y = Math.PI;
  root.add(sideItems);

  /* ----------------------------------------------------------- plaque */
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = 768;
  plaqueCanvas.height = 360;
  const pg = plaqueCanvas.getContext('2d')!;
  const plaqueGold = pg.createLinearGradient(0, 0, 768, 0);
  plaqueGold.addColorStop(0, '#8b6328');
  plaqueGold.addColorStop(0.3, '#efd58c');
  plaqueGold.addColorStop(0.65, '#a77a31');
  plaqueGold.addColorStop(1, '#d4ae59');
  pg.fillStyle = '#100a08';
  pg.fillRect(0, 0, 768, 360);
  pg.strokeStyle = plaqueGold;
  pg.lineWidth = 18;
  pg.strokeRect(15, 15, 738, 330);
  pg.lineWidth = 4;
  pg.strokeRect(48, 48, 672, 264);
  pg.textAlign = 'center';
  pg.textBaseline = 'middle';
  pg.fillStyle = plaqueGold;
  pg.font = "700 44px Georgia, 'Times New Roman', serif";
  pg.fillText('T H E', 384, 105);
  pg.font = "700 74px Georgia, 'Times New Roman', serif";
  pg.fillText('FORGOTTEN GUEST', 384, 186, 630);
  pg.fillRect(230, 242, 308, 3);
  pg.font = "italic 29px Georgia, 'Times New Roman', serif";
  pg.fillText('Some doors remember.', 384, 282);
  for (const [x, y] of [[48, 48], [720, 48], [48, 312], [720, 312]] as const) {
    pg.save();
    pg.translate(x, y);
    pg.rotate(Math.PI / 4);
    pg.fillRect(-10, -10, 20, 20);
    pg.restore();
  }
  const plaqueTexture = new THREE.CanvasTexture(plaqueCanvas);
  plaqueTexture.colorSpace = THREE.SRGBColorSpace;
  plaqueTexture.anisotropy = 8;
  const plaque = new THREE.Group();
  plaque.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.78), brass));
  const plaqueFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.34),
    new THREE.MeshBasicMaterial({ map: plaqueTexture, toneMapped: false }),
  );
  plaqueFace.rotation.y = Math.PI / 2;
  plaqueFace.position.x = 0.019;
  plaque.add(plaqueFace);
  plaque.position.set(-halfW + 0.016, FLOOR_Y + 2.18, 0.22);
  sideItems.add(plaque);

  /* ----------------------------------------------- physical floor panel */
  const panelGroup = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.12, 0.36), brass);
  panelGroup.add(plate);
  const plateInset = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 1.02, 0.29),
    new THREE.MeshStandardMaterial({ color: 0x160d08, roughness: 0.46, metalness: 0.12 }),
  );
  plateInset.position.x = 0.037;
  panelGroup.add(plateInset);

  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = 256;
  headerCanvas.height = 80;
  const hg = headerCanvas.getContext('2d')!;
  hg.fillStyle = '#130b07';
  hg.fillRect(0, 0, 256, 80);
  hg.strokeStyle = '#c89a4e';
  hg.lineWidth = 4;
  hg.strokeRect(3, 3, 250, 74);
  hg.fillStyle = '#e8cd89';
  hg.textAlign = 'center';
  hg.textBaseline = 'middle';
  hg.font = "700 23px Georgia, 'Times New Roman', serif";
  hg.fillText('SELECT FLOOR', 128, 42);
  const headerTex = new THREE.CanvasTexture(headerCanvas);
  headerTex.colorSpace = THREE.SRGBColorSpace;
  const panelHeader = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.075), new THREE.MeshBasicMaterial({ map: headerTex, toneMapped: false }));
  panelHeader.rotation.y = Math.PI / 2;
  panelHeader.position.set(0.048, 0.47, 0);
  panelGroup.add(panelHeader);

  const makeNumber = (n: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const enamel = g.createRadialGradient(45, 35, 8, 64, 64, 64);
    enamel.addColorStop(0, '#56412b');
    enamel.addColorStop(0.42, '#21140d');
    enamel.addColorStop(1, '#080504');
    g.fillStyle = enamel;
    g.beginPath();
    g.arc(64, 64, 61, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#d1a84f';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#f3dc9a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = "700 62px Georgia, 'Times New Roman', serif";
    g.fillText(String(n), 64, 67);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  const buttonGroups: THREE.Group[] = [];
  const buttonBodies: THREE.Mesh[] = [];
  const lampMats: THREE.MeshStandardMaterial[] = [];
  const buttonMats: THREE.MeshStandardMaterial[] = [];
  for (const [i, floor] of [4, 3, 2, 1].entries()) {
    const y = 0.29 - i * 0.2;
    const assembly = new THREE.Group();
    assembly.position.set(0.053, y, 0.02);
    assembly.userData.floor = floor;

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xb98939, roughness: 0.28, metalness: 0.58, emissive: 0x3a2105, emissiveIntensity: 0.38 });
    buttonMats[floor] = bodyMat;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.069, 0.075, 0.042, 32), bodyMat);
    body.rotation.z = Math.PI / 2;
    body.userData.floor = floor;
    assembly.add(body);
    buttonBodies[floor] = body;

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.057, 32),
      new THREE.MeshBasicMaterial({ map: makeNumber(floor), toneMapped: false }),
    );
    face.rotation.y = Math.PI / 2;
    face.position.x = 0.024;
    face.userData.floor = floor;
    assembly.add(face);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.079, 0.008, 10, 32), brass);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = -0.003;
    ring.userData.floor = floor;
    assembly.add(ring);

    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x3a2410,
      roughness: 0.32,
      metalness: 0.2,
      emissive: 0x5a2c06,
      emissiveIntensity: 0.12,
    });
    lampMats[floor] = lampMat;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), lampMat);
    lamp.position.set(0.042, 0, -0.115);
    lamp.userData.floor = floor;
    assembly.add(lamp);

    buttonGroups[floor] = assembly;
    panelGroup.add(assembly);
  }

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 1.2),
    new THREE.MeshBasicMaterial({
      map: makeGlowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
      toneMapped: false,
    }),
  );
  halo.rotation.y = Math.PI / 2;
  halo.position.x = 0.04;
  panelGroup.add(halo);
  const pick = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.46), new THREE.MeshBasicMaterial({ visible: false }));
  pick.position.x = 0.04;
  panelGroup.add(pick);
  panelGroup.position.set(-halfW + 0.016, FLOOR_Y + 1.28, -0.87);
  sideItems.add(panelGroup);

  /* ------------------------------------------------------------- lighting */
  const ceilingLight = new THREE.PointLight(0xffd9a0, 5, 7, 2);
  ceilingLight.position.set(0, FLOOR_Y + CAR_H - 0.25, 0);
  root.add(ceilingLight);
  const fillLight = new THREE.PointLight(0xffc27a, 1.6, 5, 2);
  fillLight.position.set(0, FLOOR_Y + 1.6, -0.4);
  root.add(fillLight);
  root.add(new THREE.HemisphereLight(0x8a6a48, 0x20120a, 0.8));

  /* ------------------------------------------------------------- update */
  let activeFloor: number | null = null;
  let glowOn = false;
  let glowT = 0;
  const haloMat = halo.material as THREE.MeshBasicMaterial;

  return {
    group: root,
    cameraRestZ: -halfD * 0.88,
    doorPlaneZ: halfD,
    landingWallZ: halfD + POCKET,
    doorOpeningW: DOOR_OPEN_W,
    doorOpeningH: DOOR_H,
    panel: panelGroup,
    panelLookAt: new THREE.Vector3(halfW, FLOOR_Y + 1.38, 0.87),
    update(dt: number) {
      glowT += dt;
      haloMat.opacity = glowOn ? 0.18 + 0.12 * Math.sin(glowT * 3) : 0;
      ceilingLight.intensity = 5 + Math.sin(glowT * 0.73) * 0.06;
    },
    setPanelGlow(on: boolean) {
      glowOn = on;
    },
    pressFloor(floor: number) {
      const button = buttonGroups[floor];
      if (!button) return;
      this.setActiveFloor(floor);
      gsap.killTweensOf(button.position);
      button.position.x = 0.026;
      gsap.to(button.position, {
        x: 0.053,
        duration: 0.13,
        delay: 0.08,
        ease: 'back.out(2.2)',
      });
    },
    setHover(floor: number | null) {
      for (const n of [1, 2, 3, 4]) {
        const body = buttonBodies[n];
        gsap.to(body.scale, { x: n === floor ? 1.08 : 1, y: n === floor ? 1.08 : 1, z: n === floor ? 1.08 : 1, duration: 0.15, overwrite: true });
        buttonMats[n].emissiveIntensity = n === floor || n === activeFloor ? 0.75 : 0.38;
      }
    },
    setDoorOpen(t: number) {
      const x = THREE.MathUtils.lerp(doorClosedX, doorOpenX, THREE.MathUtils.clamp(t, 0, 1));
      doorL.position.x = -x;
      doorR.position.x = x;
      centerSeam.visible = t < 0.02;
    },
    setActiveFloor(floor: number | null) {
      if (floor === activeFloor) return;
      activeFloor = floor;
      for (const n of [1, 2, 3, 4]) {
        const selected = n === floor;
        const lamp = lampMats[n];
        lamp.color.setHex(selected ? 0xffd184 : 0x3a2410);
        lamp.emissive.setHex(selected ? 0xff8a18 : 0x5a2c06);
        lamp.emissiveIntensity = selected ? 3.6 : 0.12;
        buttonMats[n].emissiveIntensity = selected ? 0.75 : 0.38;
      }
    },
  };
}
