import * as THREE from 'three';
import type { FloorNo } from '../data/floors';
import { box, mats } from './decor';

interface FloorScene {
  group: THREE.Group;
  decay: THREE.MeshBasicMaterial[];
  transform: (amount: number) => void;
  update: (dt: number, transformed: number) => void;
}

export interface FloorDressing {
  readonly group: THREE.Group;
  show(floor: FloorNo): void;
  setTransform(amount: number): void;
  update(dt: number): void;
  meshCount(floor: FloorNo): number;
}

const wallX = 2.185;
const darkWood = mats.wood(0x29150e);
const agedWood = mats.wood(0x55321e);
const dullBrass = new THREE.MeshStandardMaterial({ color: 0x8e6b32, roughness: 0.48, metalness: 0.38 });
const paper = new THREE.MeshStandardMaterial({ color: 0xc9b98f, roughness: 0.95 });
const oldPaper = new THREE.MeshStandardMaterial({ color: 0x8f7852, roughness: 1 });
const black = new THREE.MeshStandardMaterial({ color: 0x100d0c, roughness: 0.9 });

const canvasTexture = (draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 384, h = 512) => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  draw(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

const addSide = (parent: THREE.Group, object: THREE.Object3D, side: -1 | 1, y: number, z: number, inset = 0.025) => {
  object.position.set(side * (wallX - inset), y, z);
  object.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
  parent.add(object);
  return object;
};

const addFrame = (
  parent: THREE.Group,
  side: -1 | 1,
  z: number,
  y: number,
  w: number,
  h: number,
  texture: THREE.Texture,
  frameMat: THREE.Material = dullBrass,
) => {
  const group = new THREE.Group();
  const image = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  image.position.z = 0.015;
  group.add(image);
  group.add(box(w + 0.12, 0.055, 0.055, frameMat, 0, h / 2 + 0.04, 0));
  group.add(box(w + 0.12, 0.055, 0.055, frameMat, 0, -h / 2 - 0.04, 0));
  group.add(box(0.055, h + 0.16, 0.055, frameMat, -w / 2 - 0.04, 0, 0));
  group.add(box(0.055, h + 0.16, 0.055, frameMat, w / 2 + 0.04, 0, 0));
  addSide(parent, group, side, y, z, 0.035);
  return group;
};

const documentTexture = (heading: string, lines: string[], seed: number) => canvasTexture((g, w, h) => {
  g.fillStyle = '#c8b78c';
  g.fillRect(0, 0, w, h);
  let n = seed;
  const random = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(70,45,25,${0.02 + random() * 0.06})`;
    g.beginPath();
    g.arc(random() * w, random() * h, 3 + random() * 18, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#302014';
  g.textAlign = 'center';
  g.font = '700 30px Georgia, serif';
  g.fillText(heading, w / 2, 70);
  g.fillRect(54, 92, w - 108, 2);
  g.textAlign = 'left';
  g.font = '19px Georgia, serif';
  lines.forEach((line, i) => g.fillText(line, 52, 142 + i * 42));
  g.strokeStyle = '#65492a';
  g.lineWidth = 3;
  g.strokeRect(18, 18, w - 36, h - 36);
});

const photographTexture = (kind: 'guest' | 'empty' | 'blueprint') => canvasTexture((g, w, h) => {
  if (kind === 'blueprint') {
    g.fillStyle = '#243d58';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9fc2cf';
    g.lineWidth = 3;
    for (let x = 35; x < w; x += 55) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 35; y < h; y += 55) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeRect(70, 90, 240, 330);
    g.beginPath(); g.moveTo(70, 250); g.lineTo(310, 140); g.lineTo(310, 420); g.stroke();
    return;
  }
  g.fillStyle = kind === 'empty' ? '#17171a' : '#49433a';
  g.fillRect(0, 0, w, h);
  const vignette = g.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.5, w * 0.65);
  vignette.addColorStop(0, kind === 'empty' ? '#707477' : '#a29578');
  vignette.addColorStop(1, '#0b0a0a');
  g.fillStyle = vignette;
  g.fillRect(0, 0, w, h);
  if (kind === 'guest') {
    g.fillStyle = '#22201d';
    g.beginPath(); g.arc(w / 2, 170, 48, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(w / 2, 330, 92, 145, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(230,220,195,.7)';
    g.beginPath(); g.arc(w / 2 - 17, 165, 3, 0, Math.PI * 2); g.arc(w / 2 + 17, 165, 3, 0, Math.PI * 2); g.fill();
  }
});

const damagePlane = (side: -1 | 1, z: number, y: number, w: number, h: number, seed: number) => {
  const texture = canvasTexture((g, W, H) => {
    let n = seed;
    const random = () => ((n = (n * 48271) % 2147483647) / 2147483647);
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = random() * W;
      const yy = random() * H;
      const radius = 18 + random() * 75;
      const age = g.createRadialGradient(x, yy, 0, x, yy, radius);
      age.addColorStop(0, `rgba(20,14,10,${0.28 + random() * 0.35})`);
      age.addColorStop(1, 'rgba(20,14,10,0)');
      g.fillStyle = age;
      g.fillRect(x - radius, yy - radius, radius * 2, radius * 2);
    }
    g.strokeStyle = 'rgba(24,15,12,.65)';
    for (let i = 0; i < 7; i++) {
      let x = random() * W; let yy = random() * H;
      g.beginPath(); g.moveTo(x, yy);
      for (let j = 0; j < 6; j++) { x += (random() - 0.5) * 45; yy += 20 + random() * 40; g.lineTo(x, yy); }
      g.stroke();
    }
  });
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
  mesh.position.set(side * (wallX - 0.048), y, z);
  return { mesh, material };
};

const cobweb = (side: -1 | 1, z: number, y: number) => {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI / 2) * (i / 7);
    points.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, Math.cos(angle) * 0.48, Math.sin(angle) * 0.48));
  }
  for (const radius of [0.16, 0.3, 0.44]) {
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI / 2) * (i / 7); const b = (Math.PI / 2) * ((i + 1) / 7);
      points.push(new THREE.Vector3(0, Math.cos(a) * radius, Math.sin(a) * radius), new THREE.Vector3(0, Math.cos(b) * radius, Math.sin(b) * radius));
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x8f8a7c, transparent: true, opacity: 0.22 }));
  line.position.set(side * (wallX - 0.07), y, z);
  line.rotation.y = side === 1 ? 0 : Math.PI;
  return line;
};

function archive(): FloorScene {
  const group = new THREE.Group();
  const decay: THREE.MeshBasicMaterial[] = [];
  const cabinetMat = mats.wood(0x3c2114);
  // A deliberate run of catalogues makes the first floor read as storage, not a generic corridor.
  for (const [side, z] of [[-1, 5.2], [1, 1.3], [-1, -5.2]] as const) {
    const cabinet = new THREE.Group();
    cabinet.add(box(0.42, 1.42, 1.25, cabinetMat, 0, 0.71, 0));
    for (let row = 0; row < 5; row++) for (let col = 0; col < 2; col++) {
      cabinet.add(box(0.035, 0.19, 0.5, agedWood, side * 0.225, 0.22 + row * 0.235, (col - 0.5) * 0.58));
      cabinet.add(box(0.012, 0.035, 0.12, dullBrass, side * 0.248, 0.24 + row * 0.235, (col - 0.5) * 0.58));
    }
    cabinet.position.set(side * 1.9, 0, z);
    group.add(cabinet);
  }
  addFrame(group, 1, 4.4, 2.05, 0.62, 0.82, documentTexture('RECEIVED', ['Name:', 'Date:', 'Return:'], 31), agedWood);
  addFrame(group, -1, 1.4, 2.18, 0.54, 0.72, photographTexture('guest'), dullBrass);
  addFrame(group, 1, -4.6, 2.0, 0.62, 0.82, documentTexture('REGISTRY', ['Room 112', 'Room 209', 'Room 401'], 53), agedWood);
  // Registry desk and open ledger near the focal end.
  const desk = new THREE.Group();
  desk.add(box(1.25, 0.09, 0.62, darkWood, 0, 0.82, 0));
  desk.add(box(0.09, 0.82, 0.52, darkWood, -0.5, 0.41, 0));
  desk.add(box(0.09, 0.82, 0.52, darkWood, 0.5, 0.41, 0));
  const ledger = box(0.68, 0.025, 0.44, paper, 0, 0.89, 0);
  ledger.rotation.y = 0.12;
  desk.add(ledger);
  desk.position.set(0.75, 0, -6.85);
  group.add(desk);
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.23, 24), new THREE.MeshBasicMaterial({ color: 0xd7c69d, toneMapped: false }));
  addSide(group, clockFace, -1, 2.45, -6.0);
  const hand = box(0.018, 0.18, 0.012, black, 0, 0.07, 0.014);
  clockFace.add(hand);
  for (const [side, z, seed] of [[1, 5.9, 101], [-1, -1.8, 102]] as const) {
    const d = damagePlane(side, z, 1.82, 1.7, 1.3, seed); group.add(d.mesh); decay.push(d.material);
  }
  group.add(cobweb(1, -6.2, 2.7));
  let clock = 0;
  return {
    group, decay,
    transform: (amount) => decay.forEach((m) => (m.opacity = amount * 0.85)),
    update: (dt, amount) => { if (amount < 0.55) { clock += dt; hand.rotation.z = -clock * 0.12; } },
  };
}

function forgotten(): FloorScene {
  const group = new THREE.Group();
  const decay: THREE.MeshBasicMaterial[] = [];
  const fadedFrame = mats.wood(0x49352e);
  addFrame(group, -1, 5.2, 2.12, 0.58, 0.78, photographTexture('guest'), fadedFrame);
  addFrame(group, 1, 4.5, 2.08, 0.58, 0.78, photographTexture('empty'), dullBrass);
  addFrame(group, -1, -4.6, 2.05, 0.68, 0.88, photographTexture('guest'), fadedFrame);
  // Nameplate wall: present but too old to read from the elevator.
  for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
    const plate = box(0.025, 0.09, 0.31, dullBrass, 0, 0, 0);
    plate.position.set(wallX - 0.04, 1.45 + row * 0.18, -1.2 + col * 0.38);
    group.add(plate);
  }
  // Abandoned suitcase and telephone occupy separate sight lines.
  const suitcase = new THREE.Group();
  suitcase.add(box(0.72, 0.48, 0.25, agedWood, 0, 0.24, 0));
  suitcase.add(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 20, Math.PI), dullBrass));
  suitcase.children[1].position.set(0, 0.54, 0);
  suitcase.position.set(-1.55, 0, -6.4);
  group.add(suitcase);
  const phone = new THREE.Group();
  phone.add(box(0.42, 0.16, 0.28, black, 0, 0.08, 0));
  const receiver = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 4, 8), black);
  receiver.rotation.z = Math.PI / 2;
  receiver.position.y = 0.21;
  phone.add(receiver);
  phone.position.set(1.55, 0.83, -6.7);
  group.add(phone);
  // Mirror with a very faint figure layer; transformation controls its visibility.
  const mirror = new THREE.Group();
  mirror.add(box(0.04, 1.22, 0.74, fadedFrame, 0, 0, 0));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.1), new THREE.MeshBasicMaterial({ color: 0x334048, transparent: true, opacity: 0.58, toneMapped: false }));
  glass.rotation.y = Math.PI / 2; glass.position.x = 0.025; mirror.add(glass);
  const reflectionMat = new THREE.MeshBasicMaterial({ color: 0xb8c4c4, transparent: true, opacity: 0, depthWrite: false });
  const reflection = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.6, 5, 10), reflectionMat);
  reflection.rotation.z = Math.PI / 2; reflection.position.x = 0.045; mirror.add(reflection);
  mirror.position.set(-wallX + 0.04, 1.85, -1.15);
  group.add(mirror);
  for (const [side, z, seed] of [[1, 5.5, 211], [-1, 0.8, 212], [1, -5.2, 213]] as const) {
    const d = damagePlane(side, z, 1.78, 1.8, 1.35, seed); group.add(d.mesh); decay.push(d.material);
  }
  group.add(cobweb(-1, 6.6, 2.7));
  return {
    group, decay,
    transform: (amount) => { decay.forEach((m) => (m.opacity = amount * 0.92)); reflectionMat.opacity = Math.max(0, amount - 0.62) * 0.38; },
    update: () => undefined,
  };
}

function unfinished(): FloorScene {
  const group = new THREE.Group();
  const decay: THREE.MeshBasicMaterial[] = [];
  // Exposed lath panels replace sections of wallpaper.
  for (const [side, z] of [[-1, 5.3], [1, 1.0], [-1, -4.8]] as const) {
    const backing = box(0.025, 1.65, 1.35, new THREE.MeshStandardMaterial({ color: 0x2b1c16, roughness: 1 }), side * (wallX - 0.04), 1.68, z);
    group.add(backing);
    for (let i = -3; i <= 3; i++) group.add(box(0.035, 0.055, 1.24, agedWood, side * (wallX - 0.07), 1.68 + i * 0.205, z));
  }
  addFrame(group, 1, 5.2, 2.05, 0.68, 0.9, photographTexture('blueprint'), agedWood);
  addFrame(group, -1, 0.1, 2.08, 0.68, 0.9, documentTexture('NOTES', ['begin again', 'measure twice', 'leave unfinished'], 91), agedWood);
  // Drafting table with a tilted plan and loose rolls.
  const desk = new THREE.Group();
  const top = box(1.25, 0.07, 0.72, agedWood, 0, 0.9, 0); top.rotation.x = -0.22; desk.add(top);
  desk.add(box(1.04, 0.014, 0.58, new THREE.MeshStandardMaterial({ color: 0x294862, roughness: 0.92 }), 0, 0.94, 0));
  for (const x of [-0.48, 0.48]) desk.add(box(0.06, 0.9, 0.06, agedWood, x, 0.45, 0));
  desk.position.set(0.65, 0, -6.6); group.add(desk);
  for (let i = 0; i < 5; i++) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.78, 8), oldPaper);
    roll.rotation.z = Math.PI / 2 + (i - 2) * 0.08;
    roll.position.set(-1.55, 0.18 + i * 0.06, -6.65 + (i % 2) * 0.1);
    group.add(roll);
  }
  // Scaffold and ladder make this floor architecturally unfinished.
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5c5a54, roughness: 0.55, metalness: 0.55 });
  for (const x of [-1.72, -0.82]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.7, 8), pipeMat); pipe.position.set(x, 1.35, 2.0); group.add(pipe);
  }
  group.add(box(1.05, 0.07, 0.55, agedWood, -1.27, 1.55, 2.0));
  const ladder = new THREE.Group();
  ladder.add(box(0.06, 2.35, 0.06, agedWood, -0.28, 1.18, 0));
  ladder.add(box(0.06, 2.35, 0.06, agedWood, 0.28, 1.18, 0));
  for (let y = 0.25; y < 2.25; y += 0.32) ladder.add(box(0.62, 0.045, 0.045, agedWood, 0, y, 0));
  ladder.rotation.z = -0.08; ladder.position.set(1.52, 0, -3.8); group.add(ladder);
  for (const [side, z, seed] of [[1, 4.0, 321], [-1, -1.9, 322]] as const) {
    const d = damagePlane(side, z, 1.8, 1.6, 1.3, seed); group.add(d.mesh); decay.push(d.material);
  }
  return {
    group, decay,
    transform: (amount) => decay.forEach((m) => (m.opacity = amount * 0.72)),
    update: () => undefined,
  };
}

function departed(): FloorScene {
  const group = new THREE.Group();
  const decay: THREE.MeshBasicMaterial[] = [];
  // Empty frames and draped portraits leave absence as the dominant object.
  for (const [side, z, w, h] of [[-1, 5.1, .62, .82], [1, 3.8, .52, .7], [-1, -4.7, .72, .92]] as const) {
    const frame = new THREE.Group();
    frame.add(box(w + .12, .055, .055, black, 0, h / 2, 0)); frame.add(box(w + .12, .055, .055, black, 0, -h / 2, 0));
    frame.add(box(.055, h, .055, black, -w / 2, 0, 0)); frame.add(box(.055, h, .055, black, w / 2, 0, 0));
    addSide(group, frame, side, 2.05, z);
  }
  // Left luggage forms a restrained cluster rather than lining the corridor.
  for (const [x, y, z, w, h] of [[-1.55, .25, -6.6, .75, .5], [-.95, .18, -6.8, .58, .36], [1.45, .31, -6.5, .64, .62]] as const) {
    group.add(box(w, h, .3, mats.wood(0x30252a), x, y, z));
    group.add(box(.04, h + .02, .32, dullBrass, x - w * .28, y, z));
    group.add(box(.04, h + .02, .32, dullBrass, x + w * .28, y, z));
  }
  // Weathered letters appear to have been placed at the far end for collection.
  for (let i = 0; i < 9; i++) {
    const letter = box(0.24, 0.012, 0.17, i % 3 ? oldPaper : paper, -0.52 + (i % 4) * 0.29, 0.045 + Math.floor(i / 4) * 0.014, -6.35 - Math.floor(i / 4) * 0.2);
    letter.rotation.y = (i - 4) * 0.07;
    group.add(letter);
  }
  // A distant cold opening is a focal point, not a navigable door.
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x8ca4b8, transparent: true, opacity: 0.28, toneMapped: false, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.0), glowMat);
  glow.position.set(0, 1.38, -7.88);
  group.add(glow);
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x27232c, roughness: 0.96 });
  group.add(box(0.34, 2.2, 0.1, curtainMat, -0.72, 1.38, -7.72));
  group.add(box(0.34, 2.2, 0.1, curtainMat, 0.72, 1.38, -7.72));
  for (const [side, z, seed] of [[1, 5.3, 411], [-1, 0.6, 412], [1, -4.4, 413]] as const) {
    const d = damagePlane(side, z, 1.78, 1.7, 1.35, seed); group.add(d.mesh); decay.push(d.material);
  }
  group.add(cobweb(1, -6.4, 2.7));
  return {
    group, decay,
    transform: (amount) => { decay.forEach((m) => (m.opacity = amount * 0.88)); glowMat.opacity = THREE.MathUtils.lerp(0.28, 0.72, amount); },
    update: () => undefined,
  };
}

export function createFloorDressing(): FloorDressing {
  const root = new THREE.Group();
  const scenes = new Map<FloorNo, FloorScene>();
  const builders: Record<FloorNo, () => FloorScene> = { 1: archive, 2: forgotten, 3: unfinished, 4: departed };
  let active: FloorNo | null = null;
  let transformed = 0;

  const scene = (floor: FloorNo) => {
    let result = scenes.get(floor);
    if (!result) {
      result = builders[floor]();
      result.group.visible = false;
      scenes.set(floor, result);
      root.add(result.group);
    }
    return result;
  };

  return {
    group: root,
    show(floor: FloorNo) {
      active = floor;
      for (const [number, value] of scenes) value.group.visible = number === floor;
      scene(floor).group.visible = true;
      this.setTransform(0);
    },
    setTransform(amount: number) {
      transformed = THREE.MathUtils.clamp(amount, 0, 1);
      if (active) scene(active).transform(transformed);
    },
    update(dt: number) {
      if (active) scene(active).update(dt, transformed);
    },
    meshCount(floor: FloorNo) {
      let count = 0;
      scene(floor).group.traverse((object) => { if ((object as THREE.Mesh).isMesh) count++; });
      return count;
    },
  };
}
