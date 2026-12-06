import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { Recipe } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { QuantityPipe } from '../../shared/quantity.pipe';

@Component({
  selector: 'app-recipe-detail',
  imports: [RouterLink, QuantityPipe],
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
          <a class="button" [routerLink]="['/recipes', r.id, 'edit']">Edit</a>
          <button type="button" class="button danger" (click)="delete(r)">Delete</button>
        </div>
      </div>

      <div class="recipe-layout">
        <section class="panel" aria-labelledby="ingredients-heading">
          <h2 id="ingredients-heading">Ingredients</h2>
          <ul class="ingredient-list">
            @for (ingredient of r.ingredients; track $index) {
              <li>
                @if (ingredient.quantity !== null) {
                  <strong>{{ ingredient.quantity | quantity: ingredient.unit }}</strong>
                }
                {{ ingredient.name }}
              </li>
            }
          </ul>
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
    } @else {
      <h1>Recipe not found</h1>
      <p>It may have been deleted. <a routerLink="/recipes">Back to recipes</a></p>
    }
  `,
})
export class RecipeDetail {
  readonly id = input.required<string>();

  private readonly store = inject(RecipeStore);
  private readonly plan = inject(MealPlanStore);
  private readonly router = inject(Router);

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

  protected delete(recipe: Recipe): void {
    if (!confirm(`Delete "${recipe.name}"? It will also be removed from your meal plan.`)) return;
    this.store.remove(recipe.id);
    this.plan.removeRecipe(recipe.id);
    this.router.navigate(['/recipes']);
  }
}
