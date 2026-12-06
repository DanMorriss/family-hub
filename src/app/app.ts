import {
  Component,
  DOCUMENT,
  DestroyRef,
  Injector,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';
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
    icon: [
      'M3 4h2.2l2.3 11h11L21 8H6',
      'M7.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M15.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
    ],
  },
  {
    path: '/sharing',
    label: 'Sharing',
    icon: [
      'M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
      'M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5',
      'M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.5 3.5 5.2',
    ],
  },
];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, UndoBar],
  template: `
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" routerLink="/planner">Meal Planner</a>
        <!-- At the top on wide screens; a tab bar at the bottom on phones (styles.css) -->
        <nav aria-label="Main">
          <ul>
            @for (tab of tabs; track tab.path) {
              <li>
                <a [routerLink]="tab.path" routerLinkActive="active" ariaCurrentWhenActive="page">
                  <svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    @for (d of tab.icon; track $index) {
                      <path [attr.d]="d" />
                    }
                  </svg>
                  <span>{{ tab.label }}</span>
                </a>
              </li>
            }
          </ul>
        </nav>
      </div>
    </header>
    <main id="main" class="container" tabindex="-1">
      <router-outlet />
    </main>
    <app-undo-bar />
  `,
})
export class App {
  protected readonly tabs = TABS;
  private readonly undoBar = viewChild.required(UndoBar);

  constructor() {
    const doc = inject(DOCUMENT);
    // iOS Safari shows :active (press) styles only once the page listens for touches
    doc.addEventListener('touchstart', () => undefined, { passive: true });

    // Signs back in (and so syncs) on a device that has signed in before; sync then follows
    // the household
    inject(SyncService);
    inject(AccountService).start();

    const injector = inject(Injector);
    const undo = inject(UndoService);
    // After each in-app navigation, move focus to the new page's heading so
    // screen reader and keyboard users know the page changed; or, just after something was
    // deleted, to its Undo button.
    const sub = inject(Router)
      .events.pipe(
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
