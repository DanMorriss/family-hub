import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { MAX_RECIPE_TEXT } from '../../core/models';
import { ImportedRecipe } from '../../core/recipe-schema';
import { AccountService } from '../../sync/account.service';
import { PreparedPhoto, preparePhoto } from './recipe-photo';
import { RecipeTidier } from './recipe-tidier';
import { ServerCallFailed, messageFor } from '../../shared/server-functions';

type TidyProblem =
  | 'sign-in'
  | 'no-household'
  | 'not-set-up'
  | 'empty'
  | 'too-big'
  | 'bad-image'
  | 'no-recipe'
  | 'refused'
  | 'busy'
  | 'unreadable'
  | 'offline'
  | 'unavailable';

const MESSAGES: Record<TidyProblem, string> = {
  'sign-in': 'Sign in on the Sharing page to use this.',
  'no-household': 'Start or join a household on the Sharing page to use this.',
  'not-set-up': "Tidying up isn't set up yet: the site needs its Anthropic API key.",
  empty: 'Paste a recipe first.',
  'too-big': "That's too much to read in one go. Paste just the one recipe.",
  'bad-image': "Couldn't open that photo. Try a JPEG or PNG.",
  'no-recipe': "That doesn't look like a recipe.",
  refused: "Couldn't read that one. Try pasting just the recipe's text.",
  busy: 'Too busy just now. Try again in a minute.',
  unreadable: "Couldn't read a recipe from that. Try again, or paste the ingredients instead.",
  offline: "Couldn't connect. Check your connection and try again.",
  unavailable: "Tidying up isn't available here. It works on the live site.",
};

/** "Paste the whole recipe, or use a photo": Claude reads it and hands it to the form to check. */
@Component({
  selector: 'app-recipe-tidy-panel',
  imports: [FormField, RouterLink],
  template: `
    <details class="panel import-panel tidy-panel">
      <summary>Paste the whole recipe, or use a photo</summary>
      @if (account.state() === 'signed-in') {
        <form #formEl class="tidy-form" novalidate (submit)="tidyText($event)">
          <div class="field">
            <label for="tidy-text">Recipe text</label>
            <textarea
              id="tidy-text"
              rows="6"
              [formField]="f.text"
              [attr.aria-invalid]="!!problem() && problemFrom() === 'text'"
              [attr.aria-describedby]="problem() ? 'tidy-error' : 'tidy-hint'"
            ></textarea>
          </div>
          <div class="tidy-actions">
            <button type="submit" class="button primary" [disabled]="busy()">
              {{ f().submitting() ? 'Reading…' : 'Tidy up' }}
            </button>
            <input
              id="tidy-photo"
              class="visually-hidden file-input"
              type="file"
              accept="image/*"
              [disabled]="busy()"
              [attr.aria-describedby]="problem() ? 'tidy-error' : 'tidy-hint'"
              (change)="tidyPhoto($event)"
            />
            <label for="tidy-photo" class="button" [class.disabled]="busy()">
              {{ readingPhoto() ? 'Reading the photo…' : 'Use a photo' }}
            </label>
          </div>
        </form>
        @if (problem()) {
          <p id="tidy-error" class="error">{{ problem() }}</p>
        } @else {
          <p id="tidy-hint" class="hint">
            Claude sorts out the name, ingredients, aisles and method. You can check and change
            everything before saving.
          </p>
        }
      } @else {
        <p>To fill this in from text or a photo, <a routerLink="/sharing">sign in</a> first.</p>
      }
    </details>
  `,
})
export class RecipeTidyPanel {
  readonly tidied = output<ImportedRecipe>();

  protected readonly account = inject(AccountService);
  private readonly tidier = inject(RecipeTidier);
  private readonly injector = inject(Injector);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  protected readonly problem = signal<string | null>(null);
  protected readonly problemFrom = signal<'text' | 'photo'>('text');
  protected readonly readingPhoto = signal(false);
  private readonly model = signal({ text: '' });
  protected readonly f = form(this.model, (p) => {
    required(p.text, { message: MESSAGES['empty'] });
    maxLength(p.text, MAX_RECIPE_TEXT, { message: MESSAGES['too-big'] });
  });
  protected readonly busy = computed(() => this.f().submitting() || this.readingPhoto());

  protected async tidyText(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set(null);
    const ok = await submit(this.f, async () => {
      await this.run('text', () => this.tidier.tidy({ text: this.model().text }));
      return undefined;
    });
    if (!ok) this.fail('text', MESSAGES[this.model().text.trim() ? 'too-big' : 'empty']);
  }

  protected async tidyPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.problem.set(null);
    this.readingPhoto.set(true);
    await this.run('photo', async () => {
      const image: PreparedPhoto | null = await preparePhoto(file);
      if (!image) throw new ServerCallFailed('bad-image');
      return this.tidier.tidy({ image });
    });
  }

  private async run(from: 'text' | 'photo', read: () => Promise<ImportedRecipe>): Promise<void> {
    let recipe: ImportedRecipe;
    try {
      recipe = await read();
    } catch (error) {
      // Enabled again before focus goes back to the photo picker
      this.readingPhoto.set(false);
      this.fail(from, messageFor(MESSAGES, error));
      return;
    }
    this.readingPhoto.set(false);
    this.tidied.emit(recipe);
  }

  /** Shows what went wrong and puts focus back where it came from, described by the message. */
  private fail(from: 'text' | 'photo', message: string): void {
    this.problemFrom.set(from);
    this.problem.set(message);
    const id = from === 'text' ? '#tidy-text' : '#tidy-photo';
    // Once the error is rendered, so the field is announced with it
    afterNextRender(() => this.formEl()?.nativeElement.querySelector<HTMLElement>(id)?.focus(), {
      injector: this.injector,
    });
  }
}
