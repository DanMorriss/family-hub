import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';
import { formatQuantity } from '../../core/ingredient-utils';
import { ShoppingItem } from '../../core/models';
import { Sheet } from '../../shared/sheet';

/** "2 tins chopped tomatoes": an item as it's typed, amount first. */
export function itemText(item: ShoppingItem): string {
  return [formatQuantity(item.quantity, item.unit), item.name].filter(Boolean).join(' ');
}

/** Changes the name and amount of an item on the shopping list. Open while `item` is set. */
@Component({
  selector: 'app-item-editor',
  imports: [FormField, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!item()"
      class="picker form-sheet"
      aria-labelledby="item-editor-title"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <form class="picker-body" novalidate (submit)="save($event)">
        <h2 id="item-editor-title">Edit {{ shown()?.name }}</h2>
        @let invalid = editor.text().invalid() && editor.text().touched();
        <div class="field">
          <label for="item-editor-text">Item</label>
          <input
            #field
            id="item-editor-text"
            autocomplete="off"
            [formField]="editor.text"
            [attr.aria-invalid]="invalid"
            [attr.aria-describedby]="
              invalid ? 'item-editor-error item-editor-hint' : 'item-editor-hint'
            "
          />
          @if (invalid) {
            <p id="item-editor-error" class="error">{{ editor.text().errors()[0].message }}</p>
          }
          <p id="item-editor-hint" class="muted">
            With an amount if you like, such as 2 tins chopped tomatoes.
            @if (shown()?.sources?.length) {
              It'll stay as you set it, whatever the meals need.
            }
          </p>
        </div>
        <div class="sheet-actions">
          <button type="button" class="button" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="button primary">Save</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    input {
      width: 100%;
    }

    .muted {
      margin: 0.25rem 0 0;
      font-size: 0.875rem;
    }
  `,
})
export class ItemEditor {
  readonly item = input<ShoppingItem | null>(null);
  /** The text typed, when it's changed. */
  readonly saved = output<string>();
  readonly closed = output<void>();

  /** Still the item while the sheet moves away, after `item` has gone. */
  protected readonly shown = linkedSignal<ShoppingItem | null, ShoppingItem | null>({
    source: this.item,
    computation: (item, before) => item ?? before?.value ?? null,
  });
  private readonly model = linkedSignal<ShoppingItem | null, { text: string }>({
    source: this.item,
    computation: (item, before) =>
      item ? { text: itemText(item) } : (before?.value ?? { text: '' }),
  });
  protected readonly editor = form(this.model, (p) =>
    validate(p.text, ({ value }) =>
      value().trim() ? undefined : { kind: 'required', message: 'Enter the item.' },
    ),
  );
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly injector = inject(Injector);

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const item = this.item();
    if (!item) return;
    // Told once the form is done submitting, as closing it meanwhile leaves it stuck
    const ok = await submit(this.editor, async () => undefined);
    if (!ok) {
      afterNextRender(() => this.field().nativeElement.focus(), { injector: this.injector });
      return;
    }
    const text = this.model().text.trim();
    if (text === itemText(item)) this.closed.emit();
    else this.saved.emit(text);
  }
}
