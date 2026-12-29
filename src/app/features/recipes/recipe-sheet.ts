import { Component, input, output, viewChild } from '@angular/core';
import { sheetOpenings } from '../../shared/openings';
import { Sheet } from '../../shared/sheet';
import { RecipeForm } from './recipe-form';

/** Adds a recipe: typed in, or started from a link, pasted text or a photo. */
@Component({
  selector: 'app-recipe-sheet',
  imports: [RecipeForm, Sheet],
  template: `
    <!-- The browser says it closed a little later, when it may be open again, or about to be -->
    <dialog
      #dialog
      appSheet
      [sheetOpen]="open()"
      class="picker form-sheet recipe-sheet"
      aria-labelledby="recipe-sheet-title"
      (close)="open() && !dialog.open && closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <!-- Focus starts here, rather than in the first of several ways to begin -->
        <h2 id="recipe-sheet-title" tabindex="-1" autofocus>New recipe</h2>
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
  protected readonly openings = sheetOpenings(this.open);

  protected save(id: string): void {
    this.added.emit(id);
    this.close();
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
