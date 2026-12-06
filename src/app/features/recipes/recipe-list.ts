import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';

@Component({
  selector: 'app-recipe-list',
  imports: [RouterLink],
  template: `
    <div class="page-header">
      <h1>Recipes</h1>
      <a class="button primary" routerLink="/recipes/new">Add recipe</a>
    </div>

    @if (store.recipes().length) {
      <div class="field search-field">
        <label for="recipe-search">Search recipes</label>
        <input
          #search
          id="recipe-search"
          type="search"
          autocomplete="off"
          [value]="query()"
          (input)="query.set(search.value)"
        />
      </div>
      <p class="visually-hidden" aria-live="polite">{{ filtered().length }} recipes shown</p>
      <ul class="card-list">
        @for (recipe of filtered(); track recipe.id) {
          <li class="card">
            <h2 class="card-title">
              <a [routerLink]="['/recipes', recipe.id]">{{ recipe.name }}</a>
            </h2>
            <p class="muted">
              Serves {{ recipe.servings }} · {{ recipe.ingredients.length }}
              {{ recipe.ingredients.length === 1 ? 'ingredient' : 'ingredients' }}
            </p>
          </li>
        } @empty {
          <li class="muted">No recipes match "{{ query() }}".</li>
        }
      </ul>
    } @else {
      <div class="empty-state">
        <p>
          No recipes yet. Add the meals you cook most and they'll be ready to drop into your week.
        </p>
        <a class="button primary" routerLink="/recipes/new">Add your first recipe</a>
      </div>
    }
  `,
})
export class RecipeList {
  protected readonly store = inject(RecipeStore);
  protected readonly query = signal('');
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.store
      .recipes()
      .filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.ingredients.some((i) => i.name.toLowerCase().includes(q)),
      );
  });
}
