import * as THREE from 'three';

/**
 * Shared vintage-hotel dressing used by the reception, the elevator lobby and
 * the corridor, so all three read as one building: grained walnut, aged brass,
 * burgundy damask wallpaper, patterned carpet, gilt-framed portraits and
 * lily-shaped frosted wall lamps. Everything is procedural (canvas textures,
 * primitives, lathes) and geometry/material instances are cached so repeated
 * pieces cost almost nothing.
 */

const cache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function rngSeed(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function tile(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* ---------------------------------------------------------------- textures */

/** Neutral light damask on a mid-tone ground; tint with material.color. */
export function wallpaperTexture(): THREE.CanvasTexture {
  return memo('wallpaper', () => {
    const { c, g } = canvas(256, 256);
    const r = rngSeed(7);
    g.fillStyle = '#9a8e88';
    g.fillRect(0, 0, 256, 256);
    // Soft vertical stripes.
    for (let x = 0; x < 256; x += 32) {
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(x, 0, 14, 256);
    }
    // Damask lozenge with a small fleur at each half-drop.
    const motif = (cx: number, cy: number) => {
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.moveTo(cx, cy - 46);
      g.quadraticCurveTo(cx + 30, cy - 14, cx + 22, cy);
      g.quadraticCurveTo(cx + 30, cy + 14, cx, cy + 46);
      g.quadraticCurveTo(cx - 30, cy + 14, cx - 22, cy);
      g.quadraticCurveTo(cx - 30, cy - 14, cx, cy - 46);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.20)';
      g.beginPath();
      g.arc(cx, cy, 7, 0, Math.PI * 2);
      g.fill();
      g.fillRect(cx - 1.5, cy - 30, 3, 60);
    };
    for (const [x, y] of [[64, 64], [192, 64], [0, 192], [128, 192], [256, 192]] as const) motif(x, y);
    motif(64, 320);
    motif(192, 320);
    // Age: tide marks and speckle.
    for (let i = 0; i < 40; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const rad = 12 + r() * 36;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(30,18,10,${0.08 + r() * 0.1})`);
      gr.addColorStop(1, 'rgba(30,18,10,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    return tile(c);
  });
}

export function woodTexture(): THREE.CanvasTexture {
  return memo('wood', () => {
    const { c, g } = canvas(256, 256);
    const r = rngSeed(1337);
    g.fillStyle = '#7a5236';
    g.fillRect(0, 0, 256, 256);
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
    return tile(c);
  });
}

/** Burgundy carpet with a gold border and a lozenge repeat. Tile along v (length); border is across u. */
export function carpetTexture(): THREE.CanvasTexture {
  return memo('carpet', () => {
    const { c, g } = canvas(256, 256);
    const r = rngSeed(99);
    g.fillStyle = '#6a1522';
    g.fillRect(0, 0, 256, 256);
    // Border bands (u direction).
    g.fillStyle = '#b8903c';
    g.fillRect(8, 0, 6, 256);
    g.fillRect(242, 0, 6, 256);
    g.fillStyle = '#3a0a12';
    g.fillRect(18, 0, 14, 256);
    g.fillRect(224, 0, 14, 256);
    g.fillStyle = '#b8903c';
    g.fillRect(34, 0, 2, 256);
    g.fillRect(220, 0, 2, 256);
    // Central lozenges.
    for (let y = 0; y < 256; y += 128) {
      g.fillStyle = '#8c2234';
      g.beginPath();
      g.moveTo(128, y + 8);
      g.lineTo(196, y + 64);
      g.lineTo(128, y + 120);
      g.lineTo(60, y + 64);
      g.closePath();
      g.fill();
      g.strokeStyle = '#c9a24a';
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = '#c9a24a';
      g.beginPath();
      g.arc(128, y + 64, 9, 0, Math.PI * 2);
      g.fill();
    }
    // Wear.
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(0,0,0,${r() * 0.12})`;
      g.fillRect(r() * 256, r() * 256, 2, 2);
    }
    return tile(c);
  });
}

/* --------------------------------------------------------------- materials */

export const mats = {
  wallpaper(color = 0xffffff): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ map: wallpaperTexture(), color, roughness: 0.9 });
  },
  wood(color = 0x9a6a48, roughness = 0.5): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ map: woodTexture(), color, roughness });
  },
  get brass(): THREE.MeshStandardMaterial {
    return memo('brass', () => new THREE.MeshStandardMaterial({ color: 0xc89a4e, roughness: 0.35, metalness: 0.45, emissive: 0x4a2c08, emissiveIntensity: 0.6 }));
  },
  get gilt(): THREE.MeshStandardMaterial {
    return memo('gilt', () => new THREE.MeshStandardMaterial({ color: 0xcfa24a, roughness: 0.4, metalness: 0.4, emissive: 0x4a3008, emissiveIntensity: 0.5 }));
  },
  get darkWood(): THREE.MeshStandardMaterial {
    return memo('darkWood', () => new THREE.MeshStandardMaterial({ map: woodTexture(), color: 0x5a3822, roughness: 0.55 }));
  },
  get velvet(): THREE.MeshStandardMaterial {
    return memo('velvet', () => new THREE.MeshStandardMaterial({ color: 0x5a1824, roughness: 0.95 }));
  },
};

/* ------------------------------------------------------------- primitives */

/** Plane whose UVs are scaled so a texture tiles every `tileM` metres (no stretching on any size). */
export function tiledPlane(w: number, h: number, tileM: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tileM), uv.getY(i) * (h / tileM));
  return g;
}

export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/* ------------------------------------------------------------- paintings */

function paintingTexture(kind: 'man' | 'woman' | 'landscape', seed: number): THREE.CanvasTexture {
  return memo(`painting-${kind}-${seed}`, () => {
    const { c, g } = canvas(128, kind === 'landscape' ? 96 : 160);
    const r = rngSeed(seed);
    const w = c.width;
    const h = c.height;
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a2118');
    bg.addColorStop(1, '#0e0a07');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    if (kind === 'landscape') {
      const sky = g.createLinearGradient(0, 0, 0, h * 0.6);
      sky.addColorStop(0, '#5a4a3a');
      sky.addColorStop(1, '#a9895a');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h * 0.62);
      g.fillStyle = '#1c1812';
      g.beginPath();
      g.moveTo(0, h * 0.62);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.55 - Math.sin(x * 0.07 + seed) * 8 - r() * 6);
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.fill();
    } else {
      // Shoulders, neck, head: a dim period portrait that stays slightly wrong
      // (no eyes, pale smear for a face).
      g.fillStyle = kind === 'woman' ? '#3a1a22' : '#16120e';
      g.beginPath();
      g.ellipse(w / 2, h + 8, w * 0.46, h * 0.36, 0, Math.PI, 0);
      g.fill();
      g.fillStyle = '#b79a7c';
      g.fillRect(w / 2 - 7, h * 0.52, 14, 18);
      if (kind === 'woman') {
        g.fillStyle = '#1b0f0b';
        g.beginPath();
        g.ellipse(w / 2, h * 0.38, 30, 38, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#c3a98c';
      g.beginPath();
      g.ellipse(w / 2, h * 0.4, 20, 26, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(30,16,8,0.45)';
      g.beginPath();
      g.ellipse(w / 2 + 6, h * 0.42, 14, 22, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Craquelure + varnish darkening.
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      let x = r() * w;
      let y = r() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (r() - 0.5) * 30;
        y += (r() - 0.5) * 30;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const vg = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** Gilt-framed painting facing +z, origin at its centre on the wall plane. */
export function createPainting(w: number, h: number, kind: 'man' | 'woman' | 'landscape', seed = 3): THREE.Group {
  const g = new THREE.Group();
  const f = 0.07;
  const frameMat = mats.gilt;
  g.add(box(w + f * 2, f, 0.05, frameMat, 0, h / 2 + f / 2, 0.025));
  g.add(box(w + f * 2, f, 0.05, frameMat, 0, -h / 2 - f / 2, 0.025));
  g.add(box(f, h, 0.05, frameMat, -w / 2 - f / 2, 0, 0.025));
  g.add(box(f, h, 0.05, frameMat, w / 2 + f / 2, 0, 0.025));
  const canvasMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: paintingTexture(kind, seed), roughness: 0.7 }),
  );
  canvasMesh.position.z = 0.02;
  g.add(canvasMesh);
  return g;
}

/* ---------------------------------------------------------------- sconce */

/** Lily-shaped frosted wall lamp on a brass plate and arm, projecting toward +z. Emissive only (no light; callers place lights). */
export function sharedShadeMaterial(): THREE.MeshStandardMaterial {
  return memo('shade', () =>
    new THREE.MeshStandardMaterial({
      color: 0xffe9c4,
      emissive: 0xffb060,
      emissiveIntensity: 1.3,
      roughness: 0.3,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
  );
}

export function createWallLamp(scale = 1): THREE.Group {
  const lilyGeo = memo('lilyGeo', () =>
    new THREE.LatheGeometry(
      [[0.012, 0], [0.022, 0.02], [0.04, 0.05], [0.052, 0.09], [0.05, 0.125], [0.04, 0.15], [0.046, 0.175], [0.06, 0.195]].map(
        ([x, y]) => new THREE.Vector2(x, y),
      ),
      20,
    ),
  );
  const bulbMat = memo('bulbMat', () => new THREE.MeshBasicMaterial({ color: 0xfff4d6, toneMapped: false }));
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.016, 20), mats.brass);
  plate.rotation.x = Math.PI / 2;
  plate.position.z = 0.008;
  g.add(plate);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.09, 8), mats.brass);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.06;
  g.add(arm);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.018, 0.03, 14), mats.brass);
  cup.position.set(0, -0.015, 0.105);
  g.add(cup);
  const shade = new THREE.Mesh(lilyGeo, sharedShadeMaterial());
  shade.position.set(0, 0, 0.105);
  g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), bulbMat);
  bulb.position.set(0, 0.05, 0.105);
  g.add(bulb);
  g.scale.setScalar(scale);
  return g;
}

/* ------------------------------------------------------------- furniture */

/** Wing armchair in burgundy velvet with walnut legs; faces +z. Origin on the floor. */
export function createArmchair(): THREE.Group {
  const g = new THREE.Group();
  const seat = box(0.62, 0.16, 0.58, mats.velvet, 0, 0.42, 0);
  const back = box(0.62, 0.62, 0.12, mats.velvet, 0, 0.78, -0.26);
  const armL = box(0.1, 0.3, 0.52, mats.velvet, -0.36, 0.55, 0);
  const armR = box(0.1, 0.3, 0.52, mats.velvet, 0.36, 0.55, 0);
  g.add(seat, back, armL, armR);
  g.add(box(0.66, 0.05, 0.14, mats.darkWood, 0, 1.12, -0.26)); // carved crest rail
  for (const [lx, lz] of [[-0.3, -0.24], [0.3, -0.24], [-0.3, 0.24], [0.3, 0.24]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.34, 8), mats.darkWood);
    leg.position.set(lx, 0.17, lz);
    g.add(leg);
  }
  return g;
}

/** Small round pedestal table with a brass-edged top. Origin on the floor. */
export function createRoundTable(radius = 0.32, height = 0.62): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.035, 24), mats.darkWood);
  top.position.y = height;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.008, 6, 24), mats.brass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = height + 0.018;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, height, 10), mats.darkWood);
  stem.position.y = height / 2;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.04, 16), mats.darkWood);
  foot.position.y = 0.02;
  g.add(top, rim, stem, foot);
  return g;
}

/** Console cabinet with two panelled doors and brass pulls; back against the wall (-z), faces +z. Origin on the floor. */
export function createCabinet(w = 1.3, h = 0.95, d = 0.42): THREE.Group {
  const g = new THREE.Group();
  g.add(box(w, h, d, mats.darkWood, 0, h / 2 + 0.06, 0));
  g.add(box(w + 0.08, 0.05, d + 0.06, mats.wood(0x6a4630), 0, h + 0.085, 0));
  g.add(box(w - 0.04, 0.06, d - 0.04, mats.darkWood, 0, 0.03, 0));
  for (const s of [-1, 1]) {
    const door = box(w / 2 - 0.1, h - 0.22, 0.012, mats.wood(0x7a4c2e), s * (w / 4), h / 2 + 0.06, d / 2 + 0.004);
    g.add(door);
    const frameT = 0.012;
    const dw = w / 2 - 0.1;
    const dh = h - 0.22;
    g.add(box(dw, frameT, 0.016, mats.brass, s * (w / 4), h / 2 + 0.06 + dh / 2, d / 2 + 0.008));
    g.add(box(dw, frameT, 0.016, mats.brass, s * (w / 4), h / 2 + 0.06 - dh / 2, d / 2 + 0.008));
    g.add(box(frameT, dh, 0.016, mats.brass, s * (w / 4) - dw / 2, h / 2 + 0.06, d / 2 + 0.008));
    g.add(box(frameT, dh, 0.016, mats.brass, s * (w / 4) + dw / 2, h / 2 + 0.06, d / 2 + 0.008));
    const pull = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mats.brass);
    pull.position.set(s * 0.06, h / 2 + 0.06, d / 2 + 0.03);
    g.add(pull);
  }
  return g;
}

/** Brass-based table lamp with a lit shade. */
export function createTableLamp(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.LatheGeometry([[0.07, 0], [0.075, 0.015], [0.03, 0.04], [0.025, 0.16], [0.045, 0.17]].map(([x, y]) => new THREE.Vector2(x, y)), 14),
    mats.brass,
  );
  const shade = new THREE.Mesh(
    new THREE.LatheGeometry([[0.09, 0], [0.125, 0.03], [0.14, 0.17], [0.15, 0.19]].map(([x, y]) => new THREE.Vector2(x, y)), 16),
    sharedShadeMaterial(),
  );
  shade.position.y = 0.17;
  g.add(base, shade);
  return g;
}

/* ----------------------------------------------------------- room doors */

export interface RoomDoor {
  group: THREE.Group;
  setNumber(n: number): void;
  setLabel(text: string): void;
  setSelected(on: boolean): void;
}

/**
 * A guest-room door set into a wall opening, facing +z, origin at floor level on
 * the wall surface. The leaf is recessed 0.14 behind the wall face inside timber
 * reveals, with a moulded architrave and cornice on the wall face, a brass
 * kick plate, knob, escutcheon and peephole, and a number plate beside it.
 */
export const DOOR_W = 1.0;
export const DOOR_H = 2.2;

export function createRoomDoor(number: number, opts: { ajar?: boolean; decorative?: boolean } = {}): RoomDoor {
  const decorative = !!opts.decorative;
  const g = new THREE.Group();
  const wood = mats.darkWood;
  const lightWood = mats.wood(0x7a4c2e);
  const rev = 0.14; // reveal depth
  // Reveals (timber lining of the opening).
  g.add(box(0.05, DOOR_H, rev, wood, -DOOR_W / 2 - 0.025, DOOR_H / 2, -rev / 2));
  g.add(box(0.05, DOOR_H, rev, wood, DOOR_W / 2 + 0.025, DOOR_H / 2, -rev / 2));
  g.add(box(DOOR_W + 0.1, 0.05, rev, wood, 0, DOOR_H + 0.025, -rev / 2));
  // Architrave on the wall face.
  const arch = 0.11;
  g.add(box(arch, DOOR_H + arch, 0.04, lightWood, -DOOR_W / 2 - 0.05 - arch / 2, (DOOR_H + arch) / 2, 0.02));
  g.add(box(arch, DOOR_H + arch, 0.04, lightWood, DOOR_W / 2 + 0.05 + arch / 2, (DOOR_H + arch) / 2, 0.02));
  g.add(box(DOOR_W + 0.1 + arch * 2, arch, 0.04, lightWood, 0, DOOR_H + 0.05 + arch / 2, 0.02));
  g.add(box(DOOR_W + 0.1 + arch * 2 + 0.12, 0.05, 0.08, wood, 0, DOOR_H + 0.05 + arch + 0.025, 0.04)); // cornice
  g.add(box(DOOR_W + 0.1 + arch * 2 + 0.06, 0.012, 0.085, mats.brass, 0, DOOR_H + 0.05 + arch + 0.056, 0.04));
  // Leaf: hinged on the left jamb; pivot group lets it stand ajar.
  const hinge = new THREE.Group();
  hinge.position.set(-DOOR_W / 2, 0, -rev);
  const leaf = new THREE.Group();
  leaf.position.x = DOOR_W / 2;
  leaf.add(box(DOOR_W, DOOR_H, 0.05, lightWood, 0, DOOR_H / 2, 0));
  const panelMat = wood;
  for (const [py, ph] of [[DOOR_H * 0.75, 0.62], [DOOR_H * 0.27, 0.62]] as const) {
    for (const px of [-0.2, 0.2]) {
      leaf.add(box(0.3, ph, 0.02, panelMat, px, py, 0.03));
      const bt = 0.01;
      leaf.add(box(0.3, bt, 0.024, mats.brass, px, py + ph / 2, 0.033));
      leaf.add(box(0.3, bt, 0.024, mats.brass, px, py - ph / 2, 0.033));
      leaf.add(box(bt, ph, 0.024, mats.brass, px - 0.15, py, 0.033));
      leaf.add(box(bt, ph, 0.024, mats.brass, px + 0.15, py, 0.033));
    }
  }
  leaf.add(box(DOOR_W - 0.06, 0.2, 0.03, mats.brass, 0, 0.12, 0.03)); // kick plate
  // Guest-room doors carry a brass knob, escutcheon and peephole; decorative doors (staff and linen\n  // cupboards) have none of these and no plate, so they do not read as destinations.
  if (!decorative) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), mats.brass);
    knob.position.set(0.38, 1.05, 0.07);
    leaf.add(knob);
    leaf.add(box(0.07, 0.2, 0.012, mats.brass, 0.38, 1.05, 0.033));
    const peep = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), mats.brass);
    peep.rotation.x = Math.PI / 2;
    peep.position.set(0, 1.55, 0.035);
    leaf.add(peep);
  }
  hinge.add(leaf);
  if (opts.ajar) {
    hinge.rotation.y = -0.42; // swings inward (away from the corridor), leaving a dark gap
  }
  g.add(hinge);
  // Number plate (number + name) on the wall, hinge-opposite side, at eye level. Guest-room doors only.
  const { c, g: pg } = canvas(192, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let selected = false;
  let label = '';
  const draw = (n: number) => {
    pg.fillStyle = '#1a100a';
    pg.fillRect(0, 0, 192, 120);
    pg.strokeStyle = selected ? '#ffd88a' : '#b08a44';
    pg.lineWidth = 6;
    pg.strokeRect(5, 5, 182, 110);
    pg.fillStyle = selected ? '#ffe7b0' : '#d8b368';
    pg.textAlign = 'center';
    pg.textBaseline = 'middle';
    pg.font = '700 56px Georgia, serif';
    pg.fillText(String(n), 96, label ? 46 : 60);
    if (label) {
      pg.font = '700 15px Georgia, serif';
      const words = label.toUpperCase().split(' ');
      const mid = Math.ceil(words.length / 2);
      pg.fillText(words.slice(0, mid).join(' '), 96, 86);
      if (words.length > 1) pg.fillText(words.slice(mid).join(' '), 96, 103);
    }
    tex.needsUpdate = true;
  };
  if (!decorative) {
    draw(number);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    plate.position.set(DOOR_W / 2 + 0.05 + arch + 0.26, 1.55, 0.012);
    g.add(plate);
  }
  return {
    group: g,
    setNumber(n: number) {
      number = n;
      if (!decorative) draw(n);
    },
    setLabel(text: string) {
      label = text;
      if (!decorative) draw(number);
    },
    setSelected(on: boolean) {
      selected = on;
      if (!decorative) draw(number);
    },
  };
}