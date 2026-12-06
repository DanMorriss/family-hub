import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, email, form, pattern, required, submit } from '@angular/forms/signals';
import { AccountService } from '../../sync/account.service';
import { BackendError } from '../../sync/backend';

/** What Supabase says for an email it doesn't know: the app is invite-only. */
const NOT_INVITED = new Set(['otp_disabled', 'signup_disabled', 'user_not_found']);

/** Why the sign-in email wasn't sent, from Supabase's error code (none: it wasn't reached). */
function sendErrorMessage(code: string | undefined): string {
  if (!code) return "The email couldn't be sent. Check your connection and try again.";
  if (code === 'over_email_send_rate_limit') {
    return 'Too many sign-in emails for now. Wait a while, then try again.';
  }
  if (NOT_INVITED.has(code)) {
    return "That email hasn't been invited. This app is invite-only: ask whoever set it up to add you, or check the address.";
  }
  // The server answered but couldn't send it, e.g. its email settings are wrong
  return "The sign-in email couldn't be sent. Try again in a few minutes.";
}

/** Sign in by email: a link to tap, or a code to type (for an app added to the Home Screen). */
@Component({
  selector: 'app-sign-in-form',
  imports: [FormField],
  styleUrl: './sharing-parts.css',
  template: `
    <div #box class="sign-in">
      @if (sentTo(); as address) {
        <p id="code-sent" tabindex="-1" class="sent">
          We've sent a sign-in link to <strong>{{ address }}</strong>. Open it on this device, or
          type the code from the email here.
        </p>
        <form novalidate class="form-row" (submit)="signIn($event)">
          @let codeInvalid = codeForm.code().invalid() && codeForm.code().touched();
          <div class="field">
            <label for="sign-in-code">Code</label>
            <input
              id="sign-in-code"
              class="narrow-code"
              inputmode="numeric"
              autocomplete="one-time-code"
              [formField]="codeForm.code"
              [attr.aria-invalid]="codeInvalid || !!codeError()"
              [attr.aria-describedby]="codeInvalid || codeError() ? 'code-error' : null"
            />
          </div>
          <div class="field">
            <button type="submit" class="button primary">Sign in</button>
          </div>
          @if (codeInvalid || codeError()) {
            <p id="code-error" class="error row-error">
              {{ codeError() ?? codeForm.code().errors()[0].message }}
            </p>
          }
        </form>
        <button type="button" class="link-button" (click)="useAnotherEmail()">
          Use another email
        </button>
      } @else {
        <form novalidate class="form-row" (submit)="send($event)">
          @let emailInvalid = emailForm.email().invalid() && emailForm.email().touched();
          <div class="field grow">
            <label for="sign-in-email">Email</label>
            <input
              id="sign-in-email"
              type="email"
              autocomplete="email"
              [formField]="emailForm.email"
              [attr.aria-invalid]="emailInvalid || !!sendError()"
              [attr.aria-describedby]="emailInvalid || sendError() ? 'email-error' : null"
            />
          </div>
          <div class="field">
            <button type="submit" class="button primary">Email me a sign-in link</button>
          </div>
          @if (emailInvalid || sendError()) {
            <p id="email-error" class="error row-error">
              {{ sendError() ?? emailForm.email().errors()[0].message }}
            </p>
          }
        </form>
      }
    </div>
  `,
})
export class SignInForm {
  private readonly account = inject(AccountService);
  private readonly injector = inject(Injector);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  protected readonly sentTo = signal<string | null>(null);
  protected readonly sendError = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);

  private readonly emailModel = signal({ email: '' });
  protected readonly emailForm = form(this.emailModel, (p) => {
    required(p.email, { message: 'Enter your email address.' });
    email(p.email, { message: "That isn't an email address. Check it and try again." });
  });

  private readonly codeModel = signal({ code: '' });
  protected readonly codeForm = form(this.codeModel, (p) => {
    required(p.code, { message: 'Enter the code from the email.' });
    pattern(p.code, /^\s*\d{6,10}\s*$/, {
      message: 'The code is the number in the email, e.g. 123456.',
    });
  });

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    this.sendError.set(null);
    const ok = await submit(this.emailForm, async () => {
      const address = this.emailModel().email.trim();
      try {
        await this.account.sendCode(address);
        this.sentTo.set(address);
        this.focus('#code-sent');
      } catch (error) {
        const code = error instanceof BackendError ? error.code : undefined;
        this.sendError.set(sendErrorMessage(code));
        this.focus('#sign-in-email');
      }
      return undefined;
    });
    if (!ok) this.focus('#sign-in-email');
  }

  protected async signIn(event: Event): Promise<void> {
    event.preventDefault();
    this.codeError.set(null);
    const ok = await submit(this.codeForm, async () => {
      try {
        await this.account.verifyCode(this.sentTo()!, this.codeModel().code.trim());
      } catch (error) {
        this.codeError.set(
          error instanceof BackendError
            ? "That code didn't work: it may be wrong, or expired. Check it, or send another email."
            : "Couldn't sign in. Check your connection and try again.",
        );
        this.focus('#sign-in-code');
      }
      return undefined;
    });
    if (!ok) this.focus('#sign-in-code');
  }

  protected useAnotherEmail(): void {
    this.sentTo.set(null);
    this.codeModel.set({ code: '' });
    this.codeError.set(null);
    this.focus('#sign-in-email');
  }

  private focus(selector: string): void {
    afterNextRender(() => this.box().nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
