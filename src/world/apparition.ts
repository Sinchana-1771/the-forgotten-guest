import * as THREE from 'three';
import { gsap } from 'gsap';
import type { FloorNo } from '../data/floors';

export type ApparitionMode = 'cross' | 'glimpse';
export type ApparitionBehavior = 'archive-weave' | 'forgotten-return' | 'unfinished-stutter' | 'departed-drift' | 'still-glimpse';

export interface ApparitionState {
  visible: boolean;
  mode: ApparitionMode | null;
  floor: FloorNo | null;
  behavior: ApparitionBehavior | null;
  plays: number;
}

export interface Apparition {
  readonly group: THREE.Group;
  readonly state: ApparitionState;
  play(mode: ApparitionMode, floor: FloorNo): void;
  cancel(): void;
  update(dt: number): void;
}

const silhouetteTexture = (rim: boolean) => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, 256, 512);
  const gradient = g.createRadialGradient(128, 210, 20, 128, 260, rim ? 190 : 145);
  gradient.addColorStop(0, rim ? 'rgba(215,235,236,.95)' : 'rgba(82,98,102,.97)');
  gradient.addColorStop(0.56, rim ? 'rgba(154,190,195,.32)' : 'rgba(32,44,49,.84)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gradient;
  g.beginPath();
  g.ellipse(128, 112, rim ? 40 : 31, rim ? 54 : 43, 0, 0, Math.PI * 2);
  g.moveTo(128, 154);
  g.bezierCurveTo(46, 175, 48, 280, 74, 392);
  g.bezierCurveTo(90, 458, 99, 490, 128, 505);
  g.bezierCurveTo(157, 490, 166, 458, 182, 392);
  g.bezierCurveTo(208, 280, 210, 175, 128, 154);
  g.fill();
  if (rim) {
    g.globalCompositeOperation = 'destination-out';
    g.filter = 'blur(14px)';
    g.fillStyle = 'rgba(0,0,0,.7)';
    g.beginPath();
    g.ellipse(128, 265, 58, 175, 0, 0, Math.PI * 2);
    g.fill();
    g.filter = 'none';
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export function createApparition(): Apparition {
  const group = new THREE.Group();
  group.visible = false;
  group.renderOrder = 12;

  const geometry = new THREE.PlaneGeometry(0.95, 2.15, 8, 18);
  const original = new Float32Array(geometry.attributes.position.array as ArrayLike<number>);
  const bodyMat = new THREE.MeshBasicMaterial({
    map: silhouetteTexture(false),
    color: 0x819296,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const body = new THREE.Mesh(geometry, bodyMat);
  body.position.y = 1.08;
  body.raycast = () => undefined;
  group.add(body);

  const rimMat = new THREE.MeshBasicMaterial({
    map: silhouetteTexture(true),
    color: 0xb7d3d6,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rim = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.35), rimMat);
  rim.position.set(0, 1.08, 0.015);
  rim.raycast = () => undefined;
  group.add(rim);

  const floorGlowMat = new THREE.MeshBasicMaterial({
    color: 0x92b4ba,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.44), floorGlowMat);
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = 0.025;
  floorGlow.raycast = () => undefined;
  group.add(floorGlow);

  const state: ApparitionState = { visible: false, mode: null, floor: null, behavior: null, plays: 0 };
  const motion = { x: 0, z: 0 };
  const opacity = { value: 0 };
  let time = 0;
  let tween: gsap.core.Timeline | null = null;

  const applyPosition = () => group.position.set(motion.x, group.position.y, motion.z);
  const applyOpacity = () => {
    bodyMat.opacity = opacity.value * 0.82;
    rimMat.opacity = opacity.value * 0.42;
    floorGlowMat.opacity = opacity.value * 0.2;
  };
  const place = (x: number, z: number) => {
    motion.x = x;
    motion.z = z;
    applyPosition();
  };
  const hide = () => {
    group.visible = false;
    state.visible = false;
    state.mode = null;
    state.floor = null;
    state.behavior = null;
    opacity.value = 0;
    applyOpacity();
  };
  const fade = (timeline: gsap.core.Timeline, value: number, duration: number, at: number, ease = 'power1.inOut') => {
    timeline.to(opacity, { value, duration, ease, onUpdate: applyOpacity }, at);
  };
  const move = (timeline: gsap.core.Timeline, x: number, z: number, duration: number, at: number, ease: string) => {
    timeline.to(motion, { x, z, duration, ease, onUpdate: applyPosition }, at);
  };

  const fullEncounter = (floor: FloorNo) => {
    const tl = gsap.timeline({ onComplete: hide });
    if (floor === 1) {
      state.behavior = 'archive-weave';
      place(-2.45, -4.8);
      group.scale.setScalar(1.02);
      fade(tl, 0.72, 0.75, 0);
      move(tl, -1.35, -4.25, 1.25, 0.2, 'sine.inOut');
      // It pauses behind the catalogue bank, only partially visible.
      fade(tl, 0.34, 0.3, 1.35);
      move(tl, -0.55, -4.65, 0.9, 1.75, 'power1.inOut');
      fade(tl, 0.76, 0.45, 1.7);
      move(tl, 0.75, -5.25, 1.45, 2.65, 'sine.inOut');
      move(tl, 2.4, -5.55, 1.15, 4.1, 'power2.in');
      fade(tl, 0, 0.9, 4.35, 'power1.in');
    } else if (floor === 2) {
      state.behavior = 'forgotten-return';
      place(2.05, -5.6);
      group.scale.setScalar(1.08);
      fade(tl, 0.78, 0.48, 0);
      move(tl, 0.55, -4.55, 1.35, 0.15, 'sine.inOut');
      fade(tl, 0, 0.42, 1.35, 'power2.in');
      // Reappearance is authored, not random: another shadowed doorway, closer to the guest.
      tl.call(() => place(-1.55, -3.65), [], 2.05);
      fade(tl, 0.7, 0.28, 2.08, 'power1.out');
      move(tl, -0.7, -4.15, 1.1, 2.22, 'sine.inOut');
      fade(tl, 0.24, 0.24, 3.1);
      move(tl, -1.15, -4.7, 0.7, 3.35, 'power1.inOut');
      fade(tl, 0, 0.72, 3.65, 'power1.in');
    } else if (floor === 3) {
      state.behavior = 'unfinished-stutter';
      place(-1.8, -3.6);
      group.scale.setScalar(1.12);
      fade(tl, 0.82, 0.38, 0);
      move(tl, -0.55, -4.3, 1.05, 0.1, 'power2.out');
      // Motion stops mid-intention, retreats, then changes direction.
      move(tl, -1.08, -4.0, 0.55, 1.55, 'power3.inOut');
      fade(tl, 0.42, 0.22, 1.5);
      fade(tl, 0.86, 0.18, 2.0, 'power1.out');
      move(tl, 0.2, -4.55, 0.72, 2.02, 'power2.out');
      move(tl, 1.45, -5.25, 1.25, 2.74, 'sine.inOut');
      move(tl, 0.95, -5.6, 0.62, 4.0, 'power2.in');
      fade(tl, 0, 0.72, 4.05, 'power1.in');
    } else {
      state.behavior = 'departed-drift';
      place(0.95, -6.65);
      group.scale.setScalar(0.86);
      fade(tl, 0.54, 1.2, 0);
      // This floor keeps the figure far away and almost still.
      move(tl, 0.2, -6.9, 2.4, 0.7, 'sine.inOut');
      move(tl, -0.55, -7.15, 2.45, 3.1, 'sine.inOut');
      fade(tl, 0.28, 0.8, 3.6);
      fade(tl, 0, 1.55, 5.05, 'power1.in');
    }
    return tl;
  };

  return {
    group,
    state,
    play(mode: ApparitionMode, floor: FloorNo) {
      tween?.kill();
      state.visible = true;
      state.mode = mode;
      state.floor = floor;
      state.plays++;
      group.visible = true;
      opacity.value = 0;
      applyOpacity();
      if (mode === 'cross') {
        tween = fullEncounter(floor);
      } else {
        state.behavior = 'still-glimpse';
        const positions: Record<FloorNo, [number, number, number]> = {
          1: [-1.35, -5.15, 0.88],
          2: [1.1, -4.75, 0.96],
          3: [-0.45, -4.1, 1.02],
          4: [0.55, -6.7, 0.82],
        };
        const [x, z, scale] = positions[floor];
        place(x, z);
        group.scale.setScalar(scale);
        tween = gsap.timeline({ onComplete: hide });
        fade(tween, floor === 4 ? 0.42 : 0.64, 0.5, 0, 'power1.out');
        fade(tween, 0, floor === 4 ? 1.25 : 0.85, floor === 4 ? 1.75 : 1.45, 'power1.in');
      }
    },
    cancel() {
      tween?.kill();
      tween = null;
      hide();
    },
    update(dt: number) {
      if (!state.visible) return;
      time += dt;
      const movement = state.behavior === 'departed-drift' ? 0.006 : state.behavior === 'still-glimpse' ? 0.003 : 0.018;
      group.position.y = Math.sin(time * (state.floor === 3 ? 3.4 : 2.1)) * movement;
      const positions = geometry.attributes.position as THREE.BufferAttribute;
      const distortion = state.floor === 3 ? 0.038 : state.floor === 4 ? 0.014 : 0.025;
      for (let i = 0; i < positions.count; i++) {
        const ix = i * 3;
        const baseX = original[ix];
        const baseY = original[ix + 1];
        positions.setXYZ(i, baseX + Math.sin(time * 3.2 + baseY * 4.8) * distortion, baseY, original[ix + 2]);
      }
      positions.needsUpdate = true;
      rim.position.x = Math.sin(time * 2.4) * movement;
    },
  };
}
