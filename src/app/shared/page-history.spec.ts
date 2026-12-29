import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  Event,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
} from '@angular/router';
import { Subject } from 'rxjs';
import { PageHistory } from './page-history';

describe('PageHistory', () => {
  const lists = ['/recipes', '/planner'];
  let events: Subject<Event>;
  let trigger: 'imperative' | 'popstate';
  let historyGo: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let history: PageHistory;

  beforeEach(() => {
    events = new Subject();
    historyGo = vi.fn();
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    const lastSuccessfulNavigation = () => ({ trigger, extras: {} });
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events, lastSuccessfulNavigation, navigateByUrl } },
        { provide: Location, useValue: { historyGo } },
      ],
    });
    history = TestBed.inject(PageHistory);
  });

  /** A page shown by a link or, given the id it had when last shown, by Back or Forward. */
  function show(id: number, url: string, restored?: number): void {
    trigger = restored === undefined ? 'imperative' : 'popstate';
    const state = restored === undefined ? null : { navigationId: restored };
    events.next(new NavigationStart(id, url, trigger, state));
    events.next(new NavigationEnd(id, url, url));
  }

  it('steps back past pages further in, to the list it was opened from', () => {
    show(1, '/planner');
    show(2, '/recipes/a');
    show(3, '/recipes/a/edit');
    show(4, '/recipes/a');
    expect(history.leave('/recipes/a', lists)).toBe(true);
    expect(historyGo).toHaveBeenCalledWith(-3);
  });

  it('steps back once, until the browser has got there', () => {
    show(1, '/recipes');
    show(2, '/recipes/a');
    expect(history.leave('/recipes/a', lists)).toBe(true);
    expect(history.leave('/recipes/a', lists)).toBe(true);
    // One that was under way gives way to the step back, which is still to finish
    const superseded = NavigationCancellationCode.SupersededByNewNavigation;
    events.next(new NavigationCancel(3, '/todos', '', superseded));
    history.leave('/recipes/a', lists);
    expect(historyGo).toHaveBeenCalledTimes(1);

    show(4, '/recipes', 1);
    show(5, '/recipes/b');
    history.leave('/recipes/b', lists);
    expect(historyGo).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['fails', new NavigationError(3, '/recipes', new Error('offline'))],
    [
      'is refused',
      new NavigationCancel(3, '/recipes', '', NavigationCancellationCode.GuardRejected),
    ],
  ])('can leave again after stepping back %s', (_, event) => {
    show(1, '/recipes');
    show(2, '/recipes/a');
    history.leave('/recipes/a', lists);
    events.next(event);
    history.leave('/recipes/a', lists);
    expect(historyGo).toHaveBeenCalledTimes(2);
  });

  it("isn't fooled by a page from before a reload with the same id as one since", () => {
    show(1, '/recipes');
    show(2, '/recipes/b');
    show(3, '/recipes', 1);
    show(4, '/recipes/a', 2);
    expect(history.leave('/recipes/a', lists)).toBe(false);
    expect(historyGo).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/recipes', { replaceUrl: true });
  });
});
