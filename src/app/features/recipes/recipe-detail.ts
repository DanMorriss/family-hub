import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { Dish, Recipe } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { IngredientItems } from './ingredient-items';
import { IngredientsSheet } from '../../shared/ingredients-sheet';
import { UndoService } from '../../shared/undo';

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, IngredientItems, IngredientsSheet],
  template: `
    @if (recipe(); as r) {
      <p>
        <a routerLink="/recipes"><span aria-hidden="true">←</span> All recipes</a>
      </p>
      <div class="page-header">
        <div>
          <h1>{{ r.name }}</h1>
          <p class="subtitle">
            Serves {{ r.servings }}
            @if (sourceSite(); as site) {
              · From
              <a [href]="r.source" target="_blank" rel="noopener noreferrer"
                >{{ site }}<span class="visually-hidden"> (opens in a new tab)</span></a
              >
            }
          </p>
        </div>
        <div class="actions">
          @if (r.steps.length) {
            <a class="button primary" [routerLink]="['/recipes', r.id, 'cook']">Cook</a>
          }
          @if (r.ingredients.length) {
            <button type="button" class="button" (click)="adding.set(r.id)">
              Add to shopping list<span class="visually-hidden">: {{ r.name }}</span>
            </button>
          }
          <a class="button" [routerLink]="['/recipes', r.id, 'edit']">Edit</a>
        </div>
      </div>

      <div class="recipe-layout">
        <section class="panel" aria-labelledby="ingredients-heading">
          <h2 id="ingredients-heading">Ingredients</h2>
          <ul class="ingredient-list" [appIngredientItems]="r.ingredients"></ul>
        </section>
        <section class="panel" aria-labelledby="method-heading">
          <h2 id="method-heading">Method</h2>
          @if (r.steps.length) {
            <ol class="steps">
              @for (step of r.steps; track $index) {
                <li>{{ step }}</li>
              }
            </ol>
          } @else {
            <p class="muted">No method added yet.</p>
          }
        </section>
      </div>
      <!-- Out of the way of Cook and Edit; it can be undone, so it doesn't ask first -->
      <div class="recipe-footer">
        <button type="button" class="button danger" (click)="delete(r)">Delete recipe</button>
      </div>
      <app-ingredients-sheet [target]="adding()" (closed)="adding.set(null)" />
    } @else {
      <h1>Recipe not found</h1>
      <p>It may have been deleted. <a routerLink="/recipes">Back to recipes</a></p>
    }
  `,
})
export class RecipeDetail {
  readonly id = input.required<string>();

  /** Set while its ingredients are being added to the shopping list. */
  protected readonly adding = signal<string | null>(null);
  private readonly store = inject(RecipeStore);
  private readonly plan = inject(MealPlanStore);
  private readonly router = inject(Router);
  private readonly undo = inject(UndoService);

  protected readonly recipe = computed(() => this.store.byId(this.id()));
  /** The site a recipe was imported from, e.g. bbcgoodfood.com; only for web addresses. */
  protected readonly sourceSite = computed(() => {
    const source = this.recipe()?.source;
    if (!source || !/^https?:\/\//i.test(source)) return null;
    try {
      return new URL(source).hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  });

  /**
   * Deletes it, and its meals on the plan, with Undo on the list it goes back to. It stays on
   * screen until the list has loaded, rather than this page saying it can't be found.
   */
  protected async delete(recipe: Recipe): Promise<void> {
    let meals: Dish[] = [];
    this.undo.show({
      message: `Deleted ${recipe.name}.`,
      undo: () => {
        this.store.update(recipe);
        this.plan.restore(meals);
        void this.router.navigate(['/recipes', recipe.id]);
      },
    });
    const left = await this.router.navigate(['/recipes']).catch(() => false);
    if (!left) {
      // Offline, say, with the list not downloaded yet: nothing has been deleted
      this.undo.dismiss();
      return;
    }
    this.store.remove(recipe.id);
    meals = this.plan.removeRecipe(recipe.id);
  }
}
