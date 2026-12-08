import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, required, submit } from '@angular/forms/signals';
import { BillStore } from '../../core/bill-store';
import { AccountService } from '../../sync/account.service';
import { BackendError } from '../../sync/backend';

/** Signed in, not in a household yet: start one, or join one with its code. */
@Component({
  selector: 'app-household-setup',
  imports: [FormField],
  styleUrl: './sharing-parts.css',
  template: `
    <div class="setup-grid">
      <section class="panel" aria-labelledby="start-heading">
        <h3 id="start-heading">Start a household</h3>
        <p class="hint">
          Your recipes, plan and shopping list move into it. You'll get a code to share.
        </p>
        <form novalidate (submit)="create($event)">
          @let nameInvalid = startForm.name().invalid() && startForm.name().touched();
          <div class="field">
            <label for="household-name">Household name</label>
            <input
              id="household-name"
              autocomplete="off"
              [formField]="startForm.name"
              [attr.aria-invalid]="nameInvalid"
              [attr.aria-describedby]="nameInvalid ? 'household-name-error' : null"
            />
            @if (nameInvalid) {
              <p id="household-name-error" class="error">
                {{ startForm.name().errors()[0].message }}
              </p>
            }
          </div>
          <button type="submit" class="button primary">Start household</button>
          @if (startError()) {
            <p class="error" role="alert">{{ startError() }}</p>
          }
        </form>
      </section>

      <section class="panel" aria-labelledby="join-heading">
        <h3 id="join-heading">Join a household</h3>
        <p class="hint">
          Type the code from whoever started it. What's on this device is added to theirs.
        </p>
        @if (billCount()) {
          <p class="notice" id="join-bills-warning">
            You'll join as a child, and only adults see bills, so the {{ billCount() }}
            {{ billCount() === 1 ? 'bill' : 'bills' }} on this device will be deleted. To keep them,
            start a household instead, or note them down first.
          </p>
        }
        <form novalidate (submit)="join($event)">
          @let codeInvalid = joinForm.code().invalid() && joinForm.code().touched();
          <div class="field">
            <label for="join-code">Household code</label>
            <input
              id="join-code"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              [formField]="joinForm.code"
              [attr.aria-invalid]="codeInvalid || !!joinError()"
              [attr.aria-describedby]="describedBy(codeInvalid)"
            />
            @if (codeInvalid || joinError()) {
              <p id="join-code-error" class="error">
                {{ joinError() ?? joinForm.code().errors()[0].message }}
              </p>
            }
          </div>
          <button type="submit" class="button primary">Join household</button>
        </form>
      </section>
    </div>
  `,
})
export class HouseholdSetup {
  private readonly account = inject(AccountService);
  /** Bills on this device, which joining as a child deletes. */
  private readonly bills = inject(BillStore);
  protected readonly billCount = computed(() => this.bills.bills().length);

  protected readonly startError = signal<string | null>(null);
  protected readonly joinError = signal<string | null>(null);

  private readonly startModel = signal({ name: 'Our kitchen' });
  protected readonly startForm = form(this.startModel, (p) =>
    required(p.name, { message: 'Give the household a name.' }),
  );

  private readonly joinModel = signal({ code: '' });
  protected readonly joinForm = form(this.joinModel, (p) =>
    required(p.code, { message: 'Enter the household code.' }),
  );

  protected describedBy(codeInvalid: boolean): string | null {
    const ids = [
      codeInvalid || this.joinError() ? 'join-code-error' : '',
      this.billCount() ? 'join-bills-warning' : '',
    ].filter(Boolean);
    return ids.join(' ') || null;
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    this.startError.set(null);
    await submit(this.startForm, async () => {
      try {
        await this.account.createHousehold(this.startModel().name.trim());
      } catch {
        this.startError.set(
          "The household couldn't be started. Check your connection and try again.",
        );
      }
      return undefined;
    });
  }

  protected async join(event: Event): Promise<void> {
    event.preventDefault();
    this.joinError.set(null);
    await submit(this.joinForm, async () => {
      try {
        await this.account.joinHousehold(this.joinModel().code);
      } catch (error) {
        this.joinError.set(joinMessage(error));
      }
      return undefined;
    });
  }
}

function joinMessage(error: unknown): string {
  const message = error instanceof BackendError ? error.message : '';
  if (message.includes('No household')) {
    return 'No household has that code. Check it with whoever shared it.';
  }
  if (message.includes('full')) return 'That household is full (10 people).';
  return "Couldn't join. Check your connection and try again.";
}
