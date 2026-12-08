import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { FormField, form, pattern, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { ImportedRecipe } from '../../core/recipe-schema';
import { AccountService } from '../../sync/account.service';
import { RecipeImporter } from './recipe-importer';
import { messageFor } from '../../shared/server-functions';

const PASTE_INSTEAD = 'Copy the ingredients from the page and use Paste a list below instead.';

type ImportProblem =
  | 'sign-in'
  | 'no-household'
  | 'bad-url'
  | 'not-found'
  | 'no-recipe'
  | 'not-a-page'
  | 'site-refused'
  | 'too-many-redirects'
  | 'timeout'
  | 'busy'
  | 'offline'
  | 'unavailable';

const MESSAGES: Record<ImportProblem, string> = {
  'sign-in': 'Sign in on the Sharing page to import from a link.',
  'no-household': 'Start or join a household on the Sharing page to import from a link.',
  'bad-url': "That doesn't look like a web page address.",
  'not-found': "Couldn't find that website. Check the address.",
  'no-recipe': `Couldn't find a recipe on that page. ${PASTE_INSTEAD}`,
  'not-a-page': `That link isn't a recipe page. ${PASTE_INSTEAD}`,
  'site-refused': `That site wouldn't let us read the page. ${PASTE_INSTEAD}`,
  'too-many-redirects': `That link kept redirecting. ${PASTE_INSTEAD}`,
  timeout: 'That site took too long to answer. Try again, or paste the ingredients instead.',
  busy: 'Too busy just now. Try again in a minute.',
  offline: "Couldn't connect. Check your connection and try again.",
  unavailable: "Importing isn't available here. It works on the live site.",
};

/** "Start from a link": fetches a recipe page and hands the recipe to the form to check. */
@Component({
  selector: 'app-recipe-import-panel',
  imports: [FormField, RouterLink],
  template: `
    <section class="panel import-panel" aria-labelledby="import-heading">
      <h2 id="import-heading">Start from a link</h2>
      @if (account.state() === 'signed-in') {
        <form #formEl class="import-form" novalidate (submit)="import($event)">
          <div class="field grow">
            <label for="import-url">Recipe page address</label>
            @let invalid = (f.url().invalid() && f.url().touched()) || !!problem();
            <input
              id="import-url"
              type="url"
              inputmode="url"
              autocomplete="off"
              placeholder="https://"
              [formField]="f.url"
              [attr.aria-invalid]="invalid"
              [attr.aria-describedby]="invalid ? 'import-error' : 'import-hint'"
            />
          </div>
          <button type="submit" class="button primary" [disabled]="f().submitting()">
            {{ f().submitting() ? 'Importing…' : 'Import' }}
          </button>
        </form>
        @if (problem() || (f.url().invalid() && f.url().touched())) {
          <p id="import-error" class="error">
            {{ problem() ?? f.url().errors()[0].message }}
          </p>
        } @else {
          <p id="import-hint" class="hint">
            Works with most recipe websites. You can check and change everything before saving.
          </p>
        }
      } @else {
        <p>To fill this in from a recipe website, <a routerLink="/sharing">sign in</a> first.</p>
      }
    </section>
  `,
})
export class RecipeImportPanel {
  readonly imported = output<ImportedRecipe>();

  protected readonly account = inject(AccountService);
  private readonly importer = inject(RecipeImporter);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  protected readonly problem = signal<string | null>(null);
  private readonly model = signal({ url: '' });
  protected readonly f = form(this.model, (p) => {
    required(p.url, { message: "Paste the address of the recipe's page." });
    pattern(p.url, /^\s*(https?:\/\/)?[^\s/.]+\.[^\s]+\s*$/i, {
      message: "That doesn't look like a web page address.",
    });
  });

  protected async import(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set(null);
    const ok = await submit(this.f, async () => {
      const raw = this.model().url.trim();
      try {
        this.imported.emit(
          await this.importer.import(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`),
        );
      } catch (error) {
        this.problem.set(messageFor(MESSAGES, error));
      }
      return undefined;
    });
    if (!ok || this.problem()) {
      this.formEl()?.nativeElement.querySelector<HTMLElement>('#import-url')?.focus();
    }
  }
}
