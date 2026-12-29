import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { prefersReducedMotion } from './spring';

/** How far it stretches towards where it's going, then squashes against it, of its own width. */
const STRETCH = 1.2;
const SQUASH = 0.85;
/** How much taller it gets while squashed. */
const TALLER = 1.06;
const DURATION = 440;
/** Sent somewhere else on the way: it's already moving, so there's no stretch to begin with. */
const REDIRECTED = 320;
const FADE = 150;

/** Where the bubble is within its parent, in px. `tall` is how far its height is stretched. */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  tall: number;
}

/**
 * The bubble behind the current link of a row of tabs. Put it in a positioned element round the
 * links: it goes behind whichever has aria-current. When that changes it stretches towards the
 * new one, travels there, squashes up as it arrives and settles, or carries on from where it is
 * if it's already moving. With none current it fades away. With Reduce Motion on it only fades.
 *
 * Only `transform` and `opacity` are animated, by the browser itself (Web Animations), so it
 * stays smooth while a new page renders. How it looks is up to the stylesheet of the tabs.
 */
@Component({
  selector: 'app-tab-bubble',
  template: '',
  styles: `
    :host {
      position: absolute;
      top: 0;
      left: 0;
      opacity: 0;
      transform-origin: 0 50%;
      pointer-events: none;
    }
  `,
  host: { 'aria-hidden': 'true' },
})
export class TabBubble {
  /** Whatever says which tab is current (its path): the bubble looks again when it changes. */
  readonly current = input.required<string | undefined>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Where it is, or is on its way to. Undefined until it has first been shown. */
  private rest?: Box;
  private motion?: Animation;
  private fading?: Animation;

  constructor() {
    // Turning the phone, a tab appearing and a font loading all move the tabs. (Observing also
    // calls back once at the start, when nothing has moved.)
    const sizes = new ResizeObserver(() => this.follow(this.motion?.playState === 'running'));
    inject(DestroyRef).onDestroy(() => sizes.disconnect());
    afterRenderEffect(() => {
      this.current();
      untracked(() => {
        this.follow(true);
        sizes.disconnect();
        sizes.observe(this.el.parentElement!);
        const link = this.link();
        if (link) sizes.observe(link);
      });
    });
  }

  private link(): Element | null {
    return this.el.parentElement!.querySelector('[aria-current]');
  }

  private follow(animate: boolean): void {
    const to = this.target();
    const opacity = Number(getComputedStyle(this.el).opacity);
    if (!to) {
      this.fade(opacity, 0);
      return;
    }
    const { rest } = this;
    const leaving = this.el.style.opacity === '0';
    if (rest && !leaving && sameBox(rest, to)) return;

    const from = rest && this.onScreen(rest);
    const moving = this.motion?.playState === 'running';
    this.place(to);
    if (!from || !animate) {
      this.fade(1, 1);
    } else if (!opacity || prefersReducedMotion()) {
      this.fade(0, 1);
    } else {
      this.motion = this.el.animate(moving ? redirected(from, to) : journey(from, to), {
        duration: moving ? REDIRECTED : DURATION,
      });
      this.fade(opacity, 1);
    }
  }

  /** Where the current link is; undefined with none, or where the bubble isn't used. */
  private target(): Box | undefined {
    const link = this.link();
    const parent = this.el.offsetParent;
    if (!link || !parent) return undefined;
    const outer = parent.getBoundingClientRect();
    const { left, top, width, height } = link.getBoundingClientRect();
    return {
      x: left - outer.left - parent.clientLeft,
      y: top - outer.top - parent.clientTop,
      width,
      height,
      tall: 1,
    };
  }

  /** Where it is on screen now, which mid-motion isn't where it rests. */
  private onScreen(rest: Box): Box {
    const { a, d, e } = new DOMMatrix(getComputedStyle(this.el).transform);
    return { ...rest, x: e, width: rest.width * a, tall: d };
  }

  private place(box: Box): void {
    this.rest = box;
    this.motion?.cancel();
    this.el.style.width = `${box.width}px`;
    this.el.style.height = `${box.height}px`;
    this.el.style.transform = `translate(${box.x}px, ${box.y}px)`;
  }

  private fade(from: number, to: number): void {
    this.fading?.cancel();
    this.el.style.opacity = `${to}`;
    if (from === to) return;
    this.fading = this.el.animate([{ opacity: from }, { opacity: to }], {
      duration: FADE,
      easing: 'ease-out',
    });
  }
}

/** Stretch (its back edge staying put), travel at its own size, squash against the far side. */
function journey(from: Box, to: Box): Keyframe[] {
  const right = to.x > from.x;
  const stretched = from.width * STRETCH;
  return [
    frame(to, from, 0, 'ease-out'),
    frame(
      to,
      { x: right ? from.x : from.x + from.width - stretched, width: stretched, tall: 1 },
      0.24,
      'ease-in',
    ),
    // Its back edge has caught up
    frame(to, { ...to, x: from.x + (to.x - from.x) * 0.4 }, 0.4, 'linear'),
    ...arrival(from, to, 0.66),
  ];
}

function redirected(from: Box, to: Box): Keyframe[] {
  return [frame(to, from, 0, 'linear'), ...arrival(from, to, 0.5)];
}

/** Gets there at `offset`, squashes, and settles. */
function arrival(from: Box, to: Box, offset: number): Keyframe[] {
  const width = to.width * SQUASH;
  const x = to.x > from.x ? to.x + to.width - width : to.x;
  return [
    frame(to, to, offset, 'ease-out'),
    frame(to, { x, width, tall: TALLER }, offset + (1 - offset) * 0.42, 'ease-in-out'),
    frame(to, to, 1),
  ];
}

/** The bubble, laid out at `rest`, made to look as if it were at `x` and `width`. */
function frame(
  rest: Box,
  { x, width, tall }: Pick<Box, 'x' | 'width' | 'tall'>,
  offset: number,
  easing = 'linear',
): Keyframe {
  return {
    offset,
    easing,
    transform: `translate(${x}px, ${rest.y}px) scale(${width / rest.width}, ${tall})`,
  };
}

const sameBox = (a: Box, b: Box) =>
  (['x', 'y', 'width', 'height'] as const).every((side) => Math.abs(a[side] - b[side]) < 0.1);
