import { DestroyRef, Directive, ElementRef, effect, inject, input, untracked } from '@angular/core';
import { PHONE } from './media';
import {
  SpringOptions,
  VelocityTracker,
  prefersReducedMotion,
  project,
  rubberband,
  spring,
  unrubberband,
} from './spring';

/** How far the sheet can be pulled up past its resting place, roughly. */
const STRETCH = 120;

interface Drag {
  pointerId: number;
  startY: number;
  startOffset: number;
  velocity: VelocityTracker;
}

/**
 * Opens and closes a modal <dialog> with motion: on a phone it rises from the bottom as a
 * sheet, which can be dragged down or flicked away by its top edge; on wider screens it fades
 * in. Closing is immediate as far as the page is concerned (focus returns at once); a copy
 * that can't be used or read stays on screen while it moves away.
 *
 * Use `open()` and `dismiss()` instead of showModal() and close(), or bind `[sheetOpen]` to
 * open and dismiss it as a value changes. A click on the dimmed
 * background dismisses it too. The template marks the drag area with `.sheet-grabber`; the
 * dialog's heading can be dragged too.
 */
@Directive({
  selector: 'dialog[appSheet]',
  host: {
    '(pointerdown)': 'grab($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'release($event)',
    '(pointercancel)': 'release($event)',
    '(cancel)': 'onCancel($event)',
    '(click)': 'onClick($event)',
  },
})
export class Sheet {
  /** Opens or dismisses it to match; leave it unbound to call open() and dismiss() instead. */
  readonly sheetOpen = input<boolean>();
  private readonly el = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  private stopSpring: (() => void) | null = null;
  private fade: Animation | null = null;
  private drag: Drag | null = null;
  /** How far down the sheet is, in px: the value on screen, which every motion starts from. */
  private y = 0;
  private height = 1;
  /**
   * Pressing the handle captures the pointer, so the click that follows lands on the dialog
   * itself, as a click on the backdrop does: ignore that one.
   */
  private ignoreClicksUntil = 0;
  /**
   * Whether the press began on the sheet: let go outside it, as when dragging a map or selecting
   * text, its click lands on the dialog too, and isn't one on the backdrop.
   */
  private pressedInside = false;

  constructor() {
    effect(() => {
      const wanted = this.sheetOpen();
      if (wanted === undefined) return;
      untracked(() => (wanted ? this.open() : this.dismiss()));
    });
    // Leaving the page mid-motion stops it
    inject(DestroyRef).onDestroy(() => this.stopMotion());
  }

  open(): void {
    if (this.el.open) return;
    this.stopMotion();
    // Opened again while still leaving: come back from where it is, not from the bottom
    const leaving = this.el.classList.contains('sheet-closing');
    this.el.classList.remove('sheet-closing');
    this.el.inert = false;
    this.el.showModal();
    if (prefersReducedMotion()) {
      this.fadeIn([{ opacity: 0 }, { opacity: 1 }]);
    } else if (matchMedia(PHONE).matches) {
      this.height = this.el.offsetHeight;
      this.setY(leaving ? Math.min(this.y, this.height) : this.height);
      this.springTo(0, 0);
    } else {
      this.fadeIn([
        { opacity: 0, transform: 'scale(0.96)' },
        { opacity: 1, transform: 'none' },
      ]);
    }
  }

  /** Closes now; then the sheet carries on from where it is, at `velocity` px/s if flicked. */
  dismiss(velocity = 0): void {
    if (!this.el.open) return;
    this.drag = null;
    this.stopMotion();
    this.height = this.el.offsetHeight;
    const sliding = matchMedia(PHONE).matches && !prefersReducedMotion();
    this.el.close();
    this.el.classList.add('sheet-closing');
    this.el.inert = true;
    const finish = () => {
      this.el.classList.remove('sheet-closing');
      this.el.inert = false;
      this.setY(0);
      this.fade = null;
    };
    if (sliding) {
      this.springTo(this.height, Math.max(velocity, 0), { response: 0.3 }, finish);
    } else {
      this.fade = this.el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 150,
        easing: 'ease-out',
      });
      this.fade.onfinish = finish;
    }
  }

  /** A click on the dialog element itself, rather than what's inside it, is on the backdrop. */
  protected onClick(event: MouseEvent): void {
    const pressedInside = this.pressedInside;
    this.pressedInside = false;
    if (event.target !== this.el || pressedInside) return;
    if (performance.now() >= this.ignoreClicksUntil) this.dismiss();
  }

  protected onCancel(event: Event): void {
    // A file picker in the sheet says it was cancelled the same way
    if (event.target !== this.el) return;
    // Escape: leave the same way as the Cancel button
    event.preventDefault();
    this.dismiss();
  }

  protected grab(event: PointerEvent): void {
    this.pressedInside = event.target !== this.el;
    const handle = (event.target as Element).closest('.sheet-grabber, h2');
    // One in a sheet opened from this one moves that one
    if (handle?.closest('dialog') !== this.el) return;
    if (!this.el.open || event.button !== 0 || !matchMedia(PHONE).matches) return;
    // Catch it wherever it is, even mid-animation
    this.stopMotion();
    this.height = this.el.offsetHeight;
    try {
      // Keeps following the finger past the sheet's edge
      this.el.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser doesn't know (tests); events still arrive while over the sheet
    }
    this.drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      // Where the finger would be without the resistance, if it's being pulled up
      startOffset: this.y >= 0 ? this.y : -unrubberband(-this.y, STRETCH),
      velocity: new VelocityTracker(event.clientY, event.timeStamp),
    };
  }

  protected move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const wanted = drag.startOffset + event.clientY - drag.startY;
    // Down follows the finger; up resists, as there's nowhere further to go
    this.setY(wanted >= 0 ? wanted : -rubberband(-wanted, STRETCH));
    drag.velocity.add(event.clientY, event.timeStamp);
  }

  protected release(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.drag = null;
    this.ignoreClicksUntil = performance.now() + 400;
    if (this.el.hasPointerCapture(event.pointerId)) this.el.releasePointerCapture(event.pointerId);
    // A cancelled pointer's last position can't be trusted
    const velocity =
      event.type === 'pointerup' ? drag.velocity.velocity(event.clientY, event.timeStamp) : 0;
    // Decide by where the gesture is heading, so a quick flick dismisses
    if (event.type === 'pointerup' && this.y + project(velocity) > this.height / 2) {
      this.dismiss(velocity);
    } else {
      this.springTo(0, velocity, { dampingRatio: 0.85, response: 0.3 });
    }
  }

  private springTo(
    to: number,
    velocity: number,
    options: SpringOptions = {},
    done?: () => void,
  ): void {
    this.stopSpring?.();
    this.stopSpring = spring(
      this.y,
      to,
      velocity,
      (y) => this.setY(y),
      () => {
        this.stopSpring = null;
        done?.();
      },
      options,
    );
  }

  private fadeIn(keyframes: Keyframe[]): void {
    this.fade = this.el.animate(keyframes, { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }

  private stopMotion(): void {
    this.stopSpring?.();
    this.stopSpring = null;
    this.fade?.cancel();
    this.fade = null;
  }

  private setY(y: number): void {
    this.y = y;
    this.el.style.transform = y ? `translate3d(0, ${y}px, 0)` : '';
    // The dimmed background fades as the sheet goes
    const shown = Math.min(1, Math.max(0, 1 - y / this.height));
    this.el.style.setProperty('--sheet-shown', String(shown));
  }
}
