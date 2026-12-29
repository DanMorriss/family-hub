import { DOCUMENT, DestroyRef, Directive, ElementRef, Service, inject, input } from '@angular/core';

/** In ms. How long a mouse rests on a button, or a finger is held on it, before it's named. */
const HOVER = 500;
const HOLD = 450;
/** How long the name stays once the finger lifts, and for a mouse on its way to the tooltip. */
const LINGER = 1500;
const GRACE = 150;
/** A finger that has moved this far, in px, is scrolling or dragging. */
const SLOP = 10;
/** Between the tooltip and its button, and the edges of the screen. */
const GAP = 8;
/** Keys that leave a tooltip be; any other uses the button, or something else. */
const QUIET_KEYS = ['Tab', 'Shift', 'Control', 'Alt', 'Meta'];

/** The one tooltip showing, if any. */
@Service()
export class Tooltips {
  /** Whether focus is moving by Tab, rather than put somewhere by the app or a tap. */
  tabbing = false;

  private readonly doc = inject(DOCUMENT);
  private host: HTMLElement | null = null;
  /** The button about to be named, which isn't yet. */
  private coming: HTMLElement | null = null;
  private bubble: HTMLElement | null = null;
  /** Showing as its button has focus, so it stays until that goes, wherever the mouse is. */
  private focused = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    this.doc.addEventListener('keydown', (event) => this.onKey(event), options);
    this.doc.addEventListener('pointerdown', (event) => this.onPress(event), options);
    // Reaching a button with Tab can scroll it into view
    this.doc.addEventListener('scroll', () => this.place(), options);
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      this.hide();
    });
  }

  /** Names the button after a while, or at once if another is named already. */
  showSoon(host: HTMLElement, text: string): void {
    if (this.focused && host === this.host) return;
    if (this.bubble) return this.show(host, text);
    clearTimeout(this.timer);
    this.coming = host;
    this.timer = setTimeout(() => this.show(host, text), HOVER);
  }

  show(host: HTMLElement, text: string, focused = false): void {
    this.hide();
    this.focused = focused;
    const bubble = this.doc.createElement('div');
    bubble.className = 'tooltip';
    bubble.textContent = text;
    // The button has its own name for screen readers, which says more
    bubble.ariaHidden = 'true';
    // In the top layer, over any sheet; and in the sheet, or it couldn't be pointed at
    bubble.popover = 'manual';
    (host.closest('dialog[open]') ?? this.doc.body).append(bubble);
    bubble.showPopover();
    bubble.addEventListener('pointerenter', () => clearTimeout(this.timer));
    bubble.addEventListener('pointerleave', () => this.hideSoon(host));
    this.host = host;
    this.bubble = bubble;
    this.place();
  }

  /** Hides this button's, giving a mouse time to reach it, or stops it if it's on its way. */
  hideSoon(host: HTMLElement, delay = GRACE): void {
    if (host === this.coming) this.hide();
    if (host !== this.host || this.focused) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), delay);
  }

  /** Hides this button's, or whichever is showing, or stops it if it's on its way. */
  hide(host?: HTMLElement): void {
    if (host && host !== this.host && host !== this.coming) return;
    clearTimeout(this.timer);
    this.bubble?.remove();
    this.bubble = this.host = this.coming = null;
    this.focused = false;
  }

  /** Above the button, where a finger doesn't cover it, or below if there's no room. */
  private place(): void {
    const { host, bubble } = this;
    if (!host || !bubble) return;
    const button = host.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble;
    const middle = button.left + button.width / 2 - width / 2;
    const furthest = this.doc.documentElement.clientWidth - width - GAP;
    const above = button.top - height - GAP;
    bubble.style.left = `${Math.max(GAP, Math.min(middle, furthest))}px`;
    bubble.style.top = `${above >= GAP ? above : button.bottom + GAP}px`;
  }

  /** Pressed, it's known what the button does; pressed elsewhere, it isn't wanted. */
  private onPress(event: Event): void {
    this.tabbing = false;
    if (!this.bubble?.contains(event.target as Node)) this.hide();
  }

  /** Escape hides the tooltip first, then closes the sheet it's in. */
  private onKey(event: KeyboardEvent): void {
    this.tabbing = event.key === 'Tab';
    if (QUIET_KEYS.includes(event.key)) return;
    if (event.key === 'Escape' && this.bubble) event.preventDefault();
    this.hide();
  }
}

/**
 * Names a button that's only an icon: when a mouse rests on it, when it's reached with Tab, and
 * when a finger is held on it, which then doesn't press it. Use it in place of `title`, which
 * phones and keyboards never show. The button still needs a name for screen readers.
 */
@Directive({
  selector: '[appTooltip]',
  host: {
    class: 'has-tooltip',
    '(pointerenter)': 'enter($event)',
    '(pointerleave)': 'leave($event)',
    '(pointerdown)': 'press($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'release()',
    '(pointercancel)': 'release()',
    // A swipe or drag that starts on it takes the finger over
    '(lostpointercapture)': 'release()',
    '(contextmenu)': 'menu($event)',
    '(focus)': 'focus()',
    '(blur)': 'tooltips.hide(el)',
  },
})
export class Tooltip {
  readonly appTooltip = input.required<string>();

  protected readonly tooltips = inject(Tooltips);
  protected readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Where a finger went down, while it's there. */
  private finger: { x: number; y: number } | null = null;
  private holding?: ReturnType<typeof setTimeout>;
  /** Held long enough for the name, so the click that follows isn't meant. */
  private held = false;

  constructor() {
    // On its way down, before the button's own click
    this.el.addEventListener('click', (event) => this.click(event), { capture: true });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.holding);
      this.tooltips.hide(this.el);
    });
  }

  protected enter(event: PointerEvent): void {
    if (event.pointerType !== 'touch') this.tooltips.showSoon(this.el, this.appTooltip());
  }

  protected leave(event: PointerEvent): void {
    if (event.pointerType !== 'touch') this.tooltips.hideSoon(this.el);
  }

  protected focus(): void {
    if (this.tooltips.tabbing) this.tooltips.show(this.el, this.appTooltip(), true);
  }

  protected press(event: PointerEvent): void {
    this.held = false;
    if (event.pointerType !== 'touch') return;
    this.finger = { x: event.clientX, y: event.clientY };
    clearTimeout(this.holding);
    this.holding = setTimeout(() => {
      this.held = true;
      this.tooltips.show(this.el, this.appTooltip());
    }, HOLD);
  }

  protected move(event: PointerEvent): void {
    if (!this.finger) return;
    const { x, y } = this.finger;
    if (Math.hypot(event.clientX - x, event.clientY - y) < SLOP) return;
    this.finger = null;
    clearTimeout(this.holding);
    this.tooltips.hide(this.el);
  }

  protected release(): void {
    this.finger = null;
    clearTimeout(this.holding);
    if (!this.held) return;
    this.tooltips.hideSoon(this.el, LINGER);
    // Its click comes straight away, if at all: a later one is meant
    this.holding = setTimeout(() => (this.held = false), GRACE);
  }

  /** The phone's own menu for a link or picture that's held. */
  protected menu(event: Event): void {
    if (this.finger || this.held) event.preventDefault();
  }

  private click(event: Event): void {
    if (!this.held) return;
    this.held = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}
