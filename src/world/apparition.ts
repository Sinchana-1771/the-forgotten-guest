import * as THREE from 'three';
import { gsap } from 'gsap';

export type ApparitionMode = 'cross' | 'glimpse';

export interface Apparition {
  readonly group: THREE.Group;
  readonly state: { visible: boolean; mode: ApparitionMode | null; plays: number };
  play(mode: ApparitionMode): void;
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
  // Indistinct head, sloping shoulders and an incomplete lower body.
  g.ellipse(128, 112, rim ? 40 : 31, rim ? 54 : 43, 0, 0, Math.PI * 2);
  g.moveTo(128, 154);
  g.bezierCurveTo(46, 175, 48, 280, 74, 392);
  g.bezierCurveTo(90, 458, 99, 490, 128, 505);
  g.bezierCurveTo(157, 490, 166, 458, 182, 392);
  g.bezierCurveTo(208, 280, 210, 175, 128, 154);
  g.fill();
  // Remove enough from the centre that the figure never reads as a flat white cut-out.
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

  const state = { visible: false, mode: null as ApparitionMode | null, plays: 0 };
  let time = 0;
  let tween: gsap.core.Timeline | null = null;
  const opacity = { value: 0 };
  const applyOpacity = () => {
    bodyMat.opacity = opacity.value * 0.82;
    rimMat.opacity = opacity.value * 0.42;
    floorGlowMat.opacity = opacity.value * 0.2;
  };
  const hide = () => {
    group.visible = false;
    state.visible = false;
    state.mode = null;
    opacity.value = 0;
    applyOpacity();
  };

  return {
    group,
    state,
    play(mode: ApparitionMode) {
      tween?.kill();
      state.visible = true;
      state.mode = mode;
      state.plays++;
      group.visible = true;
      group.position.set(mode === 'cross' ? -2.65 : 0.58, 0, mode === 'cross' ? -3.65 : -5.4);
      group.scale.setScalar(mode === 'cross' ? 1.12 : 0.94);
      opacity.value = 0;
      applyOpacity();
      tween = gsap.timeline({ onComplete: hide });
      if (mode === 'cross') {
        tween.to(opacity, { value: 1, duration: 0.65, ease: 'power1.out', onUpdate: applyOpacity }, 0);
        tween.to(group.position, { x: 2.65, duration: 4.0, ease: 'sine.inOut' }, 0.15);
        tween.to(opacity, { value: 0, duration: 0.9, ease: 'power1.in', onUpdate: applyOpacity }, 3.15);
      } else {
        tween.to(opacity, { value: 0.78, duration: 0.45, ease: 'power1.out', onUpdate: applyOpacity }, 0);
        tween.to(opacity, { value: 0, duration: 0.85, ease: 'power1.in', onUpdate: applyOpacity }, 1.55);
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
      group.position.y = Math.sin(time * 2.1) * 0.018;
      const positions = geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        const ix = i * 3;
        const baseX = original[ix];
        const baseY = original[ix + 1];
        positions.setXYZ(i, baseX + Math.sin(time * 3.2 + baseY * 4.8) * 0.025, baseY, original[ix + 2]);
      }
      positions.needsUpdate = true;
      rim.position.x = Math.sin(time * 2.4) * 0.018;
    },
  };
}
