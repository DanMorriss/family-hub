import { Component, computed, input } from '@angular/core';
import { BillCategory, BillTotals } from '../../core/bill-summary';
import { PoundsPipe } from './pounds.pipe';

/** What it all costs, how that's changed in a year, and how it splits by category. */
@Component({
  selector: 'app-bill-overview',
  imports: [PoundsPipe],
  template: `
    @let t = totals();
    <section class="panel overview" aria-labelledby="overview-heading">
      <h2 id="overview-heading">What goes out</h2>
      <dl class="totals">
        <div>
          <dt>A month</dt>
          <dd>{{ t.monthly | pounds }}</dd>
        </div>
        <div>
          <dt>A year</dt>
          <dd>{{ t.yearly | pounds }}</dd>
        </div>
        <div>
          <dt>Since a year ago</dt>
          <dd [class.rise]="change() > 0">
            {{ change() | pounds: 'change' }}<span class="per"> a month</span>
          </dd>
        </div>
      </dl>

      @if (rises().length) {
        <h3>Biggest rises this year</h3>
        <ul class="rises">
          @for (rise of rises(); track rise.bill.id) {
            <li>
              <span class="rise-name">{{ rise.bill.name }}</span>
              <span>
                {{ rise.before | pounds }} to {{ rise.now | pounds }},
                <strong class="rise">{{ rise.perYear | pounds: 'change' }} a year</strong>
              </span>
            </li>
          }
        </ul>
      }

      <h3 id="split-heading">A month, by category</h3>
      <ul class="split" aria-labelledby="split-heading">
        @for (c of bars(); track c.name) {
          <li>
            <span class="split-name">{{ c.name }}</span>
            <span class="split-track" aria-hidden="true">
              <span class="split-bar" [style.width.%]="c.share"></span>
            </span>
            <span class="split-amount">{{ c.monthly | pounds }}</span>
          </li>
        }
      </ul>
    </section>
  `,
  styleUrl: './bill-overview.css',
})
export class BillOverview {
  readonly totals = input.required<BillTotals>();
  readonly categories = input.required<BillCategory[]>();

  protected readonly rises = computed(() => this.totals().rises.slice(0, 3));
  protected readonly change = computed(() => this.totals().monthly - this.totals().monthlyYearAgo);

  /** Biggest first, each as a share of the biggest. */
  protected readonly bars = computed(() => {
    const sorted = [...this.categories()].sort((a, b) => b.monthly - a.monthly);
    const most = sorted[0]?.monthly || 1;
    return sorted.map((c) => ({ ...c, share: Math.max(1, (c.monthly / most) * 100) }));
  });
}
