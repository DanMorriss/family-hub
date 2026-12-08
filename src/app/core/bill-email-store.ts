import { Service, computed, inject } from '@angular/core';
import { BillEmail } from './bill-email-models';
import { LocalRecords } from './local-records';

/**
 * Providers' emails, as api/inbound-email.ts stores them: newest first. Only adults' devices
 * have them (core/synced-collection.ts ADULT_KINDS). A year after arriving, the server deletes
 * them.
 */
@Service()
export class BillEmailStore {
  private readonly local = inject(LocalRecords);
  private readonly records = this.local.collection<BillEmail>('bill-email');

  readonly emails = computed(() =>
    [...this.records.items()].sort((a, b) => b.receivedAt - a.receivedAt),
  );

  byId(id: string): BillEmail | undefined {
    return this.records.get(id);
  }

  setHandled(email: BillEmail, handled: boolean): void {
    this.records.put(email.id, { ...(this.byId(email.id) ?? email), handled });
  }

  /** Gives the email deleted, for Undo. */
  remove(id: string): BillEmail | undefined {
    const email = this.byId(id);
    if (email) this.records.remove(id);
    return email;
  }

  restore(email: BillEmail): void {
    this.records.put(email.id, email);
  }
}
