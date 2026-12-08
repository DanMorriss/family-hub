import { DatePipe } from '@angular/common';
import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { sentOn } from '../../core/bill-email';
import { Bill } from '../../core/bill-models';
import { BillStore } from '../../core/bill-store';
import { EmailText } from './email-text';
import { EmailView } from './email-view';

/** A bill's emails, newest first, each to open, and who they come from. */
@Component({
  selector: 'app-bill-email-list',
  imports: [DatePipe, EmailText],
  template: `
    @let senders = bill().senders ?? [];
    @if (rows().length || senders.length || stopped()) {
      <section class="sheet-group" aria-labelledby="bill-emails-heading">
        <h3 id="bill-emails-heading" tabindex="-1">
          Emails<span class="visually-hidden"> about {{ bill().name }}</span>
        </h3>
        @if (rows().length) {
          <ul class="plain-list">
            @for (row of rows(); track row.id) {
              <li>
                <details class="disclosure" (toggle)="toggled(row.id, $event)">
                  <summary>
                    {{ row.subject }} <span class="muted">{{ row.sent | date: 'd MMM y' }}</span>
                  </summary>
                  @if (row.summary) {
                    <p class="notice">{{ row.summary }}</p>
                  }
                  @if (opened().has(row.id)) {
                    <app-email-text [email]="row.email" />
                  }
                </details>
              </li>
            }
          </ul>
        }
        @if (!rows().length && !senders.length) {
          <p class="muted">No emails are filed here now.</p>
        }
        @if (senders.length) {
          <p class="muted">Filed here: emails from</p>
          <ul class="plain-list senders">
            @for (sender of senders; track sender) {
              <li>
                {{ sender }}
                <button type="button" class="link-button" (click)="stop(sender)">
                  Stop<span class="visually-hidden"> filing emails from {{ sender }} here</span>
                </button>
              </li>
            }
          </ul>
        }
      </section>
    }
    <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
  `,
  styles: `
    .senders li {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .senders .link-button {
      min-height: 2.75rem;
    }
  `,
})
export class BillEmailList {
  readonly bill = input.required<Bill>();
  private readonly view = inject(EmailView);
  private readonly store = inject(BillStore);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly spoken = signal('');
  /** A sender was taken away here: the section stays, to keep focus in it, if it's empty now. */
  /** The emails open to read: only those have their text laid out. */
  protected readonly opened = linkedSignal<string, ReadonlySet<string>>({
    source: computed(() => this.bill().id),
    computation: () => new Set(),
  });
  protected readonly stopped = linkedSignal<string, boolean>({
    source: computed(() => this.bill().id),
    computation: () => false,
  });

  protected readonly rows = computed(() =>
    this.view.forBill(this.bill().id).map(({ email, reading }) => ({
      id: email.id,
      subject: email.subject.trim() || '(No subject)',
      sent: sentOn(email),
      summary: reading?.summary ?? '',
      email,
    })),
  );

  protected toggled(id: string, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    this.opened.update((ids) => {
      const next = new Set(ids);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** The sender's button goes with it; focus stays in the section, on its heading. */
  protected stop(sender: string): void {
    this.store.removeSender(this.bill(), sender);
    this.stopped.set(true);
    this.spoken.set(`Emails from ${sender} are no longer filed here.`);
    afterNextRender(() => this.doc.getElementById('bill-emails-heading')?.focus(), {
      injector: this.injector,
    });
  }
}
