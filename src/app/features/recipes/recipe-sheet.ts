import { Component, input, linkedSignal, output, viewChild } from '@angular/core';
import { Sheet } from '../../shared/sheet';
import { RecipeForm } from './recipe-form';

/** Adds a recipe: typed in, or started from a link, pasted text or a photo. */
@Component({
  selector: 'app-recipe-sheet',
  imports: [RecipeForm, Sheet],
  template: `
    <!-- The browser says it closed a little later, when it may be open again already -->
    <dialog
      #dialog
      appSheet
      [sheetOpen]="open()"
      class="picker form-sheet recipe-sheet"
      aria-labelledby="recipe-sheet-title"
      (close)="!dialog.open && closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <!-- Focus starts here, rather than in the first of several ways to begin -->
        <h2 id="recipe-sheet-title" tabindex="-1" autofocus>New recipe</h2>
        <!-- A new form each time it opens, kept as it was while the sheet moves away -->
        @for (opening of openings(); track opening.id) {
          <app-recipe-form [open]="open()" (saved)="save($event)">
            <div class="sheet-actions">
              <button type="button" class="button" (click)="close()">Cancel</button>
              <button type="submit" class="button primary">Save recipe</button>
            </div>
          </app-recipe-form>
        }
      </div>
    </dialog>
  `,
})
export class RecipeSheet {
  readonly open = input(false);
  readonly closed = output<void>();
  /** The new recipe's id. */
  readonly added = output<string>();

  private readonly sheet = viewChild.required(Sheet);
  /** The latest opening, on its own; none before the first. */
  protected readonly openings = linkedSignal<boolean, { id: number }[]>({
    source: this.open,
    computation: (open, previous) => {
      const before = previous?.value ?? [];
      return open ? [{ id: (before[0]?.id ?? 0) + 1 }] : before;
    },
  });

  protected save(id: string): void {
    this.added.emit(id);
    this.close();
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
