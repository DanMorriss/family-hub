import { DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationError, Router } from '@angular/router';
import { PHONE } from './media';
import { REDUCED_SWIPE, SidewaysGesture } from './sideways-gesture';
import {
  SpringOptions,
  prefersReducedMotion,
  project,
  rubberband,
  spring,
  unrubberband,
} from './spring';

/** The left edge of the screen is the phone's own, for its swipe back. */
const EDGE = 24;

/** Where a sideways swipe is for something else: moving a caret or a slider, say. */
const OWNS_SWIPES = 'input, textarea, select, dialog, [contenteditable]';

/**
 * Closes a page on a phone by swiping it off to the right, the way it came. The page follows the
 * finger 1:1 as a sheet of the page's colour (styles/swipe.css), and on release springs back or
 * carries on off the screen at the finger's speed, whichever the flick was heading for.
 * `swipedBack` then says to go back. The change of page picks the picture up from where it is
 * (page-transition.ts), so it carries on moving over the page it uncovers.
 *
 * Up and down still scroll. With Reduce Motion on nothing follows the finger: a clear swipe just
 * goes back. It's an extra: the page needs a link back too.
 */
@Directive({
  selector: '[appSwipeBack]',
  host: {
    class: 'swipe-back',
    '(pointerdown)': 'down($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'up($event)',
    '(pointercancel)': 'up($event)',
    '(document:scroll)': 'onScroll()',
  },
})
export class SwipeBack {
  readonly swipedBack = output<void>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly gesture = new SidewaysGesture(this.el);
  private stopSpring: (() => void) | null = null;
  /** How far right the page is, in px: every motion starts from here. */
  private x = 0;
  /** Where the page would be without resistance, when the finger went down. */
  private startFinger = 0;
  private caught = false;
  /** On its way off, with the page under it being fetched. */
  private leaving = false;
  /** Where the window was scrolled to as it set off. */
  private scrollY = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopSpring?.());
    // Couldn't go back after all (offline, say, with that page not downloaded yet)
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (!this.leaving) return;
        if (!(event instanceof NavigationError || event instanceof NavigationCancel)) return;
        this.leaving = false;
        this.el.classList.remove('swiped-away');
        this.springTo(0, 0);
      });
  }

  protected down(event: PointerEvent): void {
    if (this.leaving || !event.isPrimary || event.pointerType !== 'touch') return;
    if (!matchMedia(PHONE).matches || event.clientX < EDGE) return;
    if (this.isForSomethingElse(event.target as Element)) return;
    // Caught springing back: it stops under the finger
    this.caught = this.stopSpring !== null;
    this.stop();
    this.startFinger = this.x >= 0 ? this.x : -unrubberband(-this.x, this.width());
    this.gesture.start(event);
  }

  protected move(event: PointerEvent): void {
    const dx = this.gesture.move(event);
    if (dx === 'scroll') this.springTo(0, 0);
    else if (dx !== null && !prefersReducedMotion()) {
      const finger = this.startFinger + dx;
      // There's nothing to the left, so it resists
      this.place(finger >= 0 ? finger : -rubberband(-finger, this.width()));
    }
  }

  protected up(event: PointerEvent): void {
    const end = this.gesture.end(event);
    if (!end) return;
    if (end === 'tap') {
      // A tap that catches the page only stops it, rather than tapping what's moving under it
      if (this.caught) this.gesture.swallowClick();
      this.springTo(0, 0);
      return;
    }
    this.gesture.swallowClick();
    const { dx, velocity, cancelled } = end;
    if (prefersReducedMotion()) {
      if (!cancelled && dx >= REDUCED_SWIPE) this.leave();
      return;
    }
    // Where the flick is heading, not where the finger let go
    if (!cancelled && this.x > 0 && this.x + project(velocity) > this.width() / 2) {
      this.slideOff(velocity);
    } else {
      this.springTo(0, velocity);
    }
  }

  /** Going back, the browser scrolls to where the other page was left: this one stays put. */
  protected onScroll(): void {
    if (this.leaving && this.x) this.place(this.x);
  }

  private slideOff(velocity: number): void {
    // How long the picture takes to go the rest of the way, for the ease in
    // page-transitions.css, which sets off at 2.25 times its average speed
    const seconds = (2.25 * (this.width() - this.x)) / Math.max(velocity, 1);
    this.el.ownerDocument.documentElement.style.setProperty(
      '--swipe-time',
      `${Math.min(0.3, Math.max(0.15, seconds))}s`,
    );
    this.el.classList.add('swiped-away');
    this.scrollY = scrollY;
    // Until the browser has its picture, it moves itself
    this.springTo(this.width(), velocity, { response: 0.3 });
    this.leave();
  }

  private leave(): void {
    this.leaving = true;
    this.swipedBack.emit();
  }

  private springTo(to: number, velocity: number, options?: SpringOptions): void {
    this.stop();
    if (this.x === to) return;
    this.stopSpring = spring(
      this.x,
      to,
      velocity,
      (x) => this.place(x),
      () => (this.stopSpring = null),
      options,
    );
  }

  private stop(): void {
    this.stopSpring?.();
    this.stopSpring = null;
  }

  private place(x: number): void {
    this.x = x;
    const y = this.leaving ? scrollY - this.scrollY : 0;
    this.el.style.transform = x ? `translate3d(${x}px, ${y}px, 0)` : '';
    this.el.classList.toggle('swiping-back', x !== 0);
  }

  private width(): number {
    return this.el.ownerDocument.documentElement.clientWidth;
  }

  private isForSomethingElse(target: Element): boolean {
    if (target.closest(OWNS_SWIPES)) return true;
    for (let el: Element | null = target; el && el !== this.el; el = el.parentElement) {
      const scrolls = /auto|scroll/.test(getComputedStyle(el).overflowX);
      if (scrolls && el.scrollWidth > el.clientWidth) return true;
    }
    return false;
  }
}
