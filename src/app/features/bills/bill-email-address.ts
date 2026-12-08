import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ServerFunctions, messageFor } from '../../shared/server-functions';

const MESSAGES = {
  'sign-in': 'Sign in, in Settings, to have providers’ emails sent here.',
  'not-adult': 'Only the household’s adults can see its address.',
  'not-set-up': 'Emails aren’t set up for this app yet: see “Bill emails” in its README.',
  offline: 'You’re offline. Try again once you’re connected.',
  unavailable: 'Couldn’t get the address. Try again in a moment.',
};

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'shown'; address: string }
  | { kind: 'failed'; message: string };

/**
 * The household's address for providers' emails (api/email-address.ts), to copy into a mail
 * filter, and how to set one up. Fetched only when asked for, as it means signing in.
 */
@Component({
  selector: 'app-bill-email-address',
  template: `
    <div class="email-address">
      <h3>Send providers’ emails here</h3>
      @switch (state().kind) {
        @case ('shown') {
          <label for="email-address">The household’s address</label>
          <div class="copy-row">
            <input id="email-address" readonly [value]="address()" />
            <button type="button" class="button" (click)="copy()">Copy</button>
          </div>
          <p class="muted">
            Anything sent here is read by Claude and kept for a year, so send only bills.
          </p>
          <details>
            <summary>How to forward them automatically</summary>
            <ol>
              <li>
                <strong>Gmail:</strong> in Settings, See all settings, Forwarding and POP/IMAP, add
                this as a forwarding address. Gmail sends a confirmation code, which shows up under
                Emails here within a minute or so. Then make a filter for your providers (such as
                <em>from:aviva.co.uk OR from:octopus.energy</em>) that forwards to it.
              </li>
              <li>
                <strong>Outlook:</strong> in Settings, Mail, Rules, add a rule for your providers
                with the action <em>Redirect to</em> this address. (<em>Forward to</em> loses who
                it’s from.)
              </li>
              <li>
                <strong>Any email, by hand:</strong> forward it here. Claude finds who it was from.
              </li>
            </ol>
          </details>
        }
        @case ('loading') {
          <p>Getting the address…</p>
        }
        @default {
          <p class="muted">
            Emails from your providers can show up here, filed under their bills, with what needs
            doing.
          </p>
          @if (failed(); as message) {
            <p class="error">{{ message }}</p>
          }
          <button type="button" class="button" id="show-email-address" (click)="show()">
            Show the address
          </button>
        }
      }
      <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>
    </div>
  `,
  styles: `
    h3 {
      font-size: 1rem;
      margin: 0 0 0.25rem;
    }
    .copy-row {
      display: flex;
      gap: 0.5rem;
    }
    .copy-row input {
      flex: 1;
      min-width: 0;
    }
    ol {
      padding-left: 1.25rem;
    }
    li + li {
      margin-top: 0.5rem;
    }
    summary {
      min-height: 2.75rem;
      display: flex;
      align-items: center;
      cursor: pointer;
    }
  `,
})
export class BillEmailAddress {
  private readonly server = inject(ServerFunctions);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly state = signal<State>({ kind: 'idle' });
  protected readonly spoken = signal('');

  protected readonly address = computed(() => {
    const state = this.state();
    return state.kind === 'shown' ? state.address : '';
  });
  protected readonly failed = computed(() => {
    const state = this.state();
    return state.kind === 'failed' ? state.message : null;
  });

  /** Focus moves to the address once it's there, or back to the button to try again. */
  protected async show(): Promise<void> {
    this.state.set({ kind: 'loading' });
    try {
      const body = (await this.server.post('/api/email-address', {})) as { address?: unknown };
      if (typeof body.address !== 'string') throw new Error('no address');
      this.state.set({ kind: 'shown', address: body.address });
      this.focus('email-address');
    } catch (error) {
      this.state.set({ kind: 'failed', message: messageFor(MESSAGES, error) });
      this.focus('show-email-address');
    }
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.address());
      this.spoken.set('Copied the address.');
    } catch {
      this.doc.querySelector<HTMLInputElement>('#email-address')?.select();
      this.spoken.set('Couldn’t copy it: it’s selected, to copy yourself.');
    }
  }

  private focus(id: string): void {
    afterNextRender(() => this.doc.getElementById(id)?.focus(), { injector: this.injector });
  }
}
