import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
} from '@angular/core';
import { PHONE } from './media';
import { prefersReducedMotion } from './spring';

/** Forward (what's next comes in from the right) or back. */
export type SlideDirection = 1 | -1;

/** In px. A phone's page goes all the way across; anything else, a short way as it fades. */
const SHORT = { page: 48, text: 24 };
/** Between a phone's page and the next, as there is between the planner's days. */
const GAP = 16;
/** As for changing page (styles/page-transitions.css). */
const TIMING = { duration: 300, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

/**
 * Slides an element's old contents out to one side as its new ones come in from the other, as
 * for changing week. Call `slide()` just before the change: a copy of how it looks, which can't
 * be used or read, is left behind to move away. Called again on the way, everything carries on
 * from where it is. With Reduce Motion on, the new contents fade in.
 *
 * Its parent must be positioned, and for a 'page' have the class `slide-window`
 * (styles/swipe.css).
 */
@Directive({ selector: '[appSideSlide]', exportAs: 'appSideSlide' })
export class SideSlide {
  /** What's moving: most of the page, or a few words. */
  readonly appSideSlide = input.required<'page' | 'text'>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly copies = new Set<HTMLElement>();
  private motion?: Animation;
  private direction?: SlideDirection;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.copies.forEach((copy) => copy.remove()));
  }

  slide(direction: SlideDirection): void {
    if (prefersReducedMotion()) {
      this.afterChange(() => this.move([{ opacity: 0 }, { opacity: 1 }], 150, 'ease-out'));
      return;
    }
    // Turned round on the way: what was leaving is what's coming back, from the same place
    if (direction !== this.direction) this.copies.forEach((copy) => this.remove(copy));
    this.direction = direction;
    const page = this.appSideSlide();
    const across = page === 'page' && matchMedia(PHONE).matches;
    const distance = direction * (across ? this.el.offsetWidth + GAP : SHORT[page]);
    const faded = across ? 1 : 0;
    const { transform, opacity } = getComputedStyle(this.el);
    const x = new DOMMatrix(transform).m41;
    const copy = this.leaveCopy();
    copy.style.transform = `translateX(${x}px)`;
    copy.style.opacity = opacity;
    // Once the new contents are there: until then the copy is over the old ones, in step
    this.afterChange(() => {
      const leaving = copy.animate(
        [
          { transform: `translateX(${x}px)`, opacity },
          { transform: `translateX(${-distance}px)`, opacity: faded },
        ],
        { ...TIMING, fill: 'forwards' },
      );
      leaving.onfinish = () => this.remove(copy);
      this.move([
        { transform: `translateX(${x + distance}px)`, opacity: faded },
        { transform: 'none', opacity: 1 },
      ]);
    });
  }

  private move(frames: Keyframe[], duration = TIMING.duration, easing = TIMING.easing): void {
    this.motion?.cancel();
    this.motion = this.el.animate(frames, { duration, easing });
  }

  private afterChange(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }

  private leaveCopy(): HTMLElement {
    const { offsetLeft, offsetTop, offsetWidth } = this.el;
    const copy = this.el.cloneNode(true) as HTMLElement;
    for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id');
    copy.inert = true;
    copy.ariaHidden = 'true';
    copy.classList.add('slide-copy');
    Object.assign(copy.style, {
      left: `${offsetLeft}px`,
      top: `${offsetTop}px`,
      width: `${offsetWidth}px`,
    });
    // Room for the taller of the two while both show
    const parent = this.el.parentElement!;
    if (this.appSideSlide() === 'page') parent.style.minHeight = `${parent.offsetHeight}px`;
    this.el.after(copy);
    this.copies.add(copy);
    return copy;
  }

  private remove(copy: HTMLElement): void {
    copy.remove();
    this.copies.delete(copy);
    if (!this.copies.size) this.el.parentElement!.style.minHeight = '';
  }
}
