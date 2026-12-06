import { Component, DestroyRef, Injector, afterNextRender, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';
import { AccountService } from './sync/account.service';
import { SyncService } from './sync/sync.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" routerLink="/planner">Meal Planner</a>
        <nav aria-label="Main">
          <ul>
            <li>
              <a routerLink="/planner" routerLinkActive="active" ariaCurrentWhenActive="page"
                >Planner</a
              >
            </li>
            <li>
              <a routerLink="/recipes" routerLinkActive="active" ariaCurrentWhenActive="page"
                >Recipes</a
              >
            </li>
            <li>
              <a routerLink="/shopping-list" routerLinkActive="active" ariaCurrentWhenActive="page">
                Shopping list
              </a>
            </li>
            <li>
              <a routerLink="/sharing" routerLinkActive="active" ariaCurrentWhenActive="page"
                >Sharing</a
              >
            </li>
          </ul>
        </nav>
      </div>
    </header>
    <main id="main" class="container" tabindex="-1">
      <router-outlet />
    </main>
  `,
})
export class App {
  constructor() {
    // Signs back in (and so syncs) on a device that has signed in before; sync then follows
    // the household
    inject(SyncService);
    inject(AccountService).start();

    const injector = inject(Injector);
    // After each in-app navigation, move focus to the new page's heading so
    // screen reader and keyboard users know the page changed.
    const sub = inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        skip(1),
      )
      .subscribe(() =>
        afterNextRender(
          () => {
            const heading = document.querySelector<HTMLElement>('main h1');
            if (heading) {
              heading.tabIndex = -1;
              heading.focus();
            }
          },
          { injector },
        ),
      );
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}
