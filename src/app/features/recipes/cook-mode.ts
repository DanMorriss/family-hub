import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';
import { PageSwipe } from '../../shared/page-swipe';
import { QuantityPipe } from '../../shared/quantity.pipe';
import { keepScreenOn } from '../../shared/wake-lock';

/** Where the arrow keys already do something: moving a caret, a slider, tabs or a list. */
const OWNS_ARROW_KEYS =
  'input, textarea, select, dialog, [contenteditable], [role=tablist], [role=slider], [role=listbox]';

/**
 * A recipe to cook from: the ingredients, then one step at a time in large type, moved through
 * with Previous and Next, the arrow keys or a swipe. The screen stays on meanwhile.
 */
@Component({
  selector: 'app-cook-mode',
  imports: [PageSwipe, QuantityPipe, RouterLink],
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    @if (recipe(); as r) {
      <div class="cook-header">
        <a [routerLink]="['/recipes', r.id]"><span aria-hidden="true">←</span> Back to recipe</a>
        <p class="cook-progress">{{ progress() }}</p>
      </div>
      <h1 class="cook-title">{{ r.name }}</h1>
      @if (screenStaysOn) {
        <p class="muted cook-note">Your screen will stay on while you cook.</p>
      }
      <p class="visually-hidden" aria-live="polite">{{ spoken() }}</p>

      <div
        class="cook-window"
        appPageSwipe
        [index]="page()"
        [count]="pageCount()"
        (swiped)="go($event)"
      >
        <div class="cook-pages">
          <section class="cook-page" aria-labelledby="cook-ingredients" [inert]="page() !== 0">
            <h2 id="cook-ingredients">Ingredients</h2>
            <ul class="cook-ingredients">
              @for (ingredient of r.ingredients; track $index) {
                <li>
                  @if (ingredient.quantity !== null) {
                    <strong>{{ ingredient.quantity | quantity: ingredient.unit }}</strong>
                  }
                  {{ ingredient.name }}
                </li>
              }
            </ul>
          </section>
          @for (step of r.steps; track $index; let i = $index) {
            <section
              class="cook-page"
              [attr.aria-labelledby]="'cook-step-' + i"
              [inert]="page() !== i + 1"
            >
              <h2 [id]="'cook-step-' + i">Step {{ i + 1 }}</h2>
              <p class="cook-step">{{ step }}</p>
            </section>
          }
        </div>
      </div>

      <div class="cook-controls">
        <button
          #previous
          type="button"
          class="button cook-button"
          [disabled]="page() === 0"
          (click)="go(page() - 1)"
        >
          Previous
        </button>
        <button #next type="button" class="button primary cook-button" (click)="nextOrFinish()">
          {{ lastPage() ? 'Finished' : 'Next' }}
        </button>
      </div>
    } @else {
      <h1>Recipe not found</h1>
      <p>It may have been deleted. <a routerLink="/recipes">Back to recipes</a></p>
    }
  `,
  styleUrl: './cook-mode.css',
})
export class CookMode {
  readonly id = input.required<string>();

  private readonly store = inject(RecipeStore);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly previous = viewChild<ElementRef<HTMLButtonElement>>('previous');
  private readonly next = viewChild<ElementRef<HTMLButtonElement>>('next');

  protected readonly recipe = computed(() => this.store.byId(this.id()));
  protected readonly pageCount = computed(() => 1 + (this.recipe()?.steps.length ?? 0));
  /**
   * 0 is the ingredients; then a page for each step. Back to the start for another recipe, and
   * kept to the last step if steps are taken away meanwhile (on another phone, say).
   */
  protected readonly page = linkedSignal<{ id: string; count: number }, number>({
    source: () => ({ id: this.id(), count: this.pageCount() }),
    computation: (now, before) =>
      before && before.source.id === now.id ? Math.min(before.value, now.count - 1) : 0,
  });
  protected readonly lastPage = computed(() => this.page() === this.pageCount() - 1);
  protected readonly progress = computed(() => {
    const steps = this.pageCount() - 1;
    if (this.page() === 0) return `${steps} ${steps === 1 ? 'step' : 'steps'}`;
    return `Step ${this.page()} of ${steps}`;
  });
  /** Read out as the page changes, so a step is heard without moving to it. */
  protected readonly spoken = signal('');

  protected readonly screenStaysOn = keepScreenOn(signal(true));

  protected go(page: number): void {
    const recipe = this.recipe();
    if (!recipe || page < 0 || page >= this.pageCount() || page === this.page()) return;
    this.page.set(page);
    this.spoken.set(
      page === 0
        ? 'Ingredients'
        : `Step ${page} of ${recipe.steps.length}. ${recipe.steps[page - 1]}`,
    );
    // Previous is turned off on the first page: focus can't stay on it
    if (page === 0 && document.activeElement === this.previous()?.nativeElement) {
      afterNextRender(() => this.next()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  protected nextOrFinish(): void {
    if (this.lastPage()) void this.router.navigate(['/recipes', this.id()]);
    else this.go(this.page() + 1);
  }

  protected onKey(event: KeyboardEvent): void {
    // Leave keys alone with a modifier (Alt+Left is Back), or where something else uses arrows
    const target = event.target as HTMLElement;
    const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (event.defaultPrevented || modified || target.closest(OWNS_ARROW_KEYS)) return;
    if (event.key === 'ArrowRight') this.go(this.page() + 1);
    else if (event.key === 'ArrowLeft') this.go(this.page() - 1);
    else return;
    event.preventDefault();
  }
}
