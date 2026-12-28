import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  output,
} from '@angular/core';
import { Flip } from './flip';

/** An item dropped at position `to` of `count` (its old place `from`). */
export interface ReorderEvent {
  id: string;
  from: number;
  to: number;
  count: number;
}

/** How close to the top or bottom of the screen a drag starts scrolling it, in px. */
const EDGE = 64;

interface Drag {
  pointerId: number;
  handle: HTMLElement;
  item: HTMLElement;
  items: HTMLElement[];
  from: number;
  to: number;
  /** Each item's middle when the drag started, from the top of the page. */
  middles: number[];
  /** How far the others move to make room: the item's height and the gap after it. */
  stride: number;
  startY: number;
  clientY: number;
  /** Where the page starts to show, below a header that stays in view. */
  top: number;
  frame: number;
}

/**
 * Lets a list's items be dragged into a new order by a handle, with a mouse or a finger, or
 * moved one place at a time with the arrow keys while the handle has focus. The others slide
 * out of the way as it goes, and everything glides to its new place on a spring (shared/flip.ts).
 *
 * Mark each item, a child of the list, with `data-reorder-id`, and its handle (a button) with
 * `data-reorder-handle`. The list doesn't change itself: the `reordered` output says what was
 * moved where, and the page saves it. Focus stays on the moved item's handle.
 */
@Directive({
  selector: '[appReorder]',
  host: {
    '(pointerdown)': 'grab($event)',
    '(pointermove)': 'follow($event)',
    '(pointerup)': 'drop($event)',
    '(pointercancel)': 'drop($event)',
    '(keydown)': 'key($event)',
  },
})
export class Reorder {
  readonly reordered = output<ReorderEvent>();

  private readonly list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly flip = new Flip();
  private drag: Drag | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.drag && cancelAnimationFrame(this.drag.frame));
  }

  private items(): HTMLElement[] {
    return [...this.list.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset['reorderId'] !== undefined,
    );
  }

  private handleOf(target: EventTarget | null): [HTMLElement, HTMLElement] | null {
    const handle = (target as Element | null)?.closest<HTMLElement>('[data-reorder-handle]');
    const item = handle?.closest<HTMLElement>('[data-reorder-id]');
    return handle && item?.parentElement === this.list ? [handle, item] : null;
  }

  protected grab(event: PointerEvent): void {
    const found = this.handleOf(event.target);
    if (!found || event.button !== 0 || this.drag) return;
    const [handle, item] = found;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser doesn't know (tests): events still arrive over the list
    }
    const items = this.items();
    const rects = items.map((el) => el.getBoundingClientRect());
    const from = items.indexOf(item);
    const next = rects[from + 1] ?? rects[from - 1];
    const gap = next ? Math.abs(next.top - rects[from].top) - rects[from].height : 0;
    this.drag = {
      pointerId: event.pointerId,
      handle,
      item,
      items,
      from,
      to: from,
      middles: rects.map((r) => r.top + scrollY + r.height / 2),
      stride: rects[from].height + Math.max(gap, 0),
      startY: event.clientY + scrollY,
      clientY: event.clientY,
      // The room styles.css keeps for the header; "auto", so none, on a phone
      top: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
      frame: requestAnimationFrame(() => this.autoScroll()),
    };
    this.list.classList.add('reordering');
    item.classList.add('dragging');
  }

  protected follow(event: PointerEvent): void {
    if (event.pointerId !== this.drag?.pointerId) return;
    this.drag.clientY = event.clientY;
    this.layout();
  }

  protected drop(event: PointerEvent): void {
    const drag = this.drag;
    if (event.pointerId !== drag?.pointerId) return;
    this.drag = null;
    cancelAnimationFrame(drag.frame);
    if (drag.handle.hasPointerCapture?.(event.pointerId)) {
      drag.handle.releasePointerCapture(event.pointerId);
    }
    this.list.classList.remove('reordering');
    drag.item.classList.remove('dragging');
    const to = event.type === 'pointerup' ? drag.to : drag.from;
    // From where everything is on screen now, to its place in the new order
    this.flip.first(drag.items);
    drag.items.forEach((el) => (el.style.transform = ''));
    this.commit(drag.item, drag.from, to, drag.items.length);
  }

  /** Arrow keys on a handle move its item one place up or down. */
  protected key(event: KeyboardEvent): void {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const found = this.handleOf(event.target);
    if (!step || !found || this.drag) return;
    event.preventDefault();
    const items = this.items();
    const from = items.indexOf(found[1]);
    const to = from + step;
    if (to < 0 || to >= items.length) return;
    this.flip.first(items);
    this.commit(found[1], from, to, items.length);
  }

  private commit(item: HTMLElement, from: number, to: number, count: number): void {
    const id = item.dataset['reorderId']!;
    if (to !== from) this.reordered.emit({ id, from, to, count });
    afterNextRender(
      () => {
        this.flip.play();
        // The item's element may have been moved or made again: find its handle by its id
        const handle = this.list.querySelector<HTMLElement>(
          `[data-reorder-id="${CSS.escape(id)}"] [data-reorder-handle]`,
        );
        if (handle && document.activeElement !== handle) handle.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** Moves the dragged item with the pointer, and the others out of its way. */
  private layout(): void {
    const drag = this.drag;
    if (!drag) return;
    const moved = drag.clientY + scrollY - drag.startY;
    const middle = drag.middles[drag.from] + moved;
    // Its new place: after every other item whose middle it has passed
    drag.to = drag.middles.filter((m, i) => i !== drag.from && m < middle).length;
    drag.item.style.transform = `translateY(${moved}px)`;
    drag.items.forEach((el, i) => {
      if (i === drag.from) return;
      let shift = 0;
      if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -drag.stride;
      if (drag.to < drag.from && i >= drag.to && i < drag.from) shift = drag.stride;
      el.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  }

  /** Near the top or bottom of the screen, scrolls the page, faster nearer the edge. */
  private autoScroll(): void {
    const drag = this.drag;
    if (!drag) return;
    const { clientY, top } = drag;
    const speed =
      clientY < top + EDGE
        ? -Math.ceil((top + EDGE - clientY) / 4)
        : clientY > innerHeight - EDGE
          ? Math.ceil((clientY - innerHeight + EDGE) / 4)
          : 0;
    if (speed) {
      scrollBy(0, speed);
      this.layout();
    }
    drag.frame = requestAnimationFrame(() => this.autoScroll());
  }
}
