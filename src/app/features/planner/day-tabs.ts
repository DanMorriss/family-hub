import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, input, model, viewChildren } from '@angular/core';

const KEY_STEPS: Record<string, (index: number, count: number) => number> = {
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  ArrowRight: (i, n) => (i + 1) % n,
  Home: () => 0,
  End: (_, n) => n - 1,
};

/**
 * Monday to Sunday as tabs, for phones, where the planner shows one day at a time. Arrow keys,
 * Home and End move between days (one tab stop for the row); a dot marks days with meals.
 */
@Component({
  selector: 'app-day-tabs',
  imports: [DatePipe],
  host: { class: 'day-tabs', role: 'tablist', 'aria-label': 'Days', '(keydown)': 'onKey($event)' },
  template: `
    @for (day of days(); track day; let i = $index) {
      <button
        #tab
        type="button"
        role="tab"
        class="day-tab"
        [id]="'day-tab-' + day"
        [attr.aria-controls]="'day-' + day + '-panel'"
        [attr.aria-selected]="day === selected()"
        [tabIndex]="day === selected() ? 0 : -1"
        [class.today]="day === today()"
        (click)="selected.set(day)"
      >
        <span class="day-tab-name">{{ day | date: 'EEE' }}</span>
        <span class="day-tab-date">{{ day | date: 'd' }}</span>
        <span class="day-tab-dot" [class.planned]="planned()[i] > 0" aria-hidden="true"></span>
        <span class="visually-hidden">{{ notes()[i] }}</span>
      </button>
    }
  `,
  styleUrl: './day-tabs.css',
})
export class DayTabs {
  readonly days = input.required<string[]>();
  readonly today = input.required<string>();
  /** How many meals each day has. */
  readonly planned = input.required<number[]>();
  readonly selected = model.required<string>();
  private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>('tab');

  /** Read out after each tab's visible "Mon 7", as the dot can't be. */
  protected readonly notes = computed(() =>
    this.days().map((day, i) => {
      const count = this.planned()[i];
      const meals = count === 0 ? 'nothing planned' : `${count} ${count === 1 ? 'meal' : 'meals'}`;
      return `${day === this.today() ? ', today' : ''}, ${meals}`;
    }),
  );

  protected onKey(event: KeyboardEvent): void {
    const step = KEY_STEPS[event.key];
    const days = this.days();
    if (!step || !(event.target as Element).matches('[role=tab]')) return;
    event.preventDefault();
    const index = step(days.indexOf(this.selected()), days.length);
    this.selected.set(days[index]);
    // Every tab is already there; only which one is selected changes
    this.tabs()[index].nativeElement.focus();
  }
}
