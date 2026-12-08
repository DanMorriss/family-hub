import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MealPlanStore } from '../../core/meal-plan-store';
import { ShoppingListService } from '../../core/shopping-list.service';
import { liveMessage } from '../../shared/live-message';
import { ChosenIngredients, IngredientsSheet } from './ingredients-sheet';

/**
 * The week's planned recipes, each with a button to choose which of its ingredients go on the
 * list, and to take them off: planning a meal doesn't add them by itself.
 */
@Component({
  selector: 'app-list-meals',
  imports: [DatePipe, IngredientsSheet],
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
              <span class="meal-actions">
                <button
                  type="button"
                  [id]="'choose-' + meal.id"
                  [class]="meal.onList ? 'link-button' : 'button'"
                  (click)="choosing.set(meal.id)"
                >
                  {{ meal.onList ? 'Change ingredients' : 'Add ingredients'
                  }}<span class="visually-hidden"> for {{ meal.name }}</span>
                </button>
                @if (meal.onList) {
                  <button type="button" class="link-button" (click)="takeOff(meal.id, meal.name)">
                    Take off the list<span class="visually-hidden">: {{ meal.name }}</span>
                  </button>
                }
              </span>
            </li>
          }
        </ul>
        <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
      </section>
    }
    <app-ingredients-sheet
      [dishId]="choosing()"
      (chosen)="chosen($event)"
      (closed)="sheetClosed()"
    />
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
    .meal-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 1rem;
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

  /** The planned recipe whose ingredients are being chosen, in the sheet. */
  protected readonly choosing = signal<string | null>(null);

  protected chosen({ name, added }: ChosenIngredients): void {
    this.live.say(
      added
        ? `Added ${added} ${added === 1 ? 'item' : 'items'} for ${name}.`
        : `Left ${name}’s ingredients off the list.`,
    );
  }

  /** Focus goes back to the recipe's button. */
  protected sheetClosed(): void {
    const id = this.choosing();
    this.choosing.set(null);
    if (id) this.focusChoose(id);
  }

  /** Its button goes, so focus moves to the recipe's other one. */
  protected takeOff(id: string, name: string): void {
    this.plan.setOnList([id], false);
    this.live.say(`Took ${name}’s ingredients off the list.`);
    this.focusChoose(id);
  }

  private focusChoose(id: string): void {
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`#${CSS.escape(`choose-${id}`)}`)?.focus(),
      {
        injector: this.injector,
      },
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
