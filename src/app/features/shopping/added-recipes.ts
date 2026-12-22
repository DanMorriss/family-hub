import { Component, DOCUMENT, Injector, afterNextRender, inject } from '@angular/core';
import { AddedRecipe } from '../../core/models';
import { ShoppingListService } from '../../core/shopping-list.service';
import { focusPageHeading } from '../../shared/focus-heading';
import { UndoService, focusUndo } from '../../shared/undo';

/** The recipes added to the list from the Recipes page, to take one off again. */
@Component({
  selector: 'app-added-recipes',
  template: `
    @if (list.addedRecipes().length) {
      <section class="panel" aria-labelledby="added-recipes-heading">
        <h2 id="added-recipes-heading">Added from recipes</h2>
        <ul>
          @for (recipe of list.addedRecipes(); track recipe.id) {
            <li>
              <span>
                {{ recipe.name }} <span class="muted">Serves {{ recipe.servings }}</span>
              </span>
              <button type="button" class="link-button" (click)="remove(recipe)">
                Remove<span class="visually-hidden"> {{ recipe.name }}</span>
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    section {
      max-width: 640px;
      margin-block: 1rem 1.5rem;
    }
    h2 {
      font-size: 1.1rem;
      margin: 0 0 0.5rem;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 1rem;
      padding: 0.35rem 0;
    }
  `,
})
export class AddedRecipes {
  protected readonly list = inject(ShoppingListService);
  private readonly undo = inject(UndoService);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);

  /** Its button goes with it, so focus moves to Undo. */
  protected remove(recipe: AddedRecipe): void {
    this.list.removeRecipe(recipe);
    this.undo.show(
      {
        message: `Took ${recipe.name} off the shopping list.`,
        undo: () => this.list.restore({ extras: [recipe], marks: [] }),
      },
      false,
    );
    afterNextRender(() => focusUndo(this.doc) || focusPageHeading(this.doc), {
      injector: this.injector,
    });
  }
}
