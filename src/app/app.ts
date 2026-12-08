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
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, skip } from 'rxjs';
import { REORDER_HINT, REORDER_HINT_ID } from './shared/drag-handle';
import { focusPageHeading } from './shared/focus-heading';
import { UndoService } from './shared/undo';
import { UndoBar } from './shared/undo-bar';
import { AccountService } from './sync/account.service';
import { SyncService } from './sync/sync.service';

/** The main pages, with line icons for the phone's tab bar (24 × 24, drawn as strokes). */
const TABS = [
  {
    path: '/planner',
    label: 'Planner',
    icon: [
      'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
      'M3 10h18M8 3v4M16 3v4',
    ],
  },
  {
    path: '/recipes',
    label: 'Recipes',
    icon: [
      'M12 6.5C10 5 7 4.5 4 5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z',
      'M12 6.5v14',
    ],
  },
  {
    path: '/shopping-list',
    label: 'Shopping list',
    // One word fits under its icon in the phone's tab bar
    short: 'Shopping',
    icon: [
      'M3 4h2.2l2.3 11h11L21 8H6',
      'M7.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M15.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
    ],
  },
  {
    path: '/todos',
    label: 'Todos',
    icon: ['M4 5.5l1.5 1.5 3-3M4 12.5l1.5 1.5 3-3M4 19.5l1.5 1.5 3-3', 'M12 6h8M12 13h8M12 20h8'],
  },
  {
    path: '/bills',
    label: 'Bills',
    adultsOnly: true,
    // A receipt with a torn bottom edge
    icon: ['M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z', 'M9 8h6M9 12h6M9 16h3'],
  },
];

/** A cog, for Settings: eight teeth round a ring (24 × 24, drawn as a stroke). */
const COG =
  'M10.3 2.5h3.4l.5 2.6 1.6.9 2.5-.9 1.7 2.9-2 1.8v1.8l2 1.8-1.7 2.9-2.5-.9-1.6.9-.5 2.6h-3.4' +
  'l-.5-2.6-1.6-.9-2.5.9-1.7-2.9 2-1.8v-1.8l-2-1.8 1.7-2.9 2.5.9 1.6-.9z';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, UndoBar],
  template: `
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" routerLink="/planner">Family Hub</a>
        <div class="header-end">
          <!-- At the top on wide screens; a tab bar at the bottom on phones (styles.css) -->
          <nav aria-label="Main">
            <ul>
              @for (tab of tabs(); track tab.path) {
                <li>
                  <a [routerLink]="tab.path" routerLinkActive="active" ariaCurrentWhenActive="page">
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
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path [attr.d]="cog" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </a>
        </div>
      </div>
    </header>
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
    TABS.filter((tab) => !('adultsOnly' in tab) || this.account.adult()),
  );
  private readonly router = inject(Router);
  /** On Settings, or /sharing (where sign-in emails link back to), which shows it too. */
  protected readonly onSettings = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => /^\/(settings|sharing)\b/.test(e.urlAfterRedirects)),
    ),
    { initialValue: false },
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
