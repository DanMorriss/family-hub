import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Payday } from '../../core/bill-models';
import { BillStore } from '../../core/bill-store';
import { paydaySummary } from '../../core/bill-summary';
import { PoundsPipe } from './pounds.pipe';

const LAST_WORKING_DAY = 'last';
const ORDINAL = new Intl.PluralRules('en-GB', { type: 'ordinal' });
const SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };

/** What goes out between one payday and the next, and what's still to go. */
@Component({
  selector: 'app-bill-payday',
  imports: [DatePipe, PoundsPipe],
  template: `
    @let s = summary();
    <section class="panel payday" aria-labelledby="payday-heading">
      <div class="payday-head">
        <h2 id="payday-heading">Until payday</h2>
        <div class="field">
          <label for="payday-choice">Payday</label>
          <select id="payday-choice" (change)="choose($event)">
            <option [value]="lastWorkingDay" [selected]="choice() === lastWorkingDay">
              Last working day
            </option>
            @for (day of days; track day.value) {
              <option [value]="day.value" [selected]="choice() === day.value">
                The {{ day.label }}
              </option>
            }
          </select>
        </div>
      </div>
      <p>
        From {{ s.start | date: 'EEE d MMM' }} to {{ s.end | date: 'EEE d MMM' }}:
        <strong>{{ s.total | pounds }}</strong> in all,
        <strong>{{ s.stillToGo | pounds }}</strong> still to go.
      </p>
      @if (s.occurrences.length) {
        <ul class="coming">
          @for (o of s.occurrences; track o.bill.id + o.due) {
            <li [class.done]="o.paid">
              <span class="date">{{ o.due | date: 'EEE d' }}</span>
              <span class="name">{{ o.bill.name }}</span>
              <span class="amount">{{ o.amount | pounds }}</span>
              <span class="state">{{ state(o.paid, o.auto, o.needsPaying) }}</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styleUrl: './bill-payday.css',
})
export class BillPayday {
  private readonly store = inject(BillStore);
  protected readonly lastWorkingDay = LAST_WORKING_DAY;
  protected readonly days = Array.from({ length: 31 }, (_, i) => ({
    value: String(i + 1),
    label: `${i + 1}${SUFFIX[ORDINAL.select(i + 1)]}`,
  }));

  protected readonly choice = computed(() => {
    const payday = this.store.payday();
    return payday.kind === 'day' ? String(payday.day) : LAST_WORKING_DAY;
  });

  protected readonly summary = computed(() =>
    paydaySummary(
      this.store.bills(),
      (bill, due) => this.store.occurrence(bill, due),
      this.store.payday(),
      this.store.today,
    ),
  );

  protected choose(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const payday: Payday =
      value === LAST_WORKING_DAY ? { kind: 'last-working-day' } : { kind: 'day', day: +value };
    this.store.setPayday(payday);
  }

  protected state(paid: boolean, auto: boolean, needsPaying: boolean): string {
    if (paid) return auto ? 'Taken' : 'Paid';
    if (needsPaying) return 'Needs paying';
    return auto ? 'To be taken' : 'To pay';
  }
}
