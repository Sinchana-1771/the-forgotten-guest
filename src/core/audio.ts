/**
 * Minimal procedural sound: a hum for elevator travel and a soft buzz/static
 * burst for the haunted flicker. No audio files exist in the project (same
 * reasoning as the procedural textures in world/textures.ts — keep the
 * download tiny and self-contained), so both are synthesised with the Web
 * Audio API. Respects the mute setting; nothing plays if muted or if the
 * AudioContext cannot be created (e.g. before any user gesture, per browser
 * autoplay policy — callers should trigger these from a click handler).
 */
import { settings } from './settings';

let ctx: AudioContext | null = null;
function getCtx(): AudioContext | null {
  if (settings.muted) return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

let hum: { osc: OscillatorNode; gain: GainNode } | null = null;

/** Starts (or restarts) a low mechanical hum, for the elevator traveling. */
export function startHum(): void {
  const c = getCtx();
  if (!c) return;
  stopHum();
  const osc = c.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 60;
  const gain = c.createGain();
  gain.gain.value = 0;
  osc.connect(gain).connect(c.destination);
  osc.start();
  gain.gain.linearRampToValueAtTime(0.025, c.currentTime + 0.4);
  hum = { osc, gain };
}

export function stopHum(): void {
  if (!hum) return;
  const c = ctx;
  if (c) {
    hum.gain.gain.linearRampToValueAtTime(0, c.currentTime + 0.3);
    const { osc } = hum;
    setTimeout(() => osc.stop(), 400);
  }
  hum = null;
}

/** A short electrical buzz burst, for the haunted flicker moments. */
export function buzz(strength = 1): void {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 120 + Math.random() * 40;
  const gain = c.createGain();
  gain.gain.value = 0;
  osc.connect(gain).connect(c.destination);
  const t = c.currentTime;
  gain.gain.linearRampToValueAtTime(0.03 * strength, t + 0.02);
  gain.gain.linearRampToValueAtTime(0, t + 0.15 + Math.random() * 0.15);
  osc.start(t);
  osc.stop(t + 0.35);
}

/** A soft bell ding (reused for the floor-arrival chime). */
export function ding(): void {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 880;
  const gain = c.createGain();
  gain.gain.value = 0;
  osc.connect(gain).connect(c.destination);
  const t = c.currentTime;
  gain.gain.linearRampToValueAtTime(0.05, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  osc.start(t);
  osc.stop(t + 1.2);
}
