import {
  Component,
  ElementRef,
  computed,
  inject,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, required, submit } from '@angular/forms/signals';
import { ItemSuggestion, ItemSuggestions } from '../../core/item-suggestions';
import { AISLES, AISLE_LABELS, Aisle } from '../../core/models';
import { splitAmount } from '../../core/read-item';
import { ShoppingListService } from '../../core/shopping-list.service';
import { liveMessage } from '../../shared/live-message';

/**
 * The form in the add item sheet: adds something that isn't in a recipe, suggesting what's been
 * on the list before as it's typed. The suggestions are a listbox the text box controls: focus
 * stays in the box, the arrow keys move through them, Enter chooses and Escape closes.
 */
@Component({
  selector: 'app-add-item',
  imports: [FormField],
  templateUrl: './add-item.html',
  styleUrl: './add-item.css',
})
export class AddItem {
  /** Nothing more to add. */
  readonly done = output<void>();

  private readonly list = inject(ShoppingListService);
  private readonly past = inject(ItemSuggestions);
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;

  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('name');
  /** What was added last. The page's own messages can't be seen or heard behind the sheet. */
  private readonly live = liveMessage();
  protected readonly added = this.live.text;

  private readonly model = signal<{ name: string; aisle: Aisle }>({ name: '', aisle: 'other' });
  protected readonly extra = form(this.model, (p) =>
    required(p.name, { message: 'Enter an item to add.' }),
  );

  /** Typing opens the suggestions; choosing one, Escape and leaving the box close them. */
  private readonly open = signal(false);
  protected readonly suggestions = computed(() =>
    this.open() ? this.past.matching(this.model().name) : [],
  );
  /** The suggestion the arrow keys are on, wherever a sync moves it; -1 for none. */
  protected readonly active = linkedSignal<ItemSuggestion[], number>({
    source: this.suggestions,
    computation: (now, before) => {
      const name = before?.source[before.value]?.name;
      return name === undefined ? -1 : now.findIndex((s) => s.name === name);
    },
  });
  protected readonly count = computed(() => {
    const n = this.suggestions().length;
    return n ? `${n} ${n === 1 ? 'suggestion' : 'suggestions'}` : '';
  });

  /** The suggestion chosen, and the aisle that was selected before it brought its own. */
  private chosen: { name: string; aisle: Aisle; before: Aisle } | null = null;

  protected typed(text: string): void {
    this.active.set(-1);
    this.open.set(true);
    // "Milk chocolate" isn't "Milk", so the suggestion's aisle goes with it
    if (this.chosen && splitAmount(text)[1].toLowerCase() !== this.chosen.name.toLowerCase()) {
      const aisle = this.aisleBefore();
      this.model.update((m) => ({ ...m, aisle }));
      this.chosen = null;
    }
  }

  protected close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.suggestions().length;
    if (!count || event.isComposing) return;
    const active = this.active();
    if (event.key === 'ArrowDown') this.active.set((active + 1) % count);
    else if (event.key === 'ArrowUp') this.active.set((active < 1 ? count : active) - 1);
    else if (event.key === 'Escape') this.close();
    else if (event.key === 'Enter' && active >= 0) this.choose(this.suggestions()[active]);
    else return;
    event.preventDefault();
  }

  /** Fills in the item and the aisle it was in last, ready to add. */
  protected choose({ name, text, aisle }: ItemSuggestion): void {
    this.chosen = { name, aisle, before: this.aisleBefore() };
    this.model.set({ name: text, aisle });
    this.close();
  }

  /** Ready for the next one, focus in the box. */
  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    this.close();
    await submit(this.extra, async () => {
      const { name, aisle } = this.model();
      this.list.addManual(name, aisle);
      this.model.set({ name: '', aisle: this.aisleBefore() });
      this.chosen = null;
      this.extra().reset();
      this.live.say(`Added ${name.trim()}.`);
      return undefined;
    });
    this.box().nativeElement.focus();
  }

  /** The aisle someone selected themselves, which stays for the next item; not a suggestion's. */
  private aisleBefore(): Aisle {
    const { aisle } = this.model();
    return this.chosen?.aisle === aisle ? this.chosen.before : aisle;
  }
}
