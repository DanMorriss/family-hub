import { Location } from '@angular/common';
import { Service, inject } from '@angular/core';
import {
  Event,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
} from '@angular/router';
import { isWithin } from '../sections';

/** A page in the browser's history, by the id the router gave the navigation that showed it. */
interface Entry {
  id: number;
  url: string;
}

/** Whether it's the end of going somewhere, reached or not, with nothing taking its place. */
function isSettled(event: Event): boolean {
  if (event instanceof NavigationCancel) {
    return (
      event.code !== NavigationCancellationCode.SupersededByNewNavigation &&
      event.code !== NavigationCancellationCode.Redirect
    );
  }
  return (
    event instanceof NavigationEnd ||
    event instanceof NavigationError ||
    event instanceof NavigationSkipped
  );
}

/**
 * The pages behind this one in the browser's history, as the browser won't say, so that closing
 * a page can step back to the one it was opened from rather than adding another on top. Then the
 * Back button doesn't return to what was just closed. Started with the app (app.config.ts). It
 * knows nothing from before the page was last loaded.
 */
@Service()
export class PageHistory {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private entries: Entry[] = [];
  private index = -1;
  /** The navigation being returned to by Back or Forward. */
  private restored: number | undefined;
  /** Stepping back, which the browser does a little later: until then `index` is behind. */
  private steppingBack = false;

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) this.restored = event.restoredState?.navigationId;
      else if (event instanceof NavigationEnd) this.record(event);
      if (isSettled(event)) this.steppingBack = false;
    });
  }

  /**
   * Leaves `page`, and any page further in, for the one it was opened from if that's one of
   * `lists`, else for the first of them. Returns whether it stepped back. Asked again
   * before the browser has got there, it doesn't step back further.
   */
  leave(page: string, lists: readonly string[]): boolean {
    if (this.steppingBack) return true;
    let from = this.index;
    while (from >= 0 && isWithin(this.entries[from].url, page)) from--;
    if (from >= 0 && from < this.index && lists.includes(this.entries[from].url)) {
      this.steppingBack = true;
      this.location.historyGo(from - this.index);
      return true;
    }
    // Offline, with the list not downloaded: stays here
    this.router.navigateByUrl(lists[0], { replaceUrl: true }).catch(() => undefined);
    return false;
  }

  private record({ id, urlAfterRedirects: url }: NavigationEnd): void {
    const navigation = this.router.lastSuccessfulNavigation();
    if (navigation?.trigger !== 'imperative') {
      // By address too, as ids start again when the page is loaded
      this.index = this.entries.findIndex(
        (entry) => entry.id === this.restored && entry.url === url,
      );
      // From before the page was loaded: start again from here
      if (this.index < 0) this.entries = [];
    } else if (!navigation.extras.replaceUrl && this.entries[this.index]?.url !== url) {
      // A new entry, which takes the place of any ahead
      this.entries.splice(++this.index);
    }
    this.index = Math.max(0, this.index);
    // The router gives an entry a new id each time it's shown
    this.entries[this.index] = { id, url };
  }
}
