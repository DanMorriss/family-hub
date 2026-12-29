import { DestroyRef, inject } from '@angular/core';
import { VelocityTracker } from './spring';

/** How far a finger moves before the swipe decides whether it's sideways (ours) or a scroll. */
const SLOP = 10;
/** With Reduce Motion on nothing follows the finger, so a swipe is judged by distance alone. */
export const REDUCED_SWIPE = 50;

interface Press {
  pointerId: number;
  startX: number;
  startY: number;
  sideways: boolean;
  velocity: VelocityTracker;
}

/** How a sideways gesture ended. */
export interface SidewaysEnd {
  dx: number;
  /** Speed on release in px/s; 0 if cancelled, as its last position can't be trusted. */
  velocity: number;
  /** The browser took the pointer over, rather than the finger letting go. */
  cancelled: boolean;
}

/**
 * Tells a sideways swipe on an element from a scroll or a tap, and follows it: what
 * shared/page-swipe.ts and shared/swipe-back.ts have in common. Pass it the element's pointer
 * events. Make one in a directive's field initialisers, as it uses inject().
 */
export class SidewaysGesture {
  private press: Press | null = null;
  private ignoreClicksUntil = 0;

  constructor(private readonly el: HTMLElement) {
    const swallowClick = (event: MouseEvent) => {
      if (performance.now() < this.ignoreClicksUntil) {
        event.stopPropagation();
        event.preventDefault();
      }
    };
    // Capturing, so it's caught before the button under the finger hears it
    el.addEventListener('click', swallowClick, true);
    inject(DestroyRef).onDestroy(() => el.removeEventListener('click', swallowClick, true));
  }

  start(event: PointerEvent): void {
    this.press = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      sideways: false,
      velocity: new VelocityTracker(event.clientX, event.timeStamp),
    };
  }

  /**
   * How far the finger is from where it started, once it's a sideways swipe; 'scroll' when it
   * turns out not to be one, which ends it; null while undecided, or for another pointer.
   */
  move(event: PointerEvent): number | 'scroll' | null {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return null;
    const dx = event.clientX - press.startX;
    if (!press.sideways) {
      const dy = event.clientY - press.startY;
      if (Math.hypot(dx, dy) < SLOP) return null;
      if (Math.abs(dy) >= Math.abs(dx)) {
        this.press = null;
        return 'scroll';
      }
      press.sideways = true;
      try {
        // Keep following past the edge, and keep the release from tapping what's under it
        this.el.setPointerCapture(event.pointerId);
      } catch {
        // A pointer the browser doesn't know (tests); events still arrive while over it
      }
    }
    press.velocity.add(event.clientX, event.timeStamp);
    return dx;
  }

  /** For pointerup and pointercancel. 'tap' if it never moved; null for another pointer. */
  end(event: PointerEvent): SidewaysEnd | 'tap' | null {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return null;
    this.drop();
    if (!press.sideways) return 'tap';
    const cancelled = event.type !== 'pointerup';
    return {
      dx: event.clientX - press.startX,
      velocity: cancelled ? 0 : press.velocity.velocity(event.clientX, event.timeStamp),
      cancelled,
    };
  }

  /** Lets go of the gesture in progress, if any. */
  drop(): void {
    const press = this.press;
    this.press = null;
    if (press && this.el.hasPointerCapture(press.pointerId)) {
      this.el.releasePointerCapture(press.pointerId);
    }
  }

  /** The click about to follow isn't a tap on what's under the finger. */
  swallowClick(): void {
    this.ignoreClicksUntil = performance.now() + 400;
  }
}
