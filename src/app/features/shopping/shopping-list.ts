import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { FormField, form, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { formatBuyAmount } from '../../core/buy-amount';
import { MealPlanStore } from '../../core/meal-plan-store';
import { AISLES, AISLE_LABELS, Aisle, ShoppingItem } from '../../core/models';
import { ShoppingListService } from '../../core/shopping-list.service';
import { StorageService } from '../../core/storage.service';
import { Flip } from '../../shared/flip';
import { QuantityPipe } from '../../shared/quantity.pipe';
import { keepScreenOn } from '../../shared/wake-lock';
import { WeekNav } from '../../shared/week-nav';
import { AislePicker } from './aisle-picker';

@Component({
  selector: 'app-shopping-list',
  imports: [AislePicker, DatePipe, FormField, RouterLink, QuantityPipe, WeekNav],
  templateUrl: './shopping-list.html',
  styleUrl: './shopping-list.css',
})
export class ShoppingList {
  protected readonly plan = inject(MealPlanStore);
  protected readonly list = inject(ShoppingListService);
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;
  /** Shown, and read out. */
  protected readonly status = signal('');
  /** Read out only. */
  protected readonly spoken = signal('');

  /** The item whose aisle is being chosen. */
  protected readonly moving = signal<ShoppingItem | null>(null);

  private readonly rows = viewChildren('row', { read: ElementRef<HTMLElement> });
  private readonly injector = inject(Injector);
  private readonly flip = new Flip();

  /** A setting for this device, not the household: one phone in the shop wants it on. */
  private readonly screenOn = inject(StorageService).persisted('keep-screen-on', true);
  protected readonly screenStaysOn = this.screenOn.value;
  protected readonly canKeepScreenOn = keepScreenOn(this.screenStaysOn);

  protected readonly extraModel = signal<{ name: string; aisle: Aisle }>({
    name: '',
    aisle: 'other',
  });
  protected readonly extra = form(this.extraModel, (p) =>
    required(p.name, { message: 'Enter an item to add.' }),
  );

  /** Ticks or unticks, gliding the row to its new place while focus stays on its checkbox. */
  protected toggle(item: ShoppingItem, checkbox: HTMLInputElement): void {
    const before = this.position(item.id);
    this.reorder(() => this.list.toggle(item.id), checkbox);
    const after = this.position(item.id);
    if (after.index === before.index) return;
    this.announce(
      item.checked
        ? `${item.name} moved back up, in ${after.label}.`
        : `${item.name} moved to the bottom of ${after.label}.`,
    );
  }

  /** Puts the item in the aisle chosen, for good, then focuses its Move button in its new place. */
  protected moveTo(aisle: Aisle): void {
    const item = this.moving();
    this.moving.set(null);
    if (!item || aisle === item.aisle) return;
    this.reorder(() => this.list.moveToAisle(item, aisle));
    afterNextRender(
      () => {
        // Gone meanwhile (its meal taken off the plan on another phone): the page heading
        const button = document.querySelector<HTMLElement>(`[data-move="${CSS.escape(item.id)}"]`);
        const target = button ?? document.querySelector<HTMLElement>('main h1');
        if (target && !button) target.tabIndex = -1;
        target?.focus();
      },
      { injector: this.injector },
    );
    this.tell(`Moved ${item.name} to ${AISLE_LABELS[aisle]}.`);
  }

  protected uncheckAll(): void {
    this.reorder(() => this.list.uncheckAll());
    this.tell('Unticked everything.');
  }

  protected setKeepScreenOn(on: boolean): void {
    this.screenOn.set(on);
  }

  protected async addExtra(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.extra, async () => {
      const { name, aisle } = this.extraModel();
      this.list.addManual(name, aisle);
      this.extraModel.set({ name: '', aisle });
      this.extra().reset();
      this.tell(`Added ${name.trim()}.`);
      return undefined;
    });
  }

  protected async copy(): Promise<void> {
    const text = this.list
      .groups()
      .map((g) => {
        const lines = g.items
          .filter((i) => !i.checked)
          .map((i) => {
            const amount = formatBuyAmount(i.quantity, i.unit, i.needed);
            return `- ${i.name}${amount ? ` (${amount})` : ''}`;
          });
        return lines.length ? `${g.label}\n${lines.join('\n')}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      this.tell('Copied the items still to buy.');
    } catch {
      this.tell("Couldn't copy. Your browser may have blocked clipboard access.");
    }
  }

  protected print(): void {
    window.print();
  }

  private tell(message: string): void {
    this.status.set(message);
    this.announce(message);
  }

  /** Clears the live region first, so the same message twice is read out twice. */
  private announce(message: string): void {
    this.spoken.set('');
    afterNextRender(() => this.spoken.set(message), { injector: this.injector });
  }

  /** Where an item is within its aisle. */
  private position(id: string): { index: number; label: string } {
    for (const group of this.list.groups()) {
      const index = group.items.findIndex((i) => i.id === id);
      if (index >= 0) return { index, label: group.label };
    }
    return { index: -1, label: '' };
  }

  /** Makes a change that re-orders the list, moving rows smoothly rather than jumping. */
  private reorder(change: () => void, keepFocus?: HTMLElement): void {
    this.flip.first(this.rows().map((row) => row.nativeElement));
    change();
    afterNextRender(
      () => {
        this.flip.play();
        // Moving a row can drop focus; put it back without scrolling the page to follow
        if (keepFocus && document.activeElement !== keepFocus) {
          keepFocus.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}
