import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { Bill, FREQUENCY_LABELS, METHOD_LABELS } from '../../core/bill-models';
import { nextDue, priceOn } from '../../core/bill-schedule';
import { BillStore } from '../../core/bill-store';
import { PoundsPipe } from './pounds.pipe';

/** One bill in its category: what it costs, when it's next due, and what needs doing. */
@Component({
  selector: 'app-bill-row',
  imports: [DatePipe, PoundsPipe],
  template: `
    @let b = bill();
    <div class="bill-main">
      <button type="button" class="bill-name" [id]="'open-bill-' + b.id" (click)="opened.emit()">
        {{ b.name }}
      </button>
      <p class="bill-meta">
        @if (b.provider) {
          <span>{{ b.provider }}</span>
        }
        <span>{{ methodLabels[b.method] }}</span>
        @if (b.paidFrom) {
          <span>from {{ b.paidFrom }}</span>
        }
        @if (person(); as name) {
          <span>{{ name }}’s</span>
        }
        @if (b.accountUrl) {
          <a [href]="b.accountUrl" target="_blank" rel="noopener noreferrer"
            >Account<span class="visually-hidden">: {{ b.name }}</span></a
          >
        }
        @if (b.phone) {
          <a [href]="'tel:' + b.phone">{{ b.phone }}</a>
        }
      </p>
      <p class="bill-tags">
        @if (needsPaying()) {
          <span class="tag alert">Needs paying</span>
        }
        @if (renews(); as renews) {
          <span class="tag">Renews {{ renews | date: 'd MMM' }}</span>
        }
        @if (b.varies) {
          <span class="tag plain">Varies</span>
        }
      </p>
    </div>
    <p class="bill-amount">
      <strong>{{ status().price | pounds }}</strong>
      <span class="muted">{{ frequencyLabels[b.frequency] }}</span>
      @if (status().next; as next) {
        <span class="muted">Next {{ next | date: 'd MMM' }}</span>
      }
    </p>
  `,
  styleUrl: './bill-row.css',
})
export class BillRow {
  readonly bill = input.required<Bill>();
  /** The family member it's for, if anyone. */
  readonly person = input<string>();
  /** From the page's attention list (core/bill-summary.ts). */
  readonly needsPaying = input(false);
  readonly renews = input<string | null>(null);
  readonly opened = output<void>();

  private readonly today = inject(BillStore).today;
  protected readonly methodLabels = METHOD_LABELS;
  protected readonly frequencyLabels = FREQUENCY_LABELS;

  protected readonly status = computed(() => ({
    price: priceOn(this.bill(), this.today),
    next: nextDue(this.bill(), this.today),
  }));
}
