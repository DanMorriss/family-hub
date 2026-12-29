import { Component, input, output, viewChild } from '@angular/core';
import { sheetOpenings } from '../../shared/openings';
import { Sheet } from '../../shared/sheet';
import { AddItem } from './add-item';

/** Adds things that aren't in a recipe to the shopping list, one after another until it's closed. */
@Component({
  selector: 'app-add-item-sheet',
  imports: [AddItem, Sheet],
  template: `
    <!-- The browser says it closed a little later, when it may be open again already -->
    <dialog
      #dialog
      appSheet
      [sheetOpen]="open()"
      class="picker form-sheet add-item-sheet"
      aria-labelledby="add-item-title"
      aria-describedby="add-item-hint"
      (close)="!dialog.open && closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <h2 id="add-item-title">Add an item</h2>
        <p id="add-item-hint" class="hint">
          For things that aren't in a recipe, like bin bags or milk.
        </p>
        @for (opening of openings(); track opening.id) {
          <app-add-item (done)="close()" />
        }
      </div>
    </dialog>
  `,
  styles: `
    /* The suggestions open above the box, over the heading and past the sheet's top edge. Not on
       a screen so short that the sheet has to scroll. */
    @media (min-height: 30rem) {
      .add-item-sheet {
        overflow: visible;
      }
    }
  `,
})
export class AddItemSheet {
  readonly open = input(false);
  readonly closed = output<void>();

  private readonly sheet = viewChild.required(Sheet);
  protected readonly openings = sheetOpenings(this.open);

  protected close(): void {
    this.sheet().dismiss();
  }
}
