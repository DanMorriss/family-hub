import { DestroyRef, inject } from '@angular/core';
import { prefersReducedMotion, spring } from './spring';

/**
 * Glides elements to where a re-order has put them, instead of jumping (FLIP: note where each
 * one is First, let the change render to its Last place, Invert the difference with a
 * transform, and Play it back to nothing on a spring). A row still moving when the order
 * changes again carries on from where it is on screen. With Reduce Motion on, rows that moved
 * fade in at their new place instead.
 *
 * Create it in an injection context, so it stops when the component goes.
 */
export class Flip {
  private before = new Map<HTMLElement, number>();
  private readonly running = new Map<HTMLElement, () => void>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Before the change: where each element is on screen now, mid-motion included. */
  first(elements: Iterable<HTMLElement>): void {
    this.before = new Map([...elements].map((el) => [el, el.getBoundingClientRect().top]));
  }

  /** Once the change has rendered: everything that moved, moves there smoothly. */
  play(): void {
    const reduced = prefersReducedMotion();
    for (const [el, top] of this.before) {
      this.running.get(el)?.();
      this.running.delete(el);
      el.style.transform = '';
      if (!el.isConnected) continue;
      const offset = top - el.getBoundingClientRect().top;
      if (Math.abs(offset) < 1) continue;
      if (reduced) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
        continue;
      }
      // Apple's spring for moving something to a new place: no overshoot, response 0.4 s
      const move = (y: number) => (el.style.transform = y ? `translateY(${y}px)` : '');
      move(offset);
      this.running.set(
        el,
        spring(offset, 0, 0, move, () => this.running.delete(el), { response: 0.4 }),
      );
    }
    this.before.clear();
  }

  private stop(): void {
    this.running.forEach((stop) => stop());
    this.running.clear();
  }
}
