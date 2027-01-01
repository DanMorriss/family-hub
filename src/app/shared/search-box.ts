import {
  ChangeDetectorRef,
  Component,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from './icon';
import { Tooltip } from './tooltip';

/**
 * A page's search: a magnifying glass among the buttons of its .page-header, which stretches
 * over the heading into a box, and closes again once it's left. What's been typed stays, with a
 * dot on the glass to say so; Escape clears it. The button's id is the box's with "-open" added.
 */
@Component({
  selector: 'app-search-box',
  imports: [Icon, Tooltip],
  templateUrl: './search-box.html',
  styleUrl: './search-box.css',
  host: {
    role: 'search',
    '[attr.aria-label]': 'label()',
    '[style.--beside]': 'beside()',
    '(focusout)': 'left($event)',
    '(document:pointerup)': 'tapped($event)',
  },
})
export class SearchBox {
  readonly query = model.required<string>();
  /** What it searches, such as "Search recipes". */
  readonly label = input.required<string>();
  readonly boxId = input.required<string>();
  /** How many buttons are to its right, which it leaves showing. */
  readonly beside = input(1);

  protected readonly open = signal(false);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  private readonly changes = inject(ChangeDetectorRef);

  protected toggle(): void {
    if (this.open()) return this.close();
    this.open.set(true);
    // Shown at once rather than after the next render, as an iPhone only brings up its keyboard
    // for a box focused during the tap
    this.changes.detectChanges();
    this.box().nativeElement.focus({ preventScroll: true });
    this.box().nativeElement.select();
  }

  /** Closes it from the keyboard or its own button, which focus goes back to. */
  protected close(): void {
    this.button().nativeElement.focus({ preventScroll: true });
    this.open.set(false);
  }

  /** Kept from the button, which has focus by the time the key would press it. */
  protected enter(event: Event): void {
    event.preventDefault();
    this.close();
  }

  protected clear(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    this.query.set('');
    this.close();
  }

  /** Focus has gone elsewhere on the page, not just to another window or app. */
  protected left(event: FocusEvent): void {
    const inside = (el: EventTarget | null) => this.host.contains(el as Node | null);
    if (!inside(event.relatedTarget) && !inside(this.doc.activeElement)) this.open.set(false);
  }

  /** An iPhone leaves focus in the box when somewhere plain is tapped. (Scrolling isn't a tap.) */
  protected tapped(event: PointerEvent): void {
    if (!this.open() || event.pointerType === 'mouse') return;
    if (this.host.contains(event.target as Node)) return;
    this.open.set(false);
    this.box().nativeElement.blur();
  }
}
