import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { NavigationError, Router } from '@angular/router';
import { cdp, page as browser } from 'vitest/browser';
import { App } from '../app';
import { appConfig } from '../app.config';
import { DaysOutStore } from '../core/days-out-store';
import { RecipeStore } from '../core/recipe-store';
import { testPlace } from '../testing/days-out';
import { withoutTransitions } from '../testing/page-change';
import { touch } from '../testing/pointer';

describe('Swiping a recipe or place closed on a phone', () => {
  let fixture: ComponentFixture<App>;
  let size: [number, number];
  let recipe: string;

  beforeEach(async () => {
    onTestFinished(withoutTransitions());
    size = [innerWidth, innerHeight];
    await phone();
    TestBed.configureTestingModule({ providers: appConfig.providers });
    fixture = TestBed.createComponent(App);
    // As it does once the app has started, to hear Back and Forward
    TestBed.inject(Router).setUpLocationChangeListener();
    recipe = `/recipes/${
      TestBed.inject(RecipeStore).add({
        name: 'Leek soup',
        servings: 2,
        steps: ['Simmer.'],
        ingredients: [{ name: 'leeks', quantity: 2, unit: null, aisle: 'produce' }],
      }).id
    }`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await browser.viewport(...size);
  });

  async function phone(): Promise<void> {
    await browser.viewport(375, 812);
    await vi.waitFor(() => expect(innerWidth).toBe(375), { timeout: 10_000 });
  }

  const path = () => TestBed.inject(Router).url;
  const root = () => fixture.nativeElement as HTMLElement;
  const swiped = () => root().querySelector<HTMLElement>('.swipe-back')!;
  const visit = async (...urls: string[]) => {
    for (const url of urls) {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
    }
  };
  const arrivedAt = (url: string) =>
    vi.waitFor(() => expect(path()).toBe(url), { timeout: 10_000 });
  const atRest = () =>
    vi.waitFor(
      () => {
        expect(swiped().style.transform).toBe('');
        expect(swiped().classList).not.toContain('swiping-back');
      },
      { timeout: 10_000 },
    );

  /** Moves a finger by dx, dy over `ms`, and lets go (or has it taken away) unless told not to. */
  function swipe(
    { dx, dy = 0, ms = 100, from = 100 }: { dx: number; dy?: number; ms?: number; from?: number },
    end: 'pointerup' | 'pointercancel' | null = 'pointerup',
    on: Element = swiped(),
  ): void {
    const at = (type: string, part: number) =>
      touch(type, ms * part, { clientX: from + dx * part, clientY: 400 + dy * part });
    on.dispatchEvent(at('pointerdown', 0));
    for (let i = 1; i <= 10; i++) on.dispatchEvent(at('pointermove', i / 10));
    if (end) on.dispatchEvent(at(end, 1));
  }

  const x = () => new DOMMatrix(getComputedStyle(swiped()).transform).m41;

  it('follows the finger, then goes back to the list with focus on its heading', async () => {
    await visit('/recipes', recipe);
    const start = vi.spyOn(document, 'startViewTransition');
    swipe({ dx: 150 }, null);
    expect(x()).toBe(150);
    swiped().dispatchEvent(touch('pointerup', 100, { clientX: 250, clientY: 400 }));
    await arrivedAt('/recipes');

    // The change of page carries on from there, rather than sliding it off again
    const transition = start.mock.results[0].value as ViewTransition;
    expect([...transition.types]).toEqual(['swiped']);
    await transition.finished;
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Recipes'));
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('springs back from a short, slow swipe', async () => {
    await visit('/recipes', recipe);
    swipe({ dx: 60, ms: 600 });
    expect(x()).toBe(60);
    await atRest();
    expect(path()).toBe(recipe);
  });

  it('resists to the left, and never closes that way', async () => {
    await visit(recipe);
    swipe({ dx: -80, from: 300 }, null);
    expect(x()).toBeLessThan(0);
    expect(x()).toBeGreaterThan(-60);
    swiped().dispatchEvent(touch('pointerup', 100, { clientX: 220, clientY: 400 }));
    await atRest();
    expect(path()).toBe(recipe);
  });

  it('leaves scrolling, the edge of the screen, fields and a mouse alone', async () => {
    await visit(recipe);
    swipe({ dx: 60, dy: 200 }, null);
    expect(x()).toBe(0);
    swipe({ dx: 200, from: 5 });
    expect(x()).toBe(0);

    const field = document.createElement('input');
    const wide = document.createElement('div');
    wide.style.cssText = 'overflow-x: auto; width: 100px';
    wide.innerHTML = '<p style="width: 500px">Wide</p>';
    swiped().append(field, wide);
    swipe({ dx: 200 }, 'pointerup', field);
    swipe({ dx: 200 }, 'pointerup', wide.firstElementChild!);
    expect(x()).toBe(0);

    const mouse = (type: string, clientX: number) =>
      new PointerEvent(type, { pointerType: 'mouse', isPrimary: true, bubbles: true, clientX });
    swiped().dispatchEvent(mouse('pointerdown', 100));
    swiped().dispatchEvent(mouse('pointermove', 300));
    expect(x()).toBe(0);
    expect(path()).toBe(recipe);
  });

  it('only swipes at phone width', async () => {
    await browser.viewport(1000, 800);
    await vi.waitFor(() => expect(innerWidth).toBe(1000), { timeout: 10_000 });
    await visit(recipe);
    swipe({ dx: 200 });
    expect(x()).toBe(0);
    expect(path()).toBe(recipe);
  });

  it('goes back into place if the browser takes the touch over', async () => {
    await visit('/recipes', recipe);
    swipe({ dx: 300 }, 'pointercancel');
    await atRest();
    expect(path()).toBe(recipe);
  });

  it("doesn't tap what's under the finger as it lets go", async () => {
    await visit('/recipes', recipe);
    const cook = root().querySelector<HTMLElement>(`a[href="${recipe}/cook"]`)!;
    swipe({ dx: 40, ms: 600 }, 'pointerup', cook);
    cook.click();
    await atRest();
    expect(path()).toBe(recipe);
  });

  it('goes back to the planner when opened from there, past an edit and cooking', async () => {
    await visit('/todos', '/planner', recipe, `${recipe}/edit`, recipe, `${recipe}/cook`, recipe);
    swipe({ dx: 200 });
    await arrivedAt('/planner');
    // Back again goes to what came before the planner, not to the recipe just closed
    TestBed.inject(Location).back();
    await arrivedAt('/todos');
  });

  it('knows where it was opened from after going back to it', async () => {
    await visit('/planner', recipe, `${recipe}/cook`);
    TestBed.inject(Location).back();
    await arrivedAt(recipe);
    swipe({ dx: 200 });
    await arrivedAt('/planner');
  });

  it('goes to the list when opened from anywhere else, in its place', async () => {
    await visit('/todos', recipe);
    swipe({ dx: 200 });
    await arrivedAt('/recipes');
    TestBed.inject(Location).back();
    await arrivedAt('/todos');
  });

  it('goes from a place back to the days out, leaving its sheets where they are', async () => {
    const place = `/days-out/${TestBed.inject(DaysOutStore).add(testPlace()).id}`;
    await visit('/todos', '/days-out', place);
    expect(root().querySelectorAll('app-place-sheet, app-visit-sheet').length).toBe(2);
    expect(swiped().querySelector('dialog')).toBeNull();
    swipe({ dx: 60, ms: 600 });
    expect(x()).toBe(60);
    await atRest();
    expect(path()).toBe(place);

    swipe({ dx: 200 });
    await arrivedAt('/days-out');
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Days out'));
    TestBed.inject(Location).back();
    await arrivedAt('/todos');
  });

  it("comes back if the list can't be reached, e.g. offline", async () => {
    await visit(recipe);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation(() => {
      const events = TestBed.inject(Router).events as unknown as { next(e: unknown): void };
      events.next(new NavigationError(9, '/recipes', new Error('offline')));
      return Promise.reject(new Error('offline'));
    });
    swipe({ dx: 200 });
    await atRest();
    expect(swiped().classList).not.toContain('swiped-away');
  });

  it('stays put under reduced motion, and a clear swipe goes back with a fade', async () => {
    const reduce = (value: string) =>
      cdp().send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }],
      });
    await reduce('reduce');
    onTestFinished(async () => void (await reduce('')));
    await visit('/recipes', recipe);
    swipe({ dx: 40 });
    expect(path()).toBe(recipe);

    const start = vi.spyOn(document, 'startViewTransition');
    swipe({ dx: 60 }, null);
    expect(x()).toBe(0);
    swiped().dispatchEvent(touch('pointerup', 100, { clientX: 160, clientY: 400 }));
    await arrivedAt('/recipes');
    const transition = start.mock.results[0].value as ViewTransition;
    await transition.ready;
    const moving = document
      .getAnimations()
      .filter((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition'))
      .map((a) => (a as CSSAnimation).animationName);
    expect(moving).toEqual(['page-fade']);
    await transition.finished;
  });
});
