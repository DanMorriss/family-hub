import { Component, inject } from '@angular/core';
import { MealPlanStore } from '../core/meal-plan-store';

@Component({
  selector: 'app-week-nav',
  template: `
    <div class="week-nav" role="group" aria-label="Change week">
      <button type="button" class="button" (click)="plan.previousWeek()">
        <span aria-hidden="true">←</span> Previous<span class="visually-hidden"> week</span>
      </button>
      <button
        type="button"
        class="button"
        (click)="plan.goToThisWeek()"
        [disabled]="plan.isThisWeek()"
      >
        This week
      </button>
      <button type="button" class="button" (click)="plan.nextWeek()">
        Next<span class="visually-hidden"> week</span> <span aria-hidden="true">→</span>
      </button>
    </div>
  `,
})
export class WeekNav {
  protected readonly plan = inject(MealPlanStore);
}
