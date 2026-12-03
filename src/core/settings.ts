/**
 * Global, user-visible and device-derived settings.
 *
 * `tier` is chosen once at startup from cheap device hints. It controls the
 * things that cost the most on phones: pixel ratio, antialiasing, dynamic light
 * count and instance counts. The adaptive governor in Engine can lower the pixel
 * ratio further at runtime if frames run long.
 */
export type Tier = 'high' | 'low';

export interface Quality {
  maxPixelRatio: number;
  antialias: boolean;
  pointLights: number;
  trees: number;
}

export const QUALITY: Record<Tier, Quality> = {
  high: { maxPixelRatio: 2, antialias: true, pointLights: 6, trees: 150 },
  low: { maxPixelRatio: 1.5, antialias: false, pointLights: 3, trees: 70 },
};

function detectTier(): Tier {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memory = nav.deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  return coarse || memory <= 4 || cores <= 4 ? 'low' : 'high';
}

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

export const settings = {
  tier: detectTier(),
  /** Starts from the OS preference; the guest can override it in the controls. */
  reducedMotion: motionQuery.matches,
  /** Sound is intended to be on; the audio manager waits for the first permitted gesture. */
  muted: false,
};

type Listener = () => void;
const listeners = new Set<Listener>();

export function onSettingsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setReducedMotion(value: boolean): void {
  settings.reducedMotion = value;
  listeners.forEach((fn) => fn());
}

export function setMuted(value: boolean): void {
  settings.muted = value;
  listeners.forEach((fn) => fn());
}
