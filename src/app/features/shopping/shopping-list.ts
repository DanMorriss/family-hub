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
import { AISLES, AISLE_LABELS, Aisle, ShoppingItem } from '../../core/models';
import { RemovedItems, ShoppingListService } from '../../core/shopping-list.service';
import { StorageService } from '../../core/storage.service';
import { Flip } from '../../shared/flip';
import { focusPageHeading } from '../../shared/focus-heading';
import { QuantityPipe } from '../../shared/quantity.pipe';
import { UndoService, focusUndo } from '../../shared/undo';
import { keepScreenOn } from '../../shared/wake-lock';
import { AddedRecipes } from './added-recipes';
import { AislePicker } from './aisle-picker';
import { ItemEditor } from './item-editor';
import { liveMessage } from '../../shared/live-message';

@Component({
  selector: 'app-shopping-list',
  imports: [AddedRecipes, AislePicker, ItemEditor, FormField, RouterLink, QuantityPipe],
  templateUrl: './shopping-list.html',
  styleUrl: './shopping-list.css',
})
export class ShoppingList {
  protected readonly list = inject(ShoppingListService);
  private readonly undo = inject(UndoService);
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;
  /** Shown, and read out. */
  protected readonly status = signal('');
  /** Read out only. */
  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;

  /** The item whose aisle is being chosen. */
  protected readonly moving = signal<ShoppingItem | null>(null);
  /** The item being edited. */
  protected readonly editing = signal<ShoppingItem | null>(null);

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
    if (after.index < 0) {
      // Unticked, it's now part of another row ("salt" with "salt 200 g"), so its own has gone
      afterNextRender(() => focusPageHeading(document), { injector: this.injector });
      this.live.say(`${item.name} is back on the list, added to what else needs it.`);
      return;
    }
    if (after.index === before.index) return;
    this.live.say(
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
    this.focusAfter('data-move', item.id);
    this.tell(`Moved ${item.name} to ${AISLE_LABELS[aisle]}.`);
  }

  /** Saves the item as typed, then focuses its Edit button, wherever it is now. */
  protected edit(text: string): void {
    const item = this.editing();
    this.editing.set(null);
    if (!item) return;
    let edited = { id: item.id, undo: () => {} };
    this.reorder(() => (edited = this.list.edit(item, text)));
    this.focusAfter('data-edit', edited.id);
    const message = `Changed ${item.name} to ${text}.`;
    this.tell(message);
    this.undo.show({ message, undo: () => this.reorder(edited.undo) }, false);
  }

  /** Once the list has redrawn, focuses an item's button, or the page heading if it's gone. */
  private focusAfter(attribute: 'data-move' | 'data-edit', id: string): void {
    afterNextRender(
      () => {
        // Gone meanwhile (its meal taken off the plan on another phone): the page heading
        const button = document.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(id)}"]`);
        if (button) button.focus();
        else focusPageHeading(document);
      },
      { injector: this.injector },
    );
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

  protected removeTicked(): void {
    const ticked = this.list.items().filter((i) => i.checked);
    this.remove(
      ticked,
      `Removed ${ticked.length} ticked ${ticked.length === 1 ? 'item' : 'items'}.`,
    );
  }

  /** Takes items off the list, with Undo in place of asking first; Undo takes focus. */
  protected remove(items: ShoppingItem[], message = `Removed ${items[0]?.name}.`): void {
    if (!items.length) return;
    let removed: RemovedItems | undefined;
    this.reorder(() => (removed = this.list.remove(items)));
    this.undo.show({ message, undo: () => removed && this.list.restore(removed) }, false);
    afterNextRender(() => focusUndo(document) || focusPageHeading(document), {
      injector: this.injector,
    });
  }

  private tell(message: string): void {
    this.status.set(message);
    this.live.say(message);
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
