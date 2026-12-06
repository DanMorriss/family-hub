import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MEAL_LABELS, MealType } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';

export interface SlotTarget {
  date: string;
  meal: MealType;
}

/** Modal for choosing which recipe goes in a meal slot. Uses <dialog> for built-in focus trapping and Escape. */
@Component({
  selector: 'app-recipe-picker',
  imports: [DatePipe, RouterLink],
  template: `
    <dialog
      #dialog
      class="picker"
      aria-labelledby="picker-title"
      (close)="closed.emit()"
      (click)="onDialogClick($event)"
    >
      <div class="picker-body">
        <h2 id="picker-title">
          Choose {{ mealLabel() }}
          @if (target(); as t) {
            for {{ t.date | date: 'EEEE d MMM' }}
          }
        </h2>
        @if (store.recipes().length) {
          <label for="picker-search">Search recipes</label>
          <input
            #search
            id="picker-search"
            type="search"
            autocomplete="off"
            [value]="query()"
            (input)="query.set(search.value)"
            autofocus
          />
          <ul class="picker-list">
            @for (recipe of filtered(); track recipe.id) {
              <li>
                <button type="button" (click)="picked.emit(recipe.id)">
                  <span>{{ recipe.name }}</span>
                  <span class="muted">Serves {{ recipe.servings }}</span>
                </button>
              </li>
            } @empty {
              <li class="muted">No recipes match "{{ query() }}".</li>
            }
          </ul>
        } @else {
          <p>You haven't added any recipes yet.</p>
        }
        <div class="picker-footer">
          <a routerLink="/recipes/new" (click)="close()">Add a new recipe</a>
          <button type="button" class="button" (click)="close()">Cancel</button>
        </div>
      </div>
    </dialog>
  `,
})
export class RecipePicker {
  readonly target = input<SlotTarget | null>(null);
  readonly picked = output<string>();
  readonly closed = output<void>();

  protected readonly store = inject(RecipeStore);
  protected readonly query = signal('');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly mealLabel = computed(() => {
    const t = this.target();
    return t ? MEAL_LABELS[t.meal].toLowerCase() : 'a meal';
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.store.recipes().filter((r) => r.name.toLowerCase().includes(q));
  });

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.target() && !el.open) {
        this.query.set('');
        el.showModal();
      } else if (!this.target() && el.open) {
        el.close();
      }
    });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  /** Clicking the dimmed backdrop (outside the dialog box) closes it. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }
}
