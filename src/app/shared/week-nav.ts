import { Component, ElementRef, computed, inject, output, viewChild } from '@angular/core';
import { addDays, daysBetween, shortDate } from '../core/date-utils';
import { MealPlanStore } from '../core/meal-plan-store';
import { focusAfterRender } from './focus-heading';
import { Icon } from './icon';
import { liveMessage } from './live-message';
import { SideSlide, SlideDirection } from './side-slide';
import { Tooltip } from './tooltip';

/** A week in words, by how many weeks it is from this one, with the year if that's another. */
function weekLabel(weeks: number, year: string, thisYear: string): string {
  if (weeks === 0) return 'This week';
  if (Math.abs(weeks) === 1) return weeks > 0 ? 'Next week' : 'Last week';
  const away = weeks > 0 ? `In ${weeks} weeks` : `${-weeks} weeks ago`;
  return year === thisYear ? away : `${away}, ${year}`;
}

/**
 * The page's heading, as the week showing, between buttons for the weeks either side. Away from
 * this week, there's one to come back.
 */
@Component({
  selector: 'app-week-nav',
  imports: [Tooltip, Icon, SideSlide],
  template: `
    <button
      type="button"
      class="icon-button outlined"
      appTooltip="Previous week"
      (click)="move(-1)"
    >
      <app-icon name="back" />
      <span class="visually-hidden">Previous week</span>
    </button>
    <div class="week" appSideSlide="text">
      <h1 tabindex="-1"><span class="visually-hidden">Meal plan, </span>{{ range() }}</h1>
      <p>{{ label() }}</p>
    </div>
    <button type="button" class="icon-button outlined" appTooltip="Next week" (click)="move(1)">
      <app-icon name="forward" />
      <span class="visually-hidden">Next week</span>
    </button>
    @if (!plan.isThisWeek()) {
      <button type="button" class="button back" (click)="comeBack()">
        <app-icon class="small-icon" name="calendar" />
        <span class="visually-hidden">Back to&ngsp;</span>This week
      </button>
    }
    <span class="visually-hidden" aria-live="polite">{{ spoken() }}</span>
  `,
  styleUrl: './week-nav.css',
})
export class WeekNav {
  /** The week is about to change, to a later one (1) or an earlier one. */
  readonly moving = output<SlideDirection>();

  protected readonly plan = inject(MealPlanStore);
  protected readonly range = computed(() => {
    const monday = this.plan.weekStart();
    return `${shortDate(monday)} – ${shortDate(addDays(monday, 6))}`;
  });
  protected readonly label = computed(() => {
    const { thisWeek, today } = this.plan;
    const monday = this.plan.weekStart();
    return weekLabel(daysBetween(thisWeek, monday) / 7, monday.slice(0, 4), today.slice(0, 4));
  });

  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly focus = focusAfterRender();
  private readonly heading = viewChild.required(SideSlide);

  /** Focus stays on the button, so the new week is read out. */
  protected move(weeks: SlideDirection): void {
    this.slide(weeks);
    if (weeks > 0) this.plan.nextWeek();
    else this.plan.previousWeek();
    this.live.say(`${this.label()}, ${this.range()}`);
  }

  /** Its button goes, so focus moves to the heading, which reads out the week. */
  protected comeBack(): void {
    this.slide(this.plan.weekStart() < this.plan.thisWeek ? 1 : -1);
    this.plan.goToThisWeek();
    this.live.clear();
    this.focus(this.host, 'h1');
  }

  private slide(direction: SlideDirection): void {
    this.heading().slide(direction);
    this.moving.emit(direction);
  }
}
