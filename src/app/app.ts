import {
  Component,
  DOCUMENT,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, skip } from 'rxjs';
import { REORDER_HINT, REORDER_HINT_ID } from './shared/drag-handle';
import { focusPageHeading } from './shared/focus-heading';
import { UndoService } from './shared/undo';
import { TabBubble } from './shared/tab-bubble';
import { UndoBar } from './shared/undo-bar';
import { SectionTabs } from './section-tabs';
import { SECTIONS, isWithin, sectionAt, sectionPagesAt } from './sections';
import { AccountService } from './sync/account.service';
import { SyncService } from './sync/sync.service';
import { Tooltip } from './shared/tooltip';

/** A cog, for Settings: eight teeth round a ring (24 × 24, drawn as a stroke). */
const COG =
  'M10.3 3.8h3.4l.5 2.6 1.6.9 2.5-.9 1.7 2.9-2 1.8v1.8l2 1.8-1.7 2.9-2.5-.9-1.6.9-.5 2.6h-3.4' +
  'l-.5-2.6-1.6-.9-2.5.9-1.7-2.9 2-1.8v-1.8l-2-1.8 1.7-2.9 2.5.9 1.6-.9z';

@Component({
  selector: 'app-root',
  imports: [Tooltip, RouterOutlet, RouterLink, SectionTabs, TabBubble, UndoBar],
  template: `
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" routerLink="/planner">Family Hub</a>
        <div class="header-end">
          <!-- At the top on wide screens; a tab bar at the bottom on phones (styles.css) -->
          <nav aria-label="Main">
            <app-tab-bubble [current]="section()?.path" />
            <ul>
              @for (tab of tabs(); track tab.path) {
                <li>
                  <a
                    [routerLink]="tab.path"
                    [class.active]="tab === section()"
                    [attr.aria-current]="tab === section() ? sectionCurrent() : null"
                  >
                    <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      @for (d of tab.icon; track $index) {
                        <path [attr.d]="d" />
                      }
                    </svg>
                    @if (tab.short) {
                      <span class="tab-long">{{ tab.label }}</span>
                      <span class="tab-short">{{ tab.short }}</span>
                    } @else {
                      <span>{{ tab.label }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          </nav>
          <a
            class="settings-link"
            routerLink="/settings"
            [class.active]="onSettings()"
            [attr.aria-current]="onSettings() ? 'page' : null"
            aria-label="Settings"
            appTooltip="Settings"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path [attr.d]="cog" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </a>
        </div>
      </div>
    </header>
    @if (sectionPages(); as pages) {
      <app-section-tabs [label]="section()!.label" [pages]="pages" [current]="path()" />
    }
    <main id="main" class="container" tabindex="-1">
      <router-outlet />
    </main>
    <app-undo-bar />
    <!-- What every drag handle is described by (shared/drag-handle.ts) -->
    <p [id]="reorderHintId" hidden>{{ reorderHint }}</p>
  `,
})
export class App {
  private readonly account = inject(AccountService);
  /** Bills only for the household's adults. */
  protected readonly tabs = computed(() =>
    SECTIONS.filter((section) => !section.adultsOnly || this.account.adult()),
  );
  private readonly router = inject(Router);
  /** The page showing, e.g. /recipes, without any ?query or #fragment. */
  protected readonly path = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects.split(/[?#]/)[0]),
    ),
    { initialValue: '' },
  );
  protected readonly section = computed(() => sectionAt(this.tabs(), this.path()));
  /** aria-current for the section's tab: 'page' only when that's the very page it opens. */
  protected readonly sectionCurrent = computed(() =>
    this.section()?.path === this.path() ? 'page' : 'true',
  );
  /** The section's pages, on one of them; a page further in (a recipe) has its own way back. */
  protected readonly sectionPages = computed(() => sectionPagesAt(this.tabs(), this.path()));
  /** On Settings, or /sharing (where sign-in emails link back to), which shows it too. */
  protected readonly onSettings = computed(() =>
    ['/settings', '/sharing'].some((path) => isWithin(this.path(), path)),
  );
  protected readonly cog = COG;
  protected readonly reorderHintId = REORDER_HINT_ID;
  protected readonly reorderHint = REORDER_HINT;
  private readonly undoBar = viewChild.required(UndoBar);

  constructor() {
    const doc = inject(DOCUMENT);
    // iOS Safari shows :active (press) styles only once the page listens for touches
    doc.addEventListener('touchstart', () => undefined, { passive: true });

    // Signs back in (and so syncs) on a device that has signed in before; sync then follows
    // the household
    inject(SyncService);
    this.account.start();

    const injector = inject(Injector);
    const undo = inject(UndoService);
    // After each in-app navigation, move focus to the new page's heading so
    // screen reader and keyboard users know the page changed; or, just after something was
    // deleted, to its Undo button.
    const sub = this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        skip(1),
      )
      .subscribe(() => {
        const focusUndo = undo.navigated();
        afterNextRender(
          () => {
            if (focusUndo) {
              this.undoBar().focus();
              return;
            }
            focusPageHeading(doc);
          },
          { injector },
        );
      });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}
