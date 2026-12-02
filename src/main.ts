import './style.css';
import * as THREE from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

import { Engine } from './core/Engine';
import { CameraRig } from './core/CameraRig';
import { ScrollDriver } from './core/ScrollDriver';
import { settings, setReducedMotion } from './core/settings';
import { createExterior } from './world/exterior';
import { EXTERIOR_KEYFRAMES, EXTERIOR_SCROLL_VH } from './journey/keyframes';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

// Browsers like to restore the previous scroll position on reload. We let them:
// the ScrollDriver starts the camera there instead of replaying the journey.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const engine = new Engine($<HTMLCanvasElement>('stage'), settings.tier);

// Fog thickens distance into a dark violet haze, which is also what lets the
// facade sit back in the dark and the lit windows read as warm islands.
engine.scene.fog = new THREE.FogExp2(0x1b1026, 0.021);

const world = createExterior(settings.tier);
engine.scene.add(world.group);

const rig = new CameraRig(EXTERIOR_KEYFRAMES);
const scroll = new ScrollDriver($('scroll-space'), EXTERIOR_SCROLL_VH);

/*
 * The one render loop. GSAP's ticker is the single clock for the whole app, so
 * scripted GSAP timelines (neon dips, fades) and scroll-driven camera motion
 * are always in step.
 *
 * lagSmoothing(0): by default GSAP pretends a long frame (tab switch, GC pause)
 * was short, which would make our dt-based smoothing stall. We want real time.
 */
gsap.ticker.lagSmoothing(0);

// Responsiveness of the camera to scroll (higher = tighter, lower = floatier).
// ~9 gives a ~110 ms time constant: smooth, but you never feel it "chasing".
const LAMBDA_NORMAL = 9;
const LAMBDA_REDUCED = 24;

let moved = false;
gsap.ticker.add((_time, deltaMs) => {
  const dt = Math.min(deltaMs / 1000, 0.05); // never integrate a huge jump
  const progress = scroll.update(dt, settings.reducedMotion ? LAMBDA_REDUCED : LAMBDA_NORMAL);

  rig.apply(engine.camera, progress, engine.aspect);
  world.update(dt);
  engine.render(dt);

  if (!moved && progress > 0.012) {
    moved = true;
    gsap.to('#hint', { opacity: 0, duration: 0.8, ease: 'power1.out' });
  }
});

/* ------------------------------------------------------------- intro */

// The veil hides the very first frames (shader compile, texture upload) and
// then fades away like eyes adjusting. Reduced motion: shorter, no hint delay.
const intro = settings.reducedMotion ? 0.4 : 2.4;
gsap.to('#veil', {
  opacity: 0,
  duration: intro,
  delay: 0.25,
  ease: 'power1.inOut',
  onComplete: () => {
    $('veil').style.display = 'none';
  },
});
if (scroll.target < 0.012) {
  gsap.to('#hint', { opacity: 0.85, duration: 1.6, delay: intro + 0.4, ease: 'power1.out' });
}

/* ---------------------------------------------------------- controls */

const skipBtn = $<HTMLButtonElement>('btn-skip');
const motionBtn = $<HTMLButtonElement>('btn-motion');

// "Skip ahead" glides to the end of the journey that exists so far. It uses the
// same scroll position as the guest does, so the camera follows through the
// normal smoothing and any touch or key press takes control back instantly.
skipBtn.addEventListener('click', () => {
  gsap.to(window, {
    scrollTo: { y: 'max', autoKill: true },
    duration: settings.reducedMotion ? 0.6 : 2.6,
    ease: 'power2.inOut',
  });
});
for (const evt of ['wheel', 'touchstart', 'keydown'] as const) {
  window.addEventListener(evt, () => gsap.killTweensOf(window), { passive: true });
}

const renderMotionLabel = () => {
  motionBtn.textContent = `Reduced motion: ${settings.reducedMotion ? 'on' : 'off'}`;
  motionBtn.setAttribute('aria-pressed', String(settings.reducedMotion));
};
motionBtn.addEventListener('click', () => {
  setReducedMotion(!settings.reducedMotion);
  renderMotionLabel();
});
renderMotionLabel();

// Development-only handle for inspecting the scene from the console / tests.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__hotel = { engine, scroll, rig, world };
}
