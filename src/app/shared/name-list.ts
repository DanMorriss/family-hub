import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { NAME_MAX_LENGTH } from '../core/models';
import { DragHandle } from './drag-handle';
import { Reorder, ReorderEvent } from './reorder';
import { focusUndo } from './undo';
import { Tooltip } from './tooltip';

export interface Named {
  id: string;
  name: string;
}

let nextId = 0;

/**
 * A list of names to add to, rename in place, remove and, if `reorderable`, put in order: the
 * family, and todo categories. It says what changed; the page saves it.
 */
@Component({
  selector: 'app-name-list',
  imports: [Tooltip, DragHandle, FormField, Reorder],
  template: `
    <ul class="name-list" appReorder (reordered)="move($event)">
      @for (item of items(); track item.id) {
        <li [attr.data-reorder-id]="item.id">
          @if (reorderable()) {
            <button appDragHandle appTooltip="Drag to move" [label]="'Move ' + item.name"></button>
          }
          <input
            #name
            class="name-input"
            autocomplete="off"
            [value]="item.name"
            [attr.maxlength]="maxLength"
            [attr.aria-label]="noun() + ' name: ' + item.name"
            (change)="rename(item, name)"
            (keydown.enter)="name.blur()"
          />
          <button type="button" class="button danger" (click)="removed.emit(item)">
            Remove<span class="visually-hidden"> {{ item.name }}</span>
          </button>
        </li>
      } @empty {
        <li class="muted">{{ emptyText() }}</li>
      }
    </ul>
    <form novalidate class="form-row" (submit)="add($event)">
      @let invalid = f.name().invalid() && f.name().touched();
      <div class="field grow">
        <label [for]="uid + '-new'">{{ addLabel() }}</label>
        <input
          #newName
          autocomplete="off"
          [id]="uid + '-new'"
          [formField]="f.name"
          [attr.aria-invalid]="invalid"
          [attr.aria-describedby]="invalid ? uid + '-error' : null"
        />
        @if (invalid) {
          <p class="error" [id]="uid + '-error'">{{ f.name().errors()[0].message }}</p>
        }
      </div>
      <div class="field">
        <button type="submit" class="button">Add</button>
      </div>
    </form>
    <p class="visually-hidden" aria-live="polite">{{ announcement() }}</p>
  `,
  styles: `
    .name-list {
      list-style: none;
      margin: 0 0 1rem;
      padding: 0;
    }

    li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 0;
    }

    .name-input {
      flex: 1;
      min-width: 0;
    }
  `,
})
export class NameList {
  readonly items = input.required<readonly Named[]>();
  /** e.g. "Category", as in "Category name: Garden". */
  readonly noun = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly emptyText = input.required<string>();
  readonly reorderable = input(false);

  readonly added = output<string>();
  readonly renamed = output<Named>();
  /**
   * The page removes it, offering Undo. Focus moves to Undo; inside a dialog, which keeps Undo
   * out of reach until it closes, to the new name field, and that is said.
   */
  readonly removed = output<Named>();
  readonly moved = output<ReorderEvent>();

  protected readonly uid = `names-${nextId++}`;
  protected readonly maxLength = NAME_MAX_LENGTH;
  protected readonly announcement = signal('');
  private readonly model = signal({ name: '' });
  protected readonly f = form(this.model, (p) => {
    // Spaces alone aren't a name
    validate(p.name, ({ value }) =>
      value().trim() ? undefined : { kind: 'required', message: 'Enter a name.' },
    );
    maxLength(p.name, NAME_MAX_LENGTH);
  });
  private readonly newName = viewChild.required<ElementRef<HTMLInputElement>>('newName');
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);

  constructor() {
    this.removed.subscribe((item) =>
      afterNextRender(
        () => {
          if (focusUndo(this.doc)) return;
          this.newName().nativeElement.focus();
          this.announcement.set(`Removed ${item.name}. Undo shows once this is closed.`);
        },
        { injector: this.injector },
      ),
    );
  }

  protected rename(item: Named, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) {
      input.value = item.name;
      this.announcement.set(`A name can't be empty. It's still ${item.name}.`);
      return;
    }
    this.renamed.emit({ id: item.id, name });
    this.announcement.set(`Renamed to ${name}.`);
  }

  protected move(event: ReorderEvent): void {
    this.moved.emit(event);
    const name = this.items().find((i) => i.id === event.id)?.name ?? '';
    this.announcement.set(`${name} moved to ${event.to + 1} of ${event.count}.`);
  }

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.f, async () => {
      const name = this.model().name.trim();
      this.added.emit(name);
      this.model.set({ name: '' });
      this.f().reset();
      this.announcement.set(`Added ${name}.`);
      return undefined;
    });
  }
}
