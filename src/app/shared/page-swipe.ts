import {
  DestroyRef,
  Directive,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { REDUCED_MOTION } from './media';
import { VelocityTracker, project, rubberband, spring, unrubberband } from './spring';

/** How far a finger moves before the swipe decides whether it's sideways (ours) or a scroll. */
const SLOP = 10;
/** With Reduce Motion on nothing follows the finger, so a swipe is judged by distance alone. */
const REDUCED_SWIPE = 50;

interface Swipe {
  /** Whether the row was sliding when the finger went down. */
  caught: boolean;
  pointerId: number;
  startX: number;
  startY: number;
  /** Where the row would be without resistance at the ends, when the finger went down. */
  startFinger: number;
  /** The page under the finger when it went down, which may be mid-slide to another. */
  from: number;
  sideways: boolean;
  velocity: VelocityTracker;
}

/**
 * Pages through a row of equal-width pages by swiping, like a phone's photo viewer. The host
 * is the window onto the row, and its first child is the row. The row follows the finger
 * 1:1 once it has moved sideways, resists past the first and last pages, and on release
 * springs to the page the flick was heading for, at the finger's speed. Vertical swipes are
 * left to the page to scroll. With Reduce Motion on, pages change without sliding.
 *
 * `index` says which page shows; `swiped` says which page a swipe chose. Off (`enabled`
 * false), the row isn't moved at all.
 */
@Directive({
  selector: '[appPageSwipe]',
  host: {
    '(pointerdown)': 'down($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'up($event)',
    '(pointercancel)': 'up($event)',
    '(window:resize)': 'onResize()',
  },
})
export class PageSwipe {
  readonly index = input.required<number>();
  readonly count = input.required<number>();
  readonly enabled = input(true);
  /** A new set of pages (another week): show it in place, rather than sliding across. */
  readonly pages = input<unknown>();
  readonly swiped = output<number>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private swipe: Swipe | null = null;
  private stopSpring: (() => void) | null = null;
  /** The row's position on screen, in px: every motion starts from here. */
  private x = 0;
  /** The page the row is on, or moving to. */
  private showing: number | null = null;
  private shownPages: unknown;
  /** A tap that catches a slide only stops it, rather than tapping what's moving under it. */
  private ignoreClicksUntil = 0;

  constructor() {
    const swallowClick = (event: MouseEvent) => {
      if (performance.now() < this.ignoreClicksUntil) {
        event.stopPropagation();
        event.preventDefault();
      }
    };
    // Capturing, so it's caught before the button under the finger hears it
    this.el.addEventListener('click', swallowClick, true);
    inject(DestroyRef).onDestroy(() => {
      this.stopSpring?.();
      this.el.removeEventListener('click', swallowClick, true);
    });
    afterRenderEffect(() => {
      const index = this.index();
      const enabled = this.enabled();
      const pages = this.pages();
      untracked(() => this.follow(index, enabled, pages));
    });
  }

  private follow(index: number, enabled: boolean, pages: unknown): void {
    if (!enabled) {
      // Gone wide, even mid-swipe: the row goes back to being an ordinary layout
      this.drop();
      this.stop();
      this.showing = null;
      this.place(0);
      return;
    }
    if (pages !== this.shownPages) {
      this.shownPages = pages;
      this.showing = null;
    }
    if (this.showing === index) return;
    const first = this.showing === null;
    this.showing = index;
    if (first) {
      this.stop();
      this.place(this.restingX());
    } else if (matchMedia(REDUCED_MOTION).matches) {
      this.stop();
      this.place(this.restingX());
      this.row().animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
    } else {
      this.settle(0);
    }
  }

  protected down(event: PointerEvent): void {
    if (!this.enabled() || !event.isPrimary || event.button !== 0) return;
    // Caught mid-slide: it stops under the finger
    const caught = this.stopSpring !== null;
    this.stop();
    this.swipe = {
      caught,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startFinger: this.toFinger(this.x),
      from: this.clampPage(Math.round(-this.x / this.step())),
      sideways: false,
      velocity: new VelocityTracker(event.clientX, event.timeStamp),
    };
  }

  protected move(event: PointerEvent): void {
    const swipe = this.swipe;
    if (!swipe || event.pointerId !== swipe.pointerId || !this.enabled()) return;
    const dx = event.clientX - swipe.startX;
    if (!swipe.sideways) {
      const dy = event.clientY - swipe.startY;
      if (Math.hypot(dx, dy) < SLOP) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        // A scroll: not ours. Put back anything caught mid-slide.
        this.swipe = null;
        this.settle(0);
        return;
      }
      swipe.sideways = true;
      try {
        // Keep following past the edge, and keep the release from tapping what's under it
        this.el.setPointerCapture(event.pointerId);
      } catch {
        // A pointer the browser doesn't know (tests); events still arrive while over the row
      }
    }
    swipe.velocity.add(event.clientX, event.timeStamp);
    if (!matchMedia(REDUCED_MOTION).matches) this.place(this.fromFinger(swipe.startFinger + dx));
  }

  protected up(event: PointerEvent): void {
    const swipe = this.swipe;
    if (!swipe || event.pointerId !== swipe.pointerId) return;
    this.drop();
    if (!swipe.sideways) {
      if (swipe.caught && event.type === 'pointerup') {
        this.ignoreClicksUntil = performance.now() + 400;
      }
      this.settle(0);
      return;
    }
    // A cancelled pointer's last position can't be trusted
    const velocity =
      event.type === 'pointerup' ? swipe.velocity.velocity(event.clientX, event.timeStamp) : 0;
    const index = this.index();
    // Cancelled (the browser took over): back to the day selected
    let chosen = index;
    if (event.type === 'pointerup') {
      if (matchMedia(REDUCED_MOTION).matches) {
        const dx = event.clientX - swipe.startX;
        chosen = swipe.from - Math.sign(dx) * Number(Math.abs(dx) >= REDUCED_SWIPE);
      } else {
        // Where the flick is heading, not where the finger let go; one page at a time
        const heading = Math.round(-(this.x + project(velocity)) / this.step());
        chosen = Math.min(swipe.from + 1, Math.max(swipe.from - 1, heading));
      }
      chosen = this.clampPage(chosen);
    }
    if (chosen === index) {
      this.settle(velocity);
    } else {
      // With Reduce Motion on, the page changes as for a tap on a tab, once index follows
      if (!matchMedia(REDUCED_MOTION).matches) {
        this.showing = chosen;
        this.settle(velocity);
      }
      this.swiped.emit(chosen);
    }
  }

  /** Springs to the page showing, carrying on at `velocity` px/s. */
  private settle(velocity: number): void {
    this.stop();
    if (!this.enabled()) {
      this.place(0);
      return;
    }
    const to = this.restingX();
    if (matchMedia(REDUCED_MOTION).matches) {
      this.place(to);
      return;
    }
    this.stopSpring = spring(
      this.x,
      to,
      velocity,
      (x) => this.place(x),
      () => (this.stopSpring = null),
      { response: 0.35 },
    );
  }

  /** Lets go of the swipe in progress, if any. */
  private drop(): void {
    const swipe = this.swipe;
    this.swipe = null;
    if (swipe && this.el.hasPointerCapture(swipe.pointerId)) {
      this.el.releasePointerCapture(swipe.pointerId);
    }
  }

  private stop(): void {
    this.stopSpring?.();
    this.stopSpring = null;
  }

  protected onResize(): void {
    if (this.showing === null) return;
    this.stop();
    this.place(this.restingX());
  }

  private clampPage(page: number): number {
    return Math.min(this.count() - 1, Math.max(0, page));
  }

  private restingX(): number {
    return this.enabled() ? -(this.showing ?? this.index()) * this.step() : 0;
  }

  protected place(x: number): void {
    this.x = x;
    this.row().style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  }

  private row(): HTMLElement {
    return this.el.firstElementChild as HTMLElement;
  }

  /** From one page to the next, gap included. */
  private step(): number {
    const [a, b] = Array.from(this.row().children) as HTMLElement[];
    return b ? b.offsetLeft - a.offsetLeft : this.el.clientWidth;
  }

  private bounds(): [number, number] {
    return [-(this.count() - 1) * this.step(), 0];
  }

  /** Past either end the row moves less than the finger. */
  private fromFinger(finger: number): number {
    const [min, max] = this.bounds();
    const width = this.el.clientWidth;
    if (finger > max) return max + rubberband(finger - max, width);
    if (finger < min) return min - rubberband(min - finger, width);
    return finger;
  }

  private toFinger(x: number): number {
    const [min, max] = this.bounds();
    const width = this.el.clientWidth;
    if (x > max) return max + unrubberband(x - max, width);
    if (x < min) return min - unrubberband(min - x, width);
    return x;
  }
}
