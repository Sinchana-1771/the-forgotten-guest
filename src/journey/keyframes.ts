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

/**
 * Stage 1 continuation: through the now-open doorway (z = 1.0) to just past
 * the threshold. This is deliberately short and does not yet reach reception;
 * reception's own keyframes are a separate, later stage so each can be
 * reviewed before the next is added, per the agreed staged build.
 *
 * Kept on the same straight x = 0 axis and the same gentle look-down curve as
 * the last exterior keyframe, so there is no sideways or vertical jump at the
 * handoff.
 */
// Just outside the doorway (door plane z = 1.0). The stone face directly
// behind it (z = 0.3) is only 0.7 m behind the doors, since the passage
// behind them is a short stub and not yet a built vestibule — reception has
// not been built, so there is deliberately nothing beyond this point yet.
// That leaves no room to rest the camera inside the doorway without crowding
// the lens right up against that back wall, so the final resting point stays
// in front of the doors, at a distance that keeps the arch, jambs and open
// leaves readable (the z = 1.35 placeholder used earlier sat close enough to
// the stone that the frame lost all of that and read as a flat, textureless
// wall).
export const THRESHOLD_KEYFRAMES: Keyframe[] = [
  { pos: [0, 1.85, 3.2], look: [0, 2.0, 0.6] }, // approaching the open leaves
  { pos: [0, 1.85, 2.3], look: [0, 1.85, -1.0] }, // through the doorway, reception now visible ahead
];

/**
 * Reception stage: through the entrance wall (back face at z = -0.6, see
 * ENTRANCE_WALL_BACK in exterior.ts) and across the lobby to the counter
 * (centre at x = 0, z = -8.4, see RECEPTION_COUNTER_Z in reception.ts).
 *
 * Camera height stays at 1.85 m throughout, the same eye height used for
 * every exterior and threshold keyframe, so there is no sudden change at the
 * doorway. The interior floor sits at y = 0.72 (continuous with the
 * threshold), so 1.85 m gives an eye height of about 1.13 m above it, same
 * as outside.
 *
 * The approach stays on x = 0 (the counter's own centre line) so the final
 * frame is symmetric, per the reference photos.
 */
export const RECEPTION_KEYFRAMES: Keyframe[] = [
  { pos: [0, 1.85, -0.4], look: [0, 1.85, -3.0] }, // just inside, lobby opening up
  { pos: [0, 1.85, -4.0], look: [0, 1.75, -7.0] }, // crossing the rug towards the counter
  { pos: [0, 1.85, -5.0], look: [0, 1.75, -8.4] }, // resting a believable distance from the counter, bell in reach
];

/**
 * Door opening window, expressed in the SAME combined progress space as the
 * full journey below (not re-normalised per stage): the doors must be fully
 * open before the camera reaches their plane, so the window ends earlier,
 * once progress reaches the point corresponding to the first threshold
 * keyframe. It starts a little into the exterior approach rather than at the
 * very first keyframe, so the doors do not begin moving while the hotel is
 * still a distant silhouette.
 */
export const DOOR_OPEN_WINDOW: [number, number] = [0.62, 0.86];

/**
 * Combined path length so far (exterior + threshold), in the same straight-
 * line sense used for EXTERIOR_SCROLL_VH, kept at the same metres-per-screen
 * ratio (22.2 m / 7 vh ≈ 3.17 m/vh) used by the verified exterior. Extending
 * the scroll length in proportion to the added distance keeps the camera's
 * speed visually constant across the handoff, with no sudden acceleration at
 * the seam between stages.
 */
const METRES_PER_VH = 22.2 / EXTERIOR_SCROLL_VH;
const THRESHOLD_LENGTH_M = 7.8 - 2.3; // z of the last exterior keyframe to the last threshold keyframe
// Straight-line length of the reception leg (2.3 -> -0.4 -> -4.0 -> counter).
const RECEPTION_LENGTH_M = (2.3 - -0.4) + (-0.4 - -4.0) + (-4.0 - -5.0);
export const JOURNEY_SCROLL_VH =
  EXTERIOR_SCROLL_VH + THRESHOLD_LENGTH_M / METRES_PER_VH + RECEPTION_LENGTH_M / METRES_PER_VH;
