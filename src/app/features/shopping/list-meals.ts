import { DatePipe } from '@angular/common';
import { Component, ElementRef, Injector, afterNextRender, computed, inject } from '@angular/core';
import { MealPlanStore } from '../../core/meal-plan-store';
import { ShoppingListService } from '../../core/shopping-list.service';
import { liveMessage } from '../../shared/live-message';

/**
 * The week's planned recipes, each with a button to put its ingredients on the list or take them
 * off: planning a meal doesn't add them by itself.
 */
@Component({
  selector: 'app-list-meals',
  imports: [DatePipe],
  template: `
    @if (list.meals().length) {
      <section class="panel list-meals no-print" aria-labelledby="list-meals-heading">
        <div class="list-meals-head">
          <h2 id="list-meals-heading" tabindex="-1">The week’s meals</h2>
          @if (waiting().length > 1) {
            <button type="button" class="button" (click)="addAll()">Add all</button>
          }
        </div>
        <ul class="plain-list">
          @for (meal of list.meals(); track meal.id) {
            <li>
              <span>
                <span class="muted">{{ meal.date | date: 'EEE' }} {{ meal.meal }}</span>
                &ngsp;<span class="meal-name">{{ meal.name }}</span>
              </span>
              <button
                type="button"
                [class]="meal.onList ? 'link-button' : 'button'"
                (click)="toggle(meal.id, meal.name, meal.onList)"
              >
                @if (meal.onList) {
                  Take off the list<span class="visually-hidden">: {{ meal.name }}</span>
                } @else {
                  Add ingredients<span class="visually-hidden"> for {{ meal.name }}</span>
                }
              </button>
            </li>
          }
        </ul>
        <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
      </section>
    }
  `,
  styles: `
    /* As wide as the panel below, with the same gap as between the others */
    .list-meals {
      max-width: 640px;
      margin-bottom: 1rem;
    }
    .list-meals-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    h2 {
      font-size: 1.1rem;
      margin: 0;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem 1rem;
      padding: 0.5rem 0;
      border-bottom: 1px solid var(--border);
    }
    li:last-child {
      border-bottom: none;
    }
    .meal-name {
      font-weight: 600;
    }
    .link-button {
      min-height: 2.75rem;
    }
  `,
})
export class ListMeals {
  protected readonly list = inject(ShoppingListService);
  private readonly plan = inject(MealPlanStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;

  protected readonly waiting = computed(() => this.list.meals().filter((m) => !m.onList));

  /** The button stays where it is, with its new label, so focus stays on it. */
  protected toggle(id: string, name: string, onList: boolean): void {
    this.plan.setOnList([id], !onList);
    this.live.say(
      onList ? `Took ${name}’s ingredients off the list.` : `Added ${name}’s ingredients.`,
    );
  }

  /** The Add all button goes, so focus moves to the heading. */
  protected addAll(): void {
    const meals = this.waiting();
    this.plan.setOnList(
      meals.map((m) => m.id),
      true,
    );
    this.live.say(`Added the ingredients for ${meals.length} recipes.`);
    afterNextRender(() => this.host.querySelector<HTMLElement>('#list-meals-heading')?.focus(), {
      injector: this.injector,
    });
  }
}
