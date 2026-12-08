import { Service, computed, inject } from '@angular/core';
import { EmailReading, filingOf, readingFrom, senderOf } from '../../core/bill-email';
import { BillEmail, EmailAction } from '../../core/bill-email-models';
import { BillEmailStore } from '../../core/bill-email-store';
import { Bill } from '../../core/bill-models';
import { BillStore } from '../../core/bill-store';
import { AccountService } from '../../sync/account.service';

/** An email with what Claude read in it, who it's really from, and the bill it's about. */
export interface EmailRow {
  email: BillEmail;
  reading: EmailReading | null;
  sender: string;
  bill: Bill | null;
  /** The bill's sender that it matched, e.g. aviva.co.uk for quotes@mail.aviva.co.uk. */
  filedBy: string | null;
  /** What it asks for, to flag, or null for nothing. */
  flag: string | null;
}

const FLAGS: Record<EmailAction, string | null> = {
  'renewal-quote': 'Renewal quote',
  'price-change': 'Price change',
  'payment-due': 'Payment due',
  'payment-problem': 'Payment problem',
  'contract-ending': 'Contract ending',
  'other-action': 'Needs action',
  none: null,
};

/** Providers' emails, each with its bill: the household's members can forward them by hand. */
@Service()
export class EmailView {
  private readonly emails = inject(BillEmailStore);
  private readonly bills = inject(BillStore);
  private readonly account = inject(AccountService);

  readonly rows = computed<EmailRow[]>(() => {
    const members = this.account.household()?.members ?? [];
    const bills = this.bills.bills();
    return this.emails.emails().map((email) => {
      const reading = readingFrom(email.reading);
      const filing = filingOf(email, bills, members);
      return {
        email,
        reading,
        sender: senderOf(email, members),
        bill: filing?.bill ?? null,
        filedBy: filing?.sender ?? null,
        flag: reading && !reading.isBill ? 'Not a bill' : reading ? FLAGS[reading.action] : null,
      };
    });
  });

  /** Not dealt with yet: shown on the bills page. */
  readonly waiting = computed(() => this.rows().filter((r) => !r.email.handled));

  row(id: string): EmailRow | undefined {
    return this.rows().find((r) => r.email.id === id);
  }

  forBill(id: string): EmailRow[] {
    return this.rows().filter((r) => r.bill?.id === id);
  }
}
