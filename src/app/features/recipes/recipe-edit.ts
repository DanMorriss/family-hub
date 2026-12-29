import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';
import { RecipeForm } from './recipe-form';

/** The page for changing a recipe. A new one is added in a sheet over the list instead. */
@Component({
  selector: 'app-recipe-edit',
  imports: [RecipeForm, RouterLink],
  template: `
    @if (recipe(); as r) {
      <h1>Edit {{ r.name }}</h1>
      <app-recipe-form [recipe]="r" (saved)="show($event)">
        <div class="form-actions">
          <button type="submit" class="button primary">Save recipe</button>
          <a class="button" [routerLink]="['/recipes', r.id]">Cancel</a>
        </div>
      </app-recipe-form>
    } @else {
      <h1>Recipe not found</h1>
      <p><a routerLink="/recipes">Back to recipes</a></p>
    }
  `,
})
export class RecipeEdit {
  readonly id = input.required<string>();

  private readonly store = inject(RecipeStore);
  private readonly router = inject(Router);
  protected readonly recipe = computed(() => this.store.byId(this.id()));

  protected show(id: string): void {
    void this.router.navigate(['/recipes', id]);
  }
}
