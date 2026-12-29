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
import { REDUCED_SWIPE, SidewaysGesture } from './sideways-gesture';
import { prefersReducedMotion, project, rubberband, spring, unrubberband } from './spring';

/** How things were when the finger went down. */
interface Swipe {
  /** Whether the row was sliding. */
  caught: boolean;
  /** Where the row would be without resistance at the ends. */
  startFinger: number;
  /** The page under the finger, which may be mid-slide to another. */
  from: number;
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
  private readonly gesture = new SidewaysGesture(this.el);
  private swipe: Swipe | null = null;
  private stopSpring: (() => void) | null = null;
  /** The row's position on screen, in px: every motion starts from here. */
  private x = 0;
  /** The page the row is on, or moving to. */
  private showing: number | null = null;
  private shownPages: unknown;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopSpring?.());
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
      this.swipe = null;
      this.gesture.drop();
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
    } else if (prefersReducedMotion()) {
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
      startFinger: this.toFinger(this.x),
      from: this.clampPage(Math.round(-this.x / this.step())),
    };
    this.gesture.start(event);
  }

  protected move(event: PointerEvent): void {
    const swipe = this.swipe;
    if (!swipe || !this.enabled()) return;
    const dx = this.gesture.move(event);
    if (dx === 'scroll') {
      // Not ours. Put back anything caught mid-slide.
      this.swipe = null;
      this.settle(0);
    } else if (dx !== null && !prefersReducedMotion()) {
      this.place(this.fromFinger(swipe.startFinger + dx));
    }
  }

  protected up(event: PointerEvent): void {
    const swipe = this.swipe;
    const end = this.gesture.end(event);
    if (!swipe || !end) return;
    this.swipe = null;
    if (end === 'tap') {
      // A tap that catches a slide only stops it, rather than tapping what's moving under it
      if (swipe.caught && event.type === 'pointerup') this.gesture.swallowClick();
      this.settle(0);
      return;
    }
    const { dx, velocity, cancelled } = end;
    const index = this.index();
    // Cancelled (the browser took over): back to the day selected
    let chosen = index;
    if (!cancelled) {
      if (prefersReducedMotion()) {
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
      if (!prefersReducedMotion()) {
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
    if (prefersReducedMotion()) {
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
