import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';
import { Icon } from '../../shared/icon';
import { IngredientsSheet } from '../../shared/ingredients-sheet';
import { PageHistory } from '../../shared/page-history';
import { PictureView } from '../../shared/picture-view';
import { RecipeSheet } from './recipe-sheet';
import { Tooltip } from '../../shared/tooltip';

const LIST = '/recipes';

/** The recipes, with a sheet to add one, which has an address so that Back closes it. */
@Component({
  selector: 'app-recipe-list',
  imports: [Tooltip, Icon, IngredientsSheet, PictureView, RecipeSheet, RouterLink],
  template: `
    <div class="page-header">
      <h1>Recipes</h1>
      <a
        id="add-recipe"
        class="icon-button primary"
        routerLink="/recipes/new"
        appTooltip="Add recipe"
        (click)="opener = 'add-recipe'"
      >
        <app-icon name="plus" />
        <span class="visually-hidden">Add recipe</span>
      </a>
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
            @if (recipe.picture; as picture) {
              <app-picture class="card-picture" [picture]="picture" alt="" [square]="true" />
            }
            <div class="card-body">
              <h2 class="card-title">
                <a [routerLink]="['/recipes', recipe.id]">{{ recipe.name }}</a>
              </h2>
              <p class="muted">
                Serves {{ recipe.servings }} · {{ recipe.ingredients.length }}&nbsp;{{
                  recipe.ingredients.length === 1 ? 'ingredient' : 'ingredients'
                }}
              </p>
            </div>
            @if (recipe.ingredients.length) {
              <button
                type="button"
                class="icon-button card-action"
                appTooltip="Add to shopping list"
                (click)="adding.set(recipe.id)"
              >
                <app-icon name="cart" />
                <span class="visually-hidden">Add to shopping list: {{ recipe.name }}</span>
              </button>
            }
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
        <a
          id="add-first-recipe"
          class="button primary"
          routerLink="/recipes/new"
          (click)="opener = 'add-first-recipe'"
          >Add your first recipe</a
        >
      </div>
    }
    <app-ingredients-sheet [target]="adding()" (closed)="adding.set(null)" />
    <app-recipe-sheet [open]="!!new()" (added)="show($event)" (closed)="leaveSheet()" />
  `,
})
export class RecipeList {
  /** From the address, /recipes?new=true (which /recipes/new goes to): a recipe is being added. */
  readonly new = input<string>();

  protected readonly store = inject(RecipeStore);
  private readonly router = inject(Router);
  private readonly history = inject(PageHistory);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  /** The link here that opened the sheet, if one did, to go back to as it closes. */
  protected opener: string | null = null;
  /** Off to the recipe just added, as the sheet closes. */
  private saved = false;
  /** The recipe whose ingredients are being added to the shopping list. */
  protected readonly adding = signal<string | null>(null);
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

  constructor() {
    // Closed, whether from the sheet or by the Back button: focus goes back to what opened it
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd) || event.urlAfterRedirects !== LIST) return;
      const opener = this.opener;
      this.opener = null;
      if (!opener) return;
      // Just after the change of address has moved it to the page's heading (app.ts)
      const focus = () => queueMicrotask(() => this.doc.getElementById(opener)?.focus());
      afterNextRender(focus, { injector: this.injector });
    });
  }

  /** On to the new recipe, in the sheet's place in the history: Back goes to the list. */
  protected async show(id: string): Promise<void> {
    this.saved = true;
    const shown = await this.router
      .navigate(['/recipes', id], { replaceUrl: true })
      .catch(() => false);
    // Offline, say, with that page not downloaded yet: it's on the list
    if (shown) return;
    this.saved = false;
    this.leaveSheet();
  }

  /** Cancelled or dragged away: the address follows, unless that's what closed it. */
  protected leaveSheet(): void {
    if (this.new() && !this.saved) this.history.leave(this.router.url, [LIST]);
  }
}
