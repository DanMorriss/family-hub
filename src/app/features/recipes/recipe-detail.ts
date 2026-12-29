import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { Recipe } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { IngredientItems } from './ingredient-items';
import { Icon } from '../../shared/icon';
import { IngredientsSheet } from '../../shared/ingredients-sheet';
import { DeletePage } from '../../shared/delete-page';
import { PageHistory } from '../../shared/page-history';
import { PictureView } from '../../shared/picture-view';
import { SwipeBack } from '../../shared/swipe-back';
import { Tooltip } from '../../shared/tooltip';

@Component({
  selector: 'app-recipe-detail',
  imports: [Tooltip, Icon, RouterLink, IngredientItems, IngredientsSheet, PictureView, SwipeBack],
  template: `
    <div appSwipeBack (swipedBack)="goBack()">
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
              <button
                type="button"
                class="icon-button outlined"
                appTooltip="Add to shopping list"
                (click)="adding.set(r.id)"
              >
                <app-icon name="cart" />
                <span class="visually-hidden">Add to shopping list: {{ r.name }}</span>
              </button>
            }
            <a
              class="icon-button outlined"
              appTooltip="Edit"
              [routerLink]="['/recipes', r.id, 'edit']"
            >
              <app-icon name="pencil" />
              <span class="visually-hidden">Edit {{ r.name }}</span>
            </a>
          </div>
        </div>

        <div class="recipe-layout">
          <div>
            @if (r.picture; as picture) {
              <app-picture
                class="page-picture"
                [picture]="picture"
                [alt]="'Picture of ' + r.name"
              />
            }
            <section class="panel" aria-labelledby="ingredients-heading">
              <h2 id="ingredients-heading">Ingredients</h2>
              <ul class="ingredient-list" [appIngredientItems]="r.ingredients"></ul>
            </section>
          </div>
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
      } @else {
        <h1>Recipe not found</h1>
        <p>It may have been deleted. <a routerLink="/recipes">Back to recipes</a></p>
      }
    </div>
    <!-- Not in what a swipe moves, which would take it along as it closes -->
    <app-ingredients-sheet [target]="adding()" (closed)="adding.set(null)" />
  `,
})
export class RecipeDetail {
  readonly id = input.required<string>();

  /** Set while its ingredients are being added to the shopping list. */
  protected readonly adding = signal<string | null>(null);
  private readonly store = inject(RecipeStore);
  private readonly plan = inject(MealPlanStore);
  private readonly deletePage = inject(DeletePage);
  private readonly history = inject(PageHistory);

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

  /** Swiped closed: to the list or the planner, whichever it was opened from. */
  protected goBack(): void {
    this.history.leave(`/recipes/${this.id()}`, ['/recipes', '/planner']);
  }

  /** Deletes it, and its meals on the plan, with Undo on the list it goes back to. */
  protected delete(recipe: Recipe): void {
    void this.deletePage.run({
      name: recipe.name,
      page: ['/recipes', recipe.id],
      list: '/recipes',
      remove: () => {
        this.store.remove(recipe.id);
        const meals = this.plan.removeRecipe(recipe.id);
        return () => {
          this.store.update(recipe);
          this.plan.restore(meals);
        };
      },
    });
  }
}
