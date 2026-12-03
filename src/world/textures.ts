import * as THREE from 'three';

/**
 * Procedural textures, drawn once at startup onto small canvases.
 *
 * Why procedural? The reference images live in the chat, not in the repo, so we
 * cannot sample them. Drawing the surfaces in code also keeps the download tiny
 * (no image files) and lets materials tile at any size. Later, real texture
 * files can replace any of these functions without touching the scene code,
 * because every function just returns a THREE.Texture.
 */

/** Small, fast, seedable PRNG so every load produces the identical hotel. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  return { c, g };
}

interface TexOpts {
  srgb?: boolean;
  repeat?: boolean;
  aniso?: number;
}

function toTexture(c: HTMLCanvasElement, o: TexOpts = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso ?? 8;
  return t;
}

/* ------------------------------------------------------------------ stone */

export function makeStone(): THREE.CanvasTexture {
  const { c, g } = canvas(512, 512);
  const r = rng(11);
  g.fillStyle = '#2a232b';
  g.fillRect(0, 0, 512, 512);

  const rowH = 64;
  const blockW = 128;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * (blockW / 2);
    for (let i = -1; i < 5; i++) {
      const x = i * blockW + offset;
      const y = row * rowH;
      const v = 62 + Math.floor(r() * 30);
      g.fillStyle = `rgb(${v + 8}, ${v - 2}, ${v + 10})`;
      g.fillRect(x + 3, y + 3, blockW - 6, rowH - 6);
    }
  }
  // Weathering: faint blotches then fine speckle.
  for (let i = 0; i < 90; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 10 + r() * 40;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.6;
    grad.addColorStop(0, dark ? 'rgba(8,4,10,0.22)' : 'rgba(140,120,150,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 7000; i++) {
    const l = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},0.035)`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  return toTexture(c, { repeat: true });
}

/* --------------------------------------------------------------- paving */

export function makeFlagstones(): THREE.CanvasTexture {
  const { c, g } = canvas(512, 512);
  const r = rng(23);
  g.fillStyle = '#17121c';
  g.fillRect(0, 0, 512, 512);
  const cell = 128;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const v = 30 + Math.floor(r() * 22);
      g.fillStyle = `rgb(${v + 6}, ${v}, ${v + 14})`;
      g.fillRect(gx * cell + 3, gy * cell + 3, cell - 6, cell - 6);
    }
  }
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.03})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  return toTexture(c, { repeat: true });
}

/** Opacity map for the ground: lower values = wet puddles that show reflections. */
export function makePuddleAlpha(): THREE.CanvasTexture {
  const { c, g } = canvas(256, 256);
  const r = rng(5);
  g.fillStyle = 'rgb(235,235,235)';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const rad = 18 + r() * 70;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, 'rgba(105,105,105,0.95)');
    grad.addColorStop(0.7, 'rgba(105,105,105,0.35)');
    grad.addColorStop(1, 'rgba(105,105,105,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // alphaMap is data, not colour.
  return toTexture(c, { srgb: false, repeat: true, aniso: 4 });
}

/* --------------------------------------------------------------- windows */

export function makeWindow(): THREE.CanvasTexture {
  const { c, g } = canvas(128, 192);
  const grad = g.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, '#ffe3ae');
  grad.addColorStop(0.55, '#ffb862');
  grad.addColorStop(1, '#d9772f');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 192);
  // Curtains: soft vertical folds from both sides.
  for (const side of [0, 1]) {
    for (let i = 0; i < 9; i++) {
      const w = 5 + i * 0.4;
      const x = side === 0 ? i * 5 : 128 - (i + 1) * 5;
      g.fillStyle = `rgba(140, 70, 30, ${0.14 + (i % 3) * 0.08})`;
      g.fillRect(x, 0, w, 192);
    }
  }
  // Frame and glazing bars.
  g.fillStyle = '#2a1812';
  g.fillRect(0, 0, 128, 7);
  g.fillRect(0, 185, 128, 7);
  g.fillRect(0, 0, 7, 192);
  g.fillRect(121, 0, 7, 192);
  g.fillRect(61, 0, 6, 192);
  g.fillRect(0, 68, 128, 6);
  return toTexture(c);
}

/* ------------------------------------------------------------------- sky */

export function makeSky(): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const { c, g } = canvas(W, H);
  const r = rng(41);

  // On a three.js SphereGeometry, u = 0.75 faces -Z (towards the hotel), and
  // canvas y = (angle from zenith / 180 deg) * H, so the horizon is at H/2.
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.0, '#06030c');
  sky.addColorStop(0.3, '#120a22');
  sky.addColorStop(0.44, '#2a1235');
  sky.addColorStop(0.5, '#4a1c4a');
  sky.addColorStop(0.5001, '#0b0612');
  sky.addColorStop(1, '#0b0612');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // Pink afterglow low behind the roofline.
  const gx = W * 0.75;
  const glow = g.createRadialGradient(gx, H * 0.49, 0, gx, H * 0.49, 260);
  glow.addColorStop(0, 'rgba(255,70,165,0.42)');
  glow.addColorStop(0.5, 'rgba(180,40,120,0.16)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.translate(gx, H * 0.49);
  g.scale(1, 0.35);
  g.translate(-gx, -H * 0.49);
  g.fillStyle = glow;
  g.fillRect(gx - 260, H * 0.49 - 260, 520, 520);
  g.restore();

  // Cloud banks.
  for (let i = 0; i < 110; i++) {
    const x = r() * W;
    const y = H * (0.14 + r() * 0.36);
    const rx = 50 + r() * 190;
    const ry = 12 + r() * 38;
    const low = y > H * 0.4;
    g.fillStyle = low ? 'rgba(90,35,95,0.12)' : 'rgba(14,8,26,0.34)';
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Moon, upper left of the hotel.
  const mx = W * 0.855;
  const my = H * 0.3;
  const halo = g.createRadialGradient(mx, my, 0, mx, my, 120);
  halo.addColorStop(0, 'rgba(200,190,255,0.4)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = halo;
  g.fillRect(mx - 120, my - 120, 240, 240);
  g.fillStyle = '#eef0ff';
  g.beginPath();
  g.arc(mx, my, 11, 0, Math.PI * 2);
  g.fill();

  return toTexture(c, { aniso: 1 });
}

/* ------------------------------------------------------------- glow/neon */

export function makeGlow(): THREE.CanvasTexture {
  const { c, g } = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return toTexture(c, { aniso: 1 });
}

export function makeNeon(text: string): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const { c, g } = canvas(W, H);
  g.font = '800 168px Arial, Helvetica, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const spacing = 34;
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  const x = (W - total) / 2;
  const y = H / 2 + 6;

  const draw = (style: string, line: number, blur: number, glow: string) => {
    g.strokeStyle = style;
    g.lineWidth = line;
    g.lineJoin = 'round';
    g.shadowColor = glow;
    g.shadowBlur = blur;
    let px = x;
    [...text].forEach((ch, i) => {
      g.strokeText(ch, px, y);
      px += widths[i] + spacing;
    });
  };
  draw('#ff3fae', 11, 34, '#ff1493');
  draw('#ff7ccf', 8, 14, '#ff4fb8');
  draw('#ffe3f4', 3.5, 0, 'rgba(0,0,0,0)');
  return toTexture(c, { aniso: 4 });
}

/* ----------------------------------------------------------------- signs */

function crown(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(cx - s, cy + s * 0.55);
  g.lineTo(cx - s, cy - s * 0.2);
  g.lineTo(cx - s * 0.5, cy + s * 0.15);
  g.lineTo(cx, cy - s * 0.55);
  g.lineTo(cx + s * 0.5, cy + s * 0.15);
  g.lineTo(cx + s, cy - s * 0.2);
  g.lineTo(cx + s, cy + s * 0.55);
  g.closePath();
  g.fill();
}

function plaque(lines: { text: string; size: number }[], w: number, h: number): THREE.CanvasTexture {
  const { c, g } = canvas(w, h);
  g.fillStyle = '#17100f';
  g.fillRect(0, 0, w, h);
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#e2c27a');
  grad.addColorStop(0.5, '#a9843b');
  grad.addColorStop(1, '#d6b46b');
  g.strokeStyle = grad;
  g.lineWidth = Math.max(4, w * 0.018);
  g.strokeRect(w * 0.04, h * 0.035, w * 0.92, h * 0.93);
  g.lineWidth = 1.5;
  g.strokeRect(w * 0.075, h * 0.065, w * 0.85, h * 0.87);
  crown(g, w / 2, h * 0.17, w * 0.07, '#d6b46b');

  g.fillStyle = '#e6cd92';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const total = lines.reduce((a, l) => a + l.size * 1.25, 0);
  let y = h * 0.56 - total / 2 + h * 0.06;
  for (const l of lines) {
    g.font = `700 ${l.size}px Georgia, 'Times New Roman', serif`;
    y += l.size * 0.62;
    g.fillText(l.text, w / 2, y);
    y += l.size * 0.63;
  }
  return toTexture(c, { aniso: 8 });
}

/** The small hanging sign by the gate: the hotel's name on an aged brass plate. */
export const makeHotelSign = () =>
  plaque(
    [
      { text: 'THE', size: 44 },
      { text: 'FORGOTTEN', size: 52 },
      { text: 'GUEST', size: 64 },
    ],
    400,
    520,
  );

/** Weathered enamel signboard above the entrance, readable from the gate. */
export function makeFacadeSign(): THREE.CanvasTexture {
  const W = 1536;
  const H = 512;
  const { c, g } = canvas(W, H);
  const r = rng(404);
  g.fillStyle = '#0d090a';
  g.fillRect(0, 0, W, H);

  // Uneven enamel grain and a soft remnant of polish.
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(${40 + r() * 28},${25 + r() * 18},${24 + r() * 16},${0.025 + r() * 0.045})`;
    g.fillRect(r() * W, 0, 1 + r() * 3, H);
  }
  const sheen = g.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, 'rgba(255,210,135,0.08)');
  sheen.addColorStop(0.48, 'rgba(255,210,135,0)');
  sheen.addColorStop(1, 'rgba(255,210,135,0.04)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, H);

  const brass = g.createLinearGradient(0, 0, W, 0);
  brass.addColorStop(0, '#97702c');
  brass.addColorStop(0.28, '#e0c06e');
  brass.addColorStop(0.54, '#8e6828');
  brass.addColorStop(0.8, '#d5b05a');
  brass.addColorStop(1, '#8b6527');
  g.strokeStyle = brass;
  g.lineWidth = 16;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.lineWidth = 4;
  g.strokeRect(46, 46, W - 92, H - 92);
  g.lineWidth = 2;
  g.strokeRect(58, 58, W - 116, H - 116);

  // Restrained corner ornaments make the board feel fabricated rather than printed.
  for (const [x, y] of [[48, 48], [W - 48, 48], [48, H - 48], [W - 48, H - 48]] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = brass;
    g.fillRect(-14, -14, 28, 28);
    g.fillStyle = '#0d090a';
    g.fillRect(-6, -6, 12, 12);
    g.restore();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const gold = g.createLinearGradient(0, 110, 0, 410);
  gold.addColorStop(0, '#f3dc9b');
  gold.addColorStop(0.5, '#c89a45');
  gold.addColorStop(1, '#806022');
  g.fillStyle = gold;
  g.shadowColor = 'rgba(255,190,90,0.45)';
  g.shadowBlur = 20;
  g.font = "700 60px Georgia, 'Times New Roman', serif";
  g.fillText('T H E', W / 2, 118);
  g.font = "700 170px Georgia, 'Times New Roman', serif";
  g.fillText('FORGOTTEN GUEST', W / 2, 286, W - 190);
  g.shadowBlur = 0;

  g.strokeStyle = brass;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(W * 0.31, 408);
  g.lineTo(W * 0.69, 408);
  g.stroke();
  for (const x of [W * 0.31, W * 0.5, W * 0.69]) {
    g.save();
    g.translate(x, 408);
    g.rotate(Math.PI / 4);
    g.fillStyle = brass;
    g.fillRect(-7, -7, 14, 14);
    g.restore();
  }

  // Tarnish is concentrated at the edges so it never obscures the name.
  for (let i = 0; i < 64; i++) {
    const x = r() < 0.5 ? r() * 130 : W - r() * 130;
    const y = r() * H;
    const radius = 12 + r() * 34;
    const age = g.createRadialGradient(x, y, 0, x, y, radius);
    age.addColorStop(0, `rgba(8,28,22,${0.2 + r() * 0.18})`);
    age.addColorStop(1, 'rgba(8,28,22,0)');
    g.fillStyle = age;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return toTexture(c, { aniso: 8 });
}

export const makeForgottenGuestPlaque = () =>
  plaque(
    [
      { text: 'THE', size: 40 },
      { text: 'FORGOTTEN', size: 54 },
      { text: 'GUEST', size: 54 },
    ],
    512,
    360,
  );

/* ----------------------------------------------------- doors and ironwork */

export function makeDoorLeaf(): THREE.CanvasTexture {
  const W = 256;
  const H = 640;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#2e170f';
  g.fillRect(0, 0, W, H);
  const cols = 2;
  const rows = 5;
  const padX = 24;
  const padTop = 26;
  const glassH = 440;
  const cw = (W - padX * 2) / cols;
  const rh = glassH / rows;
  for (let rY = 0; rY < rows; rY++) {
    for (let cX = 0; cX < cols; cX++) {
      const x = padX + cX * cw + 4;
      const y = padTop + rY * rh + 4;
      const grad = g.createLinearGradient(0, y, 0, y + rh);
      grad.addColorStop(0, '#ffe0a6');
      grad.addColorStop(1, '#f0a554');
      g.fillStyle = grad;
      g.fillRect(x, y, cw - 8, rh - 8);
    }
  }
  // Lower wooden panel with a raised border.
  g.strokeStyle = '#4b2a1a';
  g.lineWidth = 6;
  g.strokeRect(padX, padTop + glassH + 24, W - padX * 2, H - (padTop + glassH + 24) - 30);
  g.fillStyle = '#c9a15a';
  g.fillRect(W - 40, H * 0.52, 8, 46); // brass pull
  return toTexture(c);
}

export function makeFanlight(): THREE.CanvasTexture {
  const { c, g } = canvas(256, 128);
  g.fillStyle = '#ffcf86';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#2a1812';
  g.lineWidth = 4;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (i / 8);
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(128 + Math.cos(a) * 140, 128 - Math.sin(a) * 140);
    g.stroke();
  }
  g.beginPath();
  g.arc(128, 128, 62, Math.PI, 0);
  g.stroke();
  return toTexture(c);
}

/** One iron bar with a spear tip and two rails, drawn on a transparent canvas. */
export function makeBars(): THREE.CanvasTexture {
  const { c, g } = canvas(64, 256);
  g.clearRect(0, 0, 64, 256);
  g.fillStyle = '#ffffff';
  g.fillRect(29, 26, 6, 230);
  g.beginPath();
  g.moveTo(32, 0);
  g.lineTo(42, 30);
  g.lineTo(22, 30);
  g.closePath();
  g.fill();
  g.fillRect(0, 70, 64, 7);
  g.fillRect(0, 224, 64, 9);
  return toTexture(c, { repeat: true, aniso: 4 });
}
