import * as THREE from 'three';
import { QUALITY, type Tier } from './settings';
import { clamp } from './math';

/**
 * Owns the WebGL renderer, scene and camera, and keeps rendering cheap.
 *
 * Performance policy:
 *  - No shadow maps anywhere (the hotel is lit mostly by baked-in darkness,
 *    emissive windows and a few point lights).
 *  - Pixel ratio is capped per device tier, and an adaptive governor lowers it
 *    if the average frame time stays too long. It only ever goes down, so it can
 *    never oscillate and cause visible resolution "pumping".
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 600);

  private pixelRatio: number;
  /** Lower bound of the vertical FOV; widened inside the small elevator car so the whole cabin fits. */
  private minFov = 50;
  /** Width in px of a UI panel covering the right of the screen; the scene is shifted left so its focus stays in the clear part. */
  private sideInset = 0;
  private readonly minPixelRatio = 0.75;
  private frames = 0;
  private acc = 0;
  private width = 0;
  private height = 0;

  constructor(private readonly canvas: HTMLCanvasElement, tier: Tier) {
    const q = QUALITY[tier];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: q.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x05030a, 1);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  get aspect(): number {
    return this.width / Math.max(1, this.height);
  }

  /** Vertical FOV that keeps enough of the facade visible on narrow screens. */
  private fitFov(aspect: number): number {
    const needed = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(35)) / aspect);
    return clamp(THREE.MathUtils.radToDeg(needed), this.minFov, 78);
  }

  setSideInset(px: number): void {
    this.sideInset = px;
    this.applyInset();
  }

  private applyInset(): void {
    if (this.sideInset > 0) this.camera.setViewOffset(this.width, this.height, this.sideInset / 2, 0, this.width, this.height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  setMinFov(deg: number): void {
    this.minFov = deg;
    this.camera.fov = this.fitFov(this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  resize(): void {
    // Use the canvas' CSS size (fixed at 100lvh) rather than window.innerHeight,
    // so mobile toolbars sliding in and out do not trigger a resize mid-scroll.
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.fov = this.fitFov(w / h);
    this.camera.updateProjectionMatrix();
    if (this.sideInset > 0) this.applyInset();
    this.applySize();
  }

  private applySize(): void {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
  }

  render(dt: number): void {
    this.renderer.render(this.scene, this.camera);

    // Ignore the first ~2 s while shaders compile and textures upload.
    this.frames++;
    if (this.frames < 120) return;
    this.acc += dt;
    if (this.frames % 90 === 0) {
      const avg = this.acc / 90;
      this.acc = 0;
      if (avg > 0.028 && this.pixelRatio > this.minPixelRatio) {
        this.pixelRatio = Math.max(this.minPixelRatio, this.pixelRatio - 0.25);
        this.applySize();
      }
    }
  }
}
