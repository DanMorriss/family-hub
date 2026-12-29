import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { page as browser } from 'vitest/browser';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { RecipeStore } from '../../core/recipe-store';
import { touch } from '../../testing/pointer';

describe('Adding a recipe in a sheet', () => {
  let fixture: ComponentFixture<App>;
  let size: [number, number];

  beforeEach(() => {
    size = [innerWidth, innerHeight];
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    fixture = TestBed.createComponent(App);
    // As it does once the app has started, to hear Back and Forward
    TestBed.inject(Router).setUpLocationChangeListener();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await browser.viewport(...size);
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => root().querySelector<T>(selector)!;
  const sheet = () => el<HTMLDialogElement>('dialog.recipe-sheet');
  const path = () => TestBed.inject(Router).url;
  const recipes = () => TestBed.inject(RecipeStore).recipes();
  /** Not the ones of the paste sheet, which is in it too. */
  const button = (label: string) =>
    [...sheet().querySelectorAll<HTMLButtonElement>('.sheet-actions button')].find(
      (b) => b.textContent.trim() === label,
    )!;

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }
  const addSoup = () =>
    TestBed.inject(RecipeStore).add({ name: 'Soup', servings: 2, steps: [], ingredients: [] });
  const opened = () =>
    vi.waitFor(() => {
      expect(path()).toBe('/recipes?new=true');
      expect(sheet().open).toBe(true);
    });
  const closed = async () => {
    await vi.waitFor(() => {
      expect(path()).toBe('/recipes');
      expect(sheet().open).toBe(false);
    });
    await fixture.whenStable();
  };
  const focused = (id: string) =>
    vi.waitFor(() => expect(document.activeElement?.id).toBe(id), { timeout: 5_000 });

  function type(selector: string, text: string): void {
    const input = el<HTMLInputElement>(selector);
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  it('opens from the plus button, blank, with focus on its heading', async () => {
    addSoup();
    await visit('/recipes');
    el('#add-recipe').click();
    await opened();
    expect(document.activeElement?.id).toBe('recipe-sheet-title');
    expect(el<HTMLInputElement>('#name').value).toBe('');
    // The tabs above the list stay, as it's the page underneath
    expect(root().querySelector('app-section-tabs')).not.toBeNull();
  });

  it('opens from the empty list, and gives focus back to what opened it', async () => {
    await visit('/recipes');
    el('#add-first-recipe').click();
    await opened();
    button('Cancel').click();
    await closed();
    await focused('add-first-recipe');
  });

  it('opens from the planner, and from its recipe picker', async () => {
    await visit('/planner');
    el('.notice a').click();
    await opened();

    addSoup();
    await visit('/planner');
    el('.add-meal').click();
    await fixture.whenStable();
    const picker = el<HTMLDialogElement>('dialog.recipe-picker');
    expect(picker.open).toBe(true);
    picker.querySelector('a')!.click();
    await opened();
    button('Cancel').click();
    await closed();
    // What opened it is on another page
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Recipes'));
  });

  it('opens at its address, and closes to the list', async () => {
    await visit('/recipes/new');
    await opened();
    button('Cancel').click();
    await closed();
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H1'));
  });

  it('closes on Back, and Cancel leaves nothing behind for Back to reopen', async () => {
    addSoup();
    await visit('/todos');
    await visit('/recipes');
    el('#add-recipe').click();
    await opened();
    TestBed.inject(Location).back();
    await closed();
    await focused('add-recipe');

    el('#add-recipe').click();
    await opened();
    button('Cancel').click();
    await closed();
    await focused('add-recipe');
    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(path()).toBe('/todos'));
  });

  it('steps back once, however often the browser says it closed', async () => {
    addSoup();
    await visit('/todos');
    await visit('/recipes');
    el('#add-recipe').click();
    await opened();
    const stepBack = vi.spyOn(TestBed.inject(Location), 'historyGo');
    button('Cancel').click();
    sheet().dispatchEvent(new Event('close'));
    sheet().dispatchEvent(new Event('close'));
    await closed();
    await focused('add-recipe');
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(path()).toBe('/recipes');
  });

  it("isn't closed as it opens by word of the last time it closed", async () => {
    addSoup();
    await visit('/recipes');
    const stepBack = vi.spyOn(TestBed.inject(Location), 'historyGo');
    // The address has changed, and the sheet is yet to open
    await TestBed.inject(Router).navigateByUrl('/recipes?new=true');
    expect(sheet().open).toBe(false);
    sheet().dispatchEvent(new Event('close'));
    await opened();
    expect(stepBack).not.toHaveBeenCalled();
  });

  it('starts blank again after being cancelled part way', async () => {
    addSoup();
    await visit('/recipes');
    el('#add-recipe').click();
    await opened();
    type('#name', 'Half a pie');
    button('Cancel').click();
    await closed();
    el('#add-recipe').click();
    await opened();
    await vi.waitFor(() => expect(el<HTMLInputElement>('#name').value).toBe(''));
    expect(recipes()).toHaveLength(1);
  });

  it('shows what is missing, with focus on the first field to fix', async () => {
    await visit('/recipes/new');
    await opened();
    button('Save recipe').click();
    await focused('name');
    expect(el('#name-error').textContent).toContain('Give the recipe a name');
    expect(sheet().open).toBe(true);
    expect(recipes()).toEqual([]);
  });

  it('saves, then shows the recipe, with Back going to the list rather than the sheet', async () => {
    await visit('/recipes');
    el('#add-first-recipe').click();
    await opened();
    type('#name', 'Omelette');
    type('#ing-name-0', 'eggs');
    button('Save recipe').click();
    await vi.waitFor(() => expect(recipes()).toHaveLength(1));
    await vi.waitFor(() => expect(path()).toBe(`/recipes/${recipes()[0].id}`));
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Omelette'));
    TestBed.inject(Location).back();
    await closed();
  });

  it("closes onto the list if the new recipe's page can't be reached, e.g. offline", async () => {
    await visit('/recipes/new');
    await opened();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockRejectedValue(new Error('offline'));
    type('#name', 'Omelette');
    type('#ing-name-0', 'eggs');
    button('Save recipe').click();
    await closed();
    expect(recipes()).toHaveLength(1);
  });

  it('stays open when a photo picker in it is cancelled', async () => {
    await visit('/recipes/new');
    await opened();
    const picker = document.createElement('input');
    picker.type = 'file';
    sheet().append(picker);
    picker.dispatchEvent(new Event('cancel', { bubbles: true }));
    expect(sheet().open).toBe(true);
  });

  it('stays put while the paste sheet over it is dragged, and drags by its own handle', async () => {
    await browser.viewport(375, 812);
    await vi.waitFor(() => expect(innerWidth).toBe(375), { timeout: 10_000 });
    await visit('/recipes/new');
    await opened();
    const still = () => vi.waitFor(() => expect(sheet().style.transform).toBe(''));
    await still();
    el('#paste-ingredients').click();
    const paste = el<HTMLDialogElement>('app-ingredient-paste dialog');
    const drag = (dialog: HTMLElement) => {
      const handle = dialog.querySelector('.sheet-grabber')!;
      const at = (name: string, time: number, clientY: number) =>
        handle.dispatchEvent(touch(name, time, { clientX: 180, clientY }));
      at('pointerdown', 0, 100);
      for (let i = 1; i <= 10; i++) at('pointermove', i * 10, 100 + i * 50);
      return () => at('pointerup', 100, 600);
    };
    const letGo = drag(paste);
    expect(paste.style.transform).not.toBe('');
    expect(sheet().style.transform).toBe('');
    letGo();
    expect(paste.open).toBe(false);
    expect(sheet().open).toBe(true);

    drag(sheet())();
    await closed();
  });
});
