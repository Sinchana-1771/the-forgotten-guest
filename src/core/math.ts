export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Frame-rate-independent exponential smoothing.
 *
 * A naive `current += (target - current) * 0.1` moves a different distance per
 * second on a 60 Hz screen than on a 120 Hz one (or during a dropped frame).
 * This form depends on elapsed time `dt`, so the "feel" is identical on every
 * device. `lambda` is the responsiveness: the remaining gap shrinks by a factor
 * of e every 1/lambda seconds (lambda 9 -> about 110 ms time constant).
 */
export const damp = (
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number => current + (target - current) * (1 - Math.exp(-lambda * dt));
