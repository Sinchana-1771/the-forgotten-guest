import type { Keyframe } from '../core/CameraRig';

/**
 * Camera waypoints for the journey. Coordinates are in metres, +z towards the
 * guest, the hotel facade at z = 0. The camera starts at the gate and travels
 * straight along x = 0 towards the doors.
 *
 * These come from the exterior reference images, read as waypoints on one
 * continuous path rather than as separate views:
 *   gate -> across the forecourt -> foot of the steps.
 *
 * Later sections (doors, reception, ...) will append their own waypoints to
 * the end of this list so the path stays one connected curve.
 */
export const EXTERIOR_KEYFRAMES: Keyframe[] = [
  { pos: [0, 1.7, 30.0], look: [0, 6.2, 0] }, // at the gate, hotel centred
  { pos: [0, 1.7, 22.0], look: [0, 5.6, 0] }, // through the gateway
  { pos: [0, 1.7, 14.0], look: [0, 5.0, 1] }, // crossing the forecourt
  { pos: [0, 1.75, 9.6], look: [0, 4.2, 1.2] }, // approaching the steps
  { pos: [0, 1.85, 7.8], look: [0, 2.7, 1.0] }, // foot of the steps, doors framed ahead
];

/** How many screen-heights of scrolling the exterior approach takes. */
export const EXTERIOR_SCROLL_VH = 7;
