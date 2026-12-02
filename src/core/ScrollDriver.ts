import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { damp } from './math';

/**
 * Turns the page's native scroll position into a journey progress value 0..1.
 *
 * Two numbers matter:
 *  - `target`  : exactly where the scrollbar / finger says we should be.
 *  - `current` : where the camera actually is. It chases `target` with
 *                exponential damping every frame.
 *
 * Why not use ScrollTrigger's own `scrub: 0.6`? Its smoothing is a time-based
 * tween that restarts on every scroll event, which feels laggy for fast flicks
 * and is not frame-rate independent. Keeping the raw value from ScrollTrigger and
 * smoothing it ourselves lets us tune responsiveness explicitly (and make it
 * snappier for reduced motion) without hijacking native scrolling.
 *
 * Native scrolling is kept on purpose: touch momentum, keyboard (arrows, space,
 * Page Down) and assistive technology keep working for free.
 */
export class ScrollDriver {
  target = 0;
  current = 0;
  private readonly trigger: ScrollTrigger;

  constructor(space: HTMLElement, totalViewportHeights: number) {
    // Document height = one viewport + the travel distance, so the scrollable
    // range is exactly `totalViewportHeights` screens long.
    space.style.height = `calc(100vh + ${totalViewportHeights * 100}vh)`;

    // Ignore the small resizes caused by mobile browser toolbars showing/hiding.
    ScrollTrigger.config({ ignoreMobileResize: true });

    this.trigger = ScrollTrigger.create({
      trigger: space,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        this.target = self.progress;
      },
    });

    ScrollTrigger.refresh();
    // If the browser restored a scroll position, start there instead of
    // animating a long way from 0 on load.
    this.target = this.trigger.progress;
    this.current = this.target;
  }

  /** Advance smoothing by `dt` seconds. Returns the smoothed progress. */
  update(dt: number, lambda: number): number {
    this.current = damp(this.current, this.target, lambda, dt);
    if (Math.abs(this.target - this.current) < 1e-5) this.current = this.target;
    return this.current;
  }
}
