import * as THREE from 'three';
import { clamp, smoothstep } from './math';

/** A reference viewpoint: where the camera is and what it is looking at. */
export interface Keyframe {
  pos: [number, number, number];
  look: [number, number, number];
}

const toVec = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);

/**
 * Moves the camera along a smooth spline built from reference keyframes.
 *
 * The keyframes are *waypoints*, not scenes: the camera is never "at" a
 * keyframe in a special way, it simply passes through them. Two Catmull-Rom
 * splines (one for position, one for the look-at target) are sampled with the
 * same parameter, so position and orientation always change together.
 *
 * Speed: progress is converted to *arc length*, so equal scroll distance
 * covers equal real distance regardless of how the waypoints are spaced.
 */
export class CameraRig {
  private readonly pos: THREE.CatmullRomCurve3;
  private readonly look: THREE.CatmullRomCurve3;
  private readonly p = new THREE.Vector3();
  private readonly l = new THREE.Vector3();

  constructor(
    keyframes: Keyframe[],
    /** Fraction of the journey over which speed ramps from 0 to full. */
    private readonly accelWindow = 0.06,
  ) {
    this.pos = new THREE.CatmullRomCurve3(keyframes.map((k) => toVec(k.pos)), false, 'centripetal');
    this.look = new THREE.CatmullRomCurve3(keyframes.map((k) => toVec(k.look)), false, 'centripetal');
  }

  /**
   * Gentle start without a visible "ease" at every point of the journey.
   *
   * Speed ramps linearly 0 -> 1 over the first `w` of progress, then stays
   * constant. Integrating that gives a position curve that is continuous in
   * both position AND velocity, so there is no jolt when the ramp ends.
   * (The end of the journey is left un-eased on purpose: the next section of the
   * hotel continues from there, and a stop-start at every boundary would break
   * the feeling of one continuous space.)
   */
  private shape(u: number): number {
    const w = this.accelWindow;
    const raw = u < w ? (u * u) / (2 * w) : w / 2 + (u - w);
    return raw / (1 - w / 2);
  }

  apply(camera: THREE.PerspectiveCamera, progress: number, aspect: number): void {
    const u = clamp(progress, 0, 1);
    const s = clamp(this.shape(u), 0, 1);

    // Arc-length fraction -> curve parameter. (The 2nd argument is an optional
    // absolute distance; 0 means "use the fraction `s`".)
    const t = this.pos.getUtoTmapping(s, 0);
    this.pos.getPoint(t, this.p);
    this.look.getPoint(t, this.l);

    // Portrait screens see less sideways, so every rest point (exterior
    // gate, threshold, reception counter) needs to sit a bit further back on
    // a narrow viewport. But a flat offset tuned for the open forecourt (tens
    // of metres across) is far too large once the camera is inside the much
    // smaller reception room (a few metres across) — it pushes the camera
    // straight back out through the doorway. So the offset is scaled down as
    // the journey moves from the open exterior (full offset) into the
    // enclosed interior (a small fraction of it), using the same progress
    // value already used elsewhere to mark that handoff.
    if (aspect < 1) {
      const exteriorRamp = smoothstep(0, 0.08, u) * (1 - smoothstep(0.634, 0.791, u));
      const interiorRamp = smoothstep(0.634, 0.791, u);
      // 16 m suits the open forecourt; the reception room is only a few
      // metres across, so its own pull-back is a much smaller constant,
      // tuned against the final counter shot rather than reused from the
      // exterior.
      this.p.z += (1 - aspect) * (16 * exteriorRamp + 2.2 * interiorRamp);
    }

    camera.position.copy(this.p);
    camera.lookAt(this.l);
  }
}
