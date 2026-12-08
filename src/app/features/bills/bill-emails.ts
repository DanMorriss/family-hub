import { DatePipe } from '@angular/common';
import { Component, computed, inject, output } from '@angular/core';
import { sentOn } from '../../core/bill-email';
import { BillEmailAddress } from './bill-email-address';
import { EmailView } from './email-view';

/** Providers' emails not yet dealt with, each with its bill and anything to act on. */
@Component({
  selector: 'app-bill-emails',
  imports: [BillEmailAddress, DatePipe],
  template: `
    <section class="panel bill-emails" aria-labelledby="emails-heading">
      <h2 id="emails-heading" tabindex="-1">Emails</h2>
      @if (rows().length) {
        <ul class="plain-list">
          @for (row of rows(); track row.id) {
            <li>
              <button
                type="button"
                class="link-button email-link"
                [id]="'open-email-' + row.id"
                (click)="opened.emit(row.id)"
              >
                {{ row.subject }}
              </button>
              <span class="muted">{{ row.about }} · {{ row.sent | date: 'd MMM' }}</span>
              @if (row.flag) {
                &ngsp;<span [class]="row.urgent ? 'tag alert' : 'tag'">{{ row.flag }}</span>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="muted">No emails waiting.</p>
      }
      <app-bill-email-address />
    </section>
  `,
  styleUrl: './bill-emails.css',
})
export class BillEmails {
  readonly opened = output<string>();
  private readonly view = inject(EmailView);

  protected readonly rows = computed(() =>
    this.view.waiting().map(({ email, bill, sender, flag, reading }) => ({
      id: email.id,
      subject: email.subject.trim() || '(No subject)',
      about: bill ? bill.name : `New sender: ${email.fromName || sender}`,
      sent: sentOn(email),
      flag,
      urgent: reading?.action === 'payment-problem',
    })),
  );
}
