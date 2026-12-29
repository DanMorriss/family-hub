import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { cdp } from 'vitest/browser';
import { App } from './app';
import { appConfig } from './app.config';
import { RecipeStore } from './core/recipe-store';
import { pageTransition } from './page-transition';
import { withoutTransitions } from './testing/page-change';

describe('pageTransition', () => {
  it('fades between sections, whichever page of them it is', () => {
    expect(pageTransition('/planner', '/todos')).toBe('fade');
    expect(pageTransition('/recipes/42', '/shopping-list')).toBe('fade');
    expect(pageTransition('/todos', '/days-out/7')).toBe('fade');
    expect(pageTransition('/settings', '/planner')).toBe('fade');
  });

  it('fades between pages as far in as each other', () => {
    expect(pageTransition('/planner', '/recipes')).toBe('fade');
    expect(pageTransition('/recipes/41', '/recipes/42')).toBe('fade');
  });

  it('pushes further into a section and comes back out', () => {
    expect(pageTransition('/recipes', '/recipes/42')).toBe('push');
    expect(pageTransition('/planner', '/recipes/42')).toBe('push');
    expect(pageTransition('/recipes/42', '/recipes/42/cook')).toBe('push');
    expect(pageTransition('/recipes/42/cook', '/recipes/42')).toBe('back');
    expect(pageTransition('/days-out/7', '/days-out')).toBe('back');
  });

  it('is nothing on the same page', () => {
    expect(pageTransition('/recipes', '/recipes')).toBeUndefined();
  });
});

describe('Changing page', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(() => {
    onTestFinished(withoutTransitions());
    TestBed.configureTestingModule({ providers: appConfig.providers });
    fixture = TestBed.createComponent(App);
  });

  afterEach(() => vi.restoreAllMocks());

  /** Gives the latest page change. */
  const watch = () => {
    const start = vi.spyOn(document, 'startViewTransition');
    return () => start.mock.results.at(-1)!.value as ViewTransition;
  };
  const visit = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  };
  const addSoup = () =>
    TestBed.inject(RecipeStore).add({ name: 'Soup', servings: 2, steps: [], ingredients: [] });
  /** The animations moving the pictures of the pages. */
  const motion = () =>
    document
      .getAnimations()
      .filter((a) => (a.effect as KeyframeEffect).pseudoElement?.endsWith('(root)'))
      .map((a) => (a as CSSAnimation).animationName)
      .sort();

  it('only fades under reduced motion', async () => {
    const reduce = (value: string) =>
      cdp().send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }],
      });
    const last = watch();
    const { id } = addSoup();
    await visit('/recipes');
    await visit(`/recipes/${id}`);
    await last().ready;
    expect(motion()).toEqual(['page-over-in', 'page-under-out']);

    await reduce('reduce');
    onTestFinished(async () => void (await reduce('')));
    for (const url of ['/recipes', `/recipes/${id}`, '/todos']) {
      await visit(url);
      await last().ready;
      expect(motion()).toEqual(['page-fade']);
    }
    await last().finished;
  });

  it('leaves the motion to the sheet when one opens over the page, or closes', async () => {
    const last = watch();
    const { id } = addSoup();
    await visit('/todos');
    await visit('/recipes/new');
    expect([...last().types]).toEqual(['raised']);
    await last().finished;

    await visit(`/recipes/${id}`);
    expect([...last().types]).toEqual(['lowered']);
    await last().ready;
    expect(motion()).toEqual(['page-rise']);
    await last().finished;

    // On the page already: nothing but the sheet moves
    await visit('/recipes');
    await last().finished;
    const skip = vi.spyOn(ViewTransition.prototype, 'skipTransition');
    await visit('/recipes/new');
    expect([...last().types]).toEqual([]);
    expect(skip).toHaveBeenCalledOnce();
  });

  it('keeps the tabs of Planner and Recipes in place only between those two', async () => {
    // Each ends as it starts: Chromium can crash showing the planner's in an iframe, as tests are
    const real = document.startViewTransition.bind(document);
    const types: string[][] = [];
    vi.spyOn(document, 'startViewTransition').mockImplementation((update) => {
      const transition = real(update);
      transition.ready.catch(() => undefined);
      queueMicrotask(() => {
        types.push([...transition.types]);
        transition.skipTransition();
      });
      return transition;
    });
    const { id } = addSoup();
    for (const url of [
      '/planner',
      '/recipes',
      '/planner',
      '/todos',
      '/recipes',
      `/recipes/${id}`,
    ]) {
      await visit(url);
    }
    expect(types.slice(-5)).toEqual([
      ['fade', 'section-tabs'],
      ['fade', 'section-tabs'],
      ['fade'],
      ['fade'],
      ['push'],
    ]);
  });

  it('moves the page the right way, with focus on the new heading', async () => {
    const last = watch();
    const { id } = addSoup();

    await visit('/recipes');

    await visit(`/recipes/${id}`);
    expect([...last().types]).toEqual(['push']);
    await last().updateCallbackDone;
    expect(document.activeElement?.tagName).toBe('H1');
    expect(document.activeElement?.textContent).toContain('Soup');

    await visit('/recipes');
    expect([...last().types]).toEqual(['back']);

    await visit('/todos');
    expect([...last().types]).toEqual(['fade']);

    // A touch ends it at once, so the tap isn't lost
    const skip = vi.spyOn(last(), 'skipTransition');
    document.documentElement.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(skip).toHaveBeenCalledOnce();
    await last().finished;
    document.documentElement.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(skip).toHaveBeenCalledOnce();
  });
});
