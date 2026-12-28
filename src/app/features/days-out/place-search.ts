import {
  Component,
  ElementRef,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FoundPlace } from '../../core/found-place';
import { focusAfterRender } from '../../shared/focus-heading';
import { liveMessage } from '../../shared/live-message';
import { messageFor } from '../../shared/server-functions';
import { AccountService } from '../../sync/account.service';
import { OsmCredit } from './osm-credit';
import { PlaceFinder } from './place-finder';

type SearchProblem = 'sign-in' | 'no-household' | 'bad-query' | 'busy' | 'offline' | 'unavailable';

const MESSAGES: Record<SearchProblem, string> = {
  'sign-in': 'Sign in under Sharing in Settings to search for places.',
  'no-household': 'Start or join a household under Sharing in Settings to search for places.',
  'bad-query': 'Type a place, town or postcode to search for.',
  busy: 'The place search is busy just now. Try again in a minute.',
  offline: "Couldn't connect. Check your connection and try again.",
  unavailable: "The place search isn't available here. It works on the live site.",
};

/**
 * Finds a place, town or postcode, and lists what was found to pick from; the only one is picked
 * straight away. It searches when asked, never as someone types: see api/find-place.ts.
 */
@Component({
  selector: 'app-place-search',
  imports: [OsmCredit, RouterLink],
  templateUrl: './place-search.html',
  styleUrl: './place-search.css',
})
export class PlaceSearch {
  readonly label = input.required<string>();
  /** The box's id. */
  readonly fieldId = input.required<string>();
  /** Starts again when this changes, for a sheet opening again; null while it's closed. */
  readonly opening = input<unknown>(true);
  readonly picked = output<FoundPlace>();

  protected readonly account = inject(AccountService);
  private readonly finder = inject(PlaceFinder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly focusFirst = focusAfterRender();
  /** Which search is wanted: an answer to any before it comes too late. */
  private wanted = 0;
  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;

  protected readonly query = signal('');
  protected readonly searching = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly results = signal<FoundPlace[]>([]);

  constructor() {
    effect(() => {
      const open = this.opening();
      untracked(() => {
        this.stop();
        // Left as it was while the sheet moves away
        if (open) this.reset();
      });
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private stop(): void {
    this.wanted++;
    this.searching.set(false);
  }

  private reset(): void {
    this.query.set('');
    this.problem.set(null);
    this.results.set([]);
  }

  /** Enter searches, rather than sending the form this is in. */
  protected onEnter(event: Event): void {
    event.preventDefault();
    void this.search();
  }

  protected async search(): Promise<void> {
    if (this.searching()) return;
    const query = this.query().trim();
    this.problem.set(null);
    this.results.set([]);
    if (query.length < 2) {
      this.fail(MESSAGES['bad-query']);
      return;
    }
    this.searching.set(true);
    const search = ++this.wanted;
    try {
      const found = await this.finder.find(query);
      if (search !== this.wanted) return;
      if (found.length === 1) this.pick(found[0]);
      else if (found.length) {
        this.results.set(found);
        this.live.say(`${found.length} places found. Choose one.`);
      } else this.fail(`Nothing found for "${query}". Try its full name, or the town.`);
    } catch (error) {
      if (search === this.wanted) this.fail(messageFor(MESSAGES, error));
    } finally {
      if (search === this.wanted) this.searching.set(false);
    }
  }

  protected pick(place: FoundPlace): void {
    this.reset();
    this.picked.emit(place);
  }

  private fail(message: string): void {
    this.problem.set(message);
    // Focus may be there already, when nothing would read the message out
    this.live.say(message);
    this.focusFirst(this.host, 'input');
  }
}
