import { Component, inject, signal } from '@angular/core';
import { LocalRecords } from '../../core/local-records';
import { AccountService } from '../../sync/account.service';
import { PictureSync } from '../../sync/picture-sync';
import { SyncService } from '../../sync/sync.service';
import { HouseholdDetails } from './household-details';
import { HouseholdSetup } from './household-setup';
import { SignInForm } from './sign-in-form';

/** How long signing out or leaving waits for pictures to be sent, before warning instead. */
const SEND_WAIT_MS = 15_000;

/** Sign in, start or join a household, and see how sync is going: a section of Settings. */
@Component({
  selector: 'app-sharing',
  imports: [SignInForm, HouseholdSetup, HouseholdDetails],
  styleUrl: './sharing.css',
  template: `
    <p class="subtitle">Plan together, on every phone and computer in your household.</p>

    @if (!account.configured) {
      <p class="notice">
        Sharing between devices isn't set up yet. Everything is saved on this device for now.
      </p>
    } @else {
      @switch (account.state()) {
        @case ('checking') {
          <p>Checking whether you're signed in…</p>
        }
        @case ('signed-out') {
          <section class="panel intro" aria-labelledby="sign-in-heading">
            <h3 id="sign-in-heading">Sign in</h3>
            <p>
              Sign in, then start a household or join one, and your recipes, meal plan and shopping
              list will be the same on each of your devices. Without signing in, everything stays on
              this device. Signing in is by invitation only.
            </p>
            <app-sign-in-form />
          </section>
        }
        @case ('signed-in') {
          @let household = account.household();
          @if (household) {
            <app-household-details [household]="household" (leave)="leave()" />
          } @else if (household === null) {
            <app-household-setup />
          } @else if (account.householdFailed()) {
            <p class="notice">
              Your household couldn't be loaded. Check your connection.
              <button type="button" class="button" (click)="account.refreshHousehold()">
                Try again
              </button>
            </p>
          } @else {
            <p>Loading your household…</p>
          }

          <div class="signed-in-as">
            <p>
              Signed in as <strong>{{ account.user()?.email }}</strong>.
            </p>
            <button type="button" class="button" (click)="signOut()">Sign out</button>
          </div>
          <p class="hint">
            Signing out or leaving removes the household's data from this device. The household
            keeps it, ready for when you sign back in.
          </p>
        }
      }
    }
    <p class="visually-hidden" aria-live="polite">{{ announcement() }}</p>
  `,
})
export class Sharing {
  protected readonly account = inject(AccountService);
  private readonly sync = inject(SyncService);
  private readonly local = inject(LocalRecords);
  private readonly pictures = inject(PictureSync);
  protected readonly announcement = signal('');

  protected async leave(): Promise<void> {
    const name = this.account.household()?.name ?? 'the household';
    if (!(await this.confirmAfterSync(`Leave ${name}?`))) return;
    try {
      await this.account.leaveHousehold();
      this.announcement.set(`You left ${name}.`);
    } catch {
      this.announcement.set("Couldn't leave. Check your connection and try again.");
    }
  }

  protected async signOut(): Promise<void> {
    if (!(await this.confirmAfterSync('Sign out?'))) return;
    try {
      await this.account.signOut();
      this.announcement.set('Signed out.');
    } catch {
      this.announcement.set("Couldn't sign out. Check your connection and try again.");
    }
  }

  /** Sends what's waiting first, and warns if some of it couldn't be sent. */
  private async confirmAfterSync(question: string): Promise<boolean> {
    await this.sync.syncNow();
    const tooLong = new Promise<false>((resolve) => setTimeout(resolve, SEND_WAIT_MS, false));
    const picturesSent = await Promise.race([this.pictures.send(), tooLong]);
    const warning =
      this.local.hasPending() || !picturesSent
        ? " Some changes on this device haven't synced (you may be offline), and they'll be lost."
        : ' The household keeps its recipes, plan and shopping list.';
    return confirm(question + ' This removes them from this device.' + warning);
  }
}
