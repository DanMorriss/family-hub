import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import axe from 'axe-core';
import { cdp, page as browser } from 'vitest/browser';
import { App } from './app';
import { routes } from './app.routes';
import { BillStore } from './core/bill-store';
import { LocalRecords } from './core/local-records';
import { DayNotes } from './core/day-notes';
import { DaysOutStore } from './core/days-out-store';
import { Family } from './core/family';
import { MealPlanStore } from './core/meal-plan-store';
import { PictureStore } from './core/picture-store';
import { RecipeStore } from './core/recipe-store';
import { ShoppingListService } from './core/shopping-list.service';
import { TodoCategories } from './core/todo-categories';
import { TodoStore } from './core/todo-store';
import { AccountService } from './sync/account.service';
import { SHARING_AVAILABLE } from './sync/backend';
import { ServerFunctions } from './shared/server-functions';
import { testBill, testEmail } from './testing/bills';
import { at, nominatimPlace, provideTestTiles, testPlace, testVisit } from './testing/days-out';
import { FakeBackend, provideFakeBackend } from './testing/fake-backend';
import { addTestPicture, choosePicture } from './testing/pictures';

/**
 * Runs axe (WCAG 2.2 A/AA plus best practices) over every page and state of the app, rendered
 * inside the real app shell in a real browser, so accessibility regressions fail the tests.
 */

// These rules look at the whole document (one <main>, one <h1>, everything in a landmark). The
// test page around the app isn't ours; the app shell provides <header>, <main> and each <h1>.
const DOCUMENT_LEVEL_RULES = [
  'region',
  'landmark-one-main',
  'page-has-heading-one',
  'html-has-lang',
  'document-title',
];

async function expectNoViolations(root: Element): Promise<void> {
  // Checked once whatever is fading or sliding in (a sheet, the Undo bar) has arrived, as
  // contrast is measured on what's showing. Endless animations are left running.
  const arriving = document
    .getAnimations()
    .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
  await Promise.all(arriving.map((a) => a.finished.catch(() => undefined)));
  const result = await axe.run(root, {
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    rules: Object.fromEntries(DOCUMENT_LEVEL_RULES.map((id) => [id, { enabled: false }])),
  });
  const found = result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(found).toEqual([]);
}

// Every case runs twice: in light and in dark mode (the device's setting, emulated).
describe.each(['light', 'dark'] as const)('%s mode', (scheme) => {
  const emulate = (value: string) =>
    cdp().send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value }],
    });
  beforeEach(() => emulate(scheme));
  afterEach(() => emulate(''));

  it('really is in that mode', () => {
    expect(matchMedia('(prefers-color-scheme: dark)').matches).toBe(scheme === 'dark');
  });

  describe('Accessibility (axe)', { timeout: 30_000 }, () => {
    let fixture: ComponentFixture<App>;
    let router: Router;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [provideRouter(routes, withComponentInputBinding()), provideTestTiles()],
      });
      fixture = TestBed.createComponent(App);
      router = TestBed.inject(Router);
    });

    const page = () => fixture.nativeElement as HTMLElement;

    async function visit(url: string): Promise<void> {
      await router.navigateByUrl(url);
      await fixture.whenStable();
    }

    function seedWeek(): string {
      const recipe = TestBed.inject(RecipeStore).add({
        name: 'Spaghetti bolognese',
        servings: 4,
        steps: ['Brown the mince.', 'Simmer.'],
        ingredients: [
          { name: 'beef mince', quantity: 500, unit: 'g', aisle: 'meat-fish' },
          { name: 'onions', quantity: 2, unit: null, aisle: 'produce' },
          { name: 'salt', quantity: null, unit: null, aisle: 'pantry' },
        ],
      });
      const plan = TestBed.inject(MealPlanStore);
      // One on the shopping list, one still to add
      plan.setOnList([plan.addDish(plan.days()[0], recipe.id, 4)], true);
      plan.addDish(plan.days()[2], recipe.id, 2);
      return recipe.id;
    }

    it('loads the app styles, so colour contrast is really checked', () => {
      const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary');
      expect(primary.trim()).not.toBe('');
    });

    it('planner, with nothing planned', async () => {
      await visit('/planner');
      await expectNoViolations(page());
    });

    it("planner, on an empty week with last week's meals to copy", async () => {
      seedWeek();
      TestBed.inject(MealPlanStore).nextWeek();
      await visit('/planner');
      expect(page().querySelector('.copy-week')).not.toBeNull();
      expect(page().querySelector('app-week-nav .back')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('planner, with meals and the recipe picker open', async () => {
      seedWeek();
      await visit('/planner');
      page().querySelector<HTMLButtonElement>('.add-meal')!.click();
      await fixture.whenStable();
      expect(page().querySelector<HTMLDialogElement>('dialog.recipe-picker')!.open).toBe(true);
      await expectNoViolations(page());
    });

    it('planner, with two meals in a day, a day note, and the note sheet open', async () => {
      const id = seedWeek();
      const plan = TestBed.inject(MealPlanStore);
      const rice = TestBed.inject(RecipeStore).add({
        name: 'Rice',
        servings: 4,
        steps: [],
        ingredients: [],
      });
      plan.addDish(plan.days()[0], rice.id, 4);
      expect(plan.dishes(plan.days()[0]).map((d) => d.recipeId)).toEqual([id, rice.id]);
      TestBed.inject(DayNotes).set(plan.days()[0], 'Eating out on Tuesday, so use up the leeks');
      await visit('/planner');
      await expectNoViolations(page());
      page().querySelector<HTMLButtonElement>('.day-note')!.click();
      await fixture.whenStable();
      expect(page().querySelector<HTMLDialogElement>('dialog.note-sheet')!.open).toBe(true);
      await expectNoViolations(page());
    });

    describe('planner at a set width', () => {
      let size: [number, number];

      beforeEach(() => {
        size = [innerWidth, innerHeight];
      });

      afterEach(async () => {
        await browser.viewport(...size);
      });

      it('phone, with day tabs, on a day with meals and its meal sheet open', async () => {
        await browser.viewport(375, 812);
        const id = seedWeek();
        const plan = TestBed.inject(MealPlanStore);
        plan.addDish(plan.today, id, 2);
        await visit('/planner');
        expect(page().querySelector('[role=tablist]')).not.toBeNull();
        await expectNoViolations(page());

        page().querySelector<HTMLButtonElement>(`#meal-${plan.today}-0`)!.click();
        await fixture.whenStable();
        expect(page().querySelector<HTMLDialogElement>('dialog.meal-sheet')!.open).toBe(true);
        await expectNoViolations(page());
      });

      it('wider screen, with a meal sheet open', async () => {
        await browser.viewport(1280, 800);
        seedWeek();
        await visit('/planner');
        page().querySelector<HTMLButtonElement>('.meal')!.click();
        await fixture.whenStable();
        const dialog = page().querySelector<HTMLDialogElement>('dialog.meal-sheet')!;
        expect(dialog.open).toBe(true);
        await expectNoViolations(page());
      });
    });

    it('recipes, empty and filled', async () => {
      await visit('/recipes');
      await expectNoViolations(page());
      seedWeek();
      await fixture.whenStable();
      await expectNoViolations(page());
    });

    it('recipe page', async () => {
      const id = seedWeek();
      await visit(`/recipes/${id}`);
      await expectNoViolations(page());
    });

    it('recipes with pictures, one not on this device yet: list, page and form', async () => {
      const recipes = TestBed.inject(RecipeStore);
      const blank = { servings: 2, steps: [], ingredients: [] };
      const picture = await addTestPicture();
      const { id } = recipes.add({ ...blank, name: 'Soup', picture });
      const missing = { ...picture, id: crypto.randomUUID() };
      const other = recipes.add({ ...blank, name: 'Pie', picture: missing });
      await visit('/recipes');
      await vi.waitFor(() => {
        expect(page().querySelectorAll('.card-picture img').length).toBe(1);
        expect(page().querySelectorAll('.card-picture svg').length).toBe(1);
      });
      await expectNoViolations(page());
      await visit(`/recipes/${other.id}`);
      await expectNoViolations(page());
      await visit(`/recipes/${id}`);
      expect(page().querySelector('.page-picture img')).not.toBeNull();
      await expectNoViolations(page());

      await visit(`/recipes/${id}/edit`);
      await expectNoViolations(page());
      choosePicture(page(), new File(['nope'], 'photo.heic'));
      await vi.waitFor(() => expect(page().querySelector('#picture-error')).not.toBeNull());
      await expectNoViolations(page());
      await TestBed.inject(PictureStore).clear();
    });

    it('recipes, just after deleting one, with Undo showing', async () => {
      const id = seedWeek();
      await visit(`/recipes/${id}`);
      [...page().querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Delete'))!
        .click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      expect(page().querySelector('.undo-bar')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('new recipe sheet, then with its errors showing', async () => {
      await visit('/recipes/new');
      const sheet = page().querySelector<HTMLDialogElement>('dialog.recipe-sheet')!;
      expect(sheet.open).toBe(true);
      await expectNoViolations(page());
      sheet.querySelector<HTMLButtonElement>('.sheet-actions button[type=submit]')!.click();
      await fixture.whenStable();
      expect(page().querySelectorAll('.error').length).toBeGreaterThan(0);
      await expectNoViolations(page());
    });

    it('edit recipe form', async () => {
      const id = seedWeek();
      await visit(`/recipes/${id}/edit`);
      await expectNoViolations(page());
    });

    it('shopping list, empty', async () => {
      await visit('/shopping-list');
      await expectNoViolations(page());
    });

    it('shopping list, with ticked items and an extra', async () => {
      seedWeek();
      const list = TestBed.inject(ShoppingListService);
      list.addManual('Bin bags', 'household');
      list.toggle(list.items()[0].id);
      await visit('/shopping-list');
      await expectNoViolations(page());
    });

    it('shopping list, with a recipe added on its own', async () => {
      const recipe = TestBed.inject(RecipeStore).byId(seedWeek())!;
      TestBed.inject(ShoppingListService).addRecipe(recipe);
      await visit('/shopping-list');
      expect(page().querySelector('app-added-recipes section')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('recipes, choosing which ingredients to add to the shopping list', async () => {
      seedWeek();
      await visit('/recipes');
      page().querySelector<HTMLButtonElement>('.card-action')!.click();
      await fixture.whenStable();
      const dialog = page().querySelector<HTMLDialogElement>('dialog.ingredients-sheet')!;
      expect(dialog.open).toBe(true);
      await expectNoViolations(page());
    });

    it('shopping list, with amounts rounded up to buy', async () => {
      const recipe = TestBed.inject(RecipeStore).add({
        name: 'Banana bread',
        servings: 4,
        steps: [],
        ingredients: [
          { name: 'ripe bananas', quantity: 3, unit: null, aisle: 'produce' },
          { name: 'walnuts', quantity: 1, unit: 'pack', aisle: 'pantry' },
        ],
      });
      const plan = TestBed.inject(MealPlanStore);
      plan.setOnList([plan.addDish(plan.days()[0], recipe.id, 2)], true);
      await visit('/shopping-list');
      expect(page().querySelector('.item-needed')?.textContent).toContain('1.5 needed');
      await expectNoViolations(page());
    });

    it('shopping list, with a row moving and the screen switch off', async () => {
      seedWeek();
      await visit('/shopping-list');
      page().querySelector<HTMLInputElement>('.checklist input')!.click();
      page().querySelector<HTMLInputElement>('input[role="switch"]')!.click();
      await fixture.whenStable();
      expect(page().querySelector<HTMLInputElement>('input[role="switch"]')!.checked).toBe(false);
      await expectNoViolations(page());
    });

    it('shopping list, after removing the ticked items, with Undo focused', async () => {
      seedWeek();
      await visit('/shopping-list');
      page().querySelector<HTMLInputElement>('.checklist input')!.click();
      await fixture.whenStable();
      [...page().querySelectorAll<HTMLButtonElement>('.list-toolbar button')]
        .find((b) => b.textContent?.includes('Remove ticked items'))!
        .click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      expect(document.activeElement?.classList).toContain('undo-button');
      await expectNoViolations(page());
    });

    it('planner, choosing which of a recipe’s ingredients to add, some on the list', async () => {
      seedWeek();
      const toast = TestBed.inject(RecipeStore).add({
        name: 'Cheese on toast',
        servings: 2,
        steps: [],
        ingredients: [
          { name: 'bread', quantity: 4, unit: null, aisle: 'bakery' },
          { name: 'onions', quantity: 1, unit: null, aisle: 'produce' },
        ],
      });
      const plan = TestBed.inject(MealPlanStore);
      const day = plan.days()[1];
      plan.addDish(day, toast.id, 2);
      await visit('/planner');
      page().querySelector<HTMLButtonElement>(`#meal-${day}-0`)!.click();
      await fixture.whenStable();
      [...page().querySelectorAll<HTMLButtonElement>('dialog.meal-sheet button')]
        .find((b) => b.textContent?.includes('Add ingredients'))!
        .click();
      const dialog = () => page().querySelector<HTMLDialogElement>('dialog.ingredients-sheet')!;
      await vi.waitFor(() => expect(dialog().open).toBe(true));
      await fixture.whenStable();
      expect(dialog().querySelectorAll('ul').length).toBe(2);
      await expectNoViolations(page());
    });

    it('shopping list, with suggestions for an item being typed', async () => {
      seedWeek();
      await visit('/shopping-list');
      page().querySelector<HTMLButtonElement>('#add-item')!.click();
      await fixture.whenStable();
      const box = page().querySelector<HTMLInputElement>('#extra-name')!;
      box.focus();
      box.value = 'o';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await fixture.whenStable();
      expect(page().querySelectorAll('[role=option]').length).toBeGreaterThan(0);
      await expectNoViolations(page());
    });

    it('shopping list, adding an item, after one was added and with one missing', async () => {
      await visit('/shopping-list');
      page().querySelector<HTMLButtonElement>('#add-item')!.click();
      await fixture.whenStable();
      const sheet = page().querySelector<HTMLDialogElement>('.add-item-sheet')!;
      const box = sheet.querySelector<HTMLInputElement>('#extra-name')!;
      const add = sheet.querySelector<HTMLButtonElement>('button[type=submit]')!;
      box.value = 'Bin bags';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      add.click();
      await vi.waitFor(() =>
        expect(sheet.querySelector('.added')!.textContent).toBe('Added Bin bags.'),
      );
      add.click();
      await fixture.whenStable();
      expect(sheet.querySelector('.error')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('shopping list, with a button’s tooltip showing', async () => {
      await visit('/shopping-list');
      const button = page().querySelector<HTMLButtonElement>('#add-item')!;
      button.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      await vi.waitFor(() => expect(document.querySelector('.tooltip')).not.toBeNull());
      await expectNoViolations(document.body);
    });

    it('shopping list, choosing the aisle for an item', async () => {
      seedWeek();
      await visit('/shopping-list');
      page().querySelector<HTMLButtonElement>('[data-move]')!.click();
      await fixture.whenStable();
      expect(page().querySelector<HTMLDialogElement>('app-aisle-picker dialog')!.open).toBe(true);
      await expectNoViolations(page());
    });

    it("shopping list, editing a recipe's item, after a failed save", async () => {
      seedWeek();
      await visit('/shopping-list');
      page().querySelector<HTMLButtonElement>('[data-edit]')!.click();
      await fixture.whenStable();
      const dialog = page().querySelector<HTMLDialogElement>('app-item-editor dialog')!;
      expect(dialog.open).toBe(true);
      const field = dialog.querySelector('input')!;
      field.value = '';
      field.dispatchEvent(new Event('input'));
      dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      await fixture.whenStable();
      expect(dialog.querySelector('.error')).not.toBeNull();
      await expectNoViolations(page());
    });

    function seedTodos(): void {
      const family = TestBed.inject(Family);
      const sam = family.add('Sam')!;
      const categories = TestBed.inject(TodoCategories);
      const house = categories.add('House')!;
      categories.add('Garden');
      const todos = TestBed.inject(TodoStore);
      const base = { body: '', notes: '', links: [], assigneeId: null, important: false };
      todos.add({
        ...base,
        title: 'Fix the leaky tap',
        categoryId: house.id,
        important: true,
        assigneeId: sam.id,
        body: 'The hot tap drips overnight.',
        links: [{ url: 'https://www.example.com/washers', label: 'Washer kit' }],
      });
      todos.add({ ...base, title: 'Clear the loft', categoryId: house.id, notes: 'Saturday' });
      const done = todos.add({ ...base, title: 'Change the alarm battery', categoryId: house.id });
      todos.setDone(done.id, true);
      todos.add({ ...base, title: 'Return library books', categoryId: null });
    }

    /** One been to, with everything noted, and one to go to. */
    function seedDaysOut(): string {
      const days = TestBed.inject(DaysOutStore);
      const farm = days.add(
        testPlace({
          name: 'Cannon Hall Farm',
          area: 'Barnsley',
          url: 'https://www.example.com/farm',
          location: { lat: 53.55, lon: -1.57, address: 'Bark House Lane, Cawthorne' },
          type: 'animals',
          setting: 'both',
          facilities: ['parking', 'toilets'],
          timeNeeded: 'All day',
          notes: 'Book first',
        }),
      );
      const visit = testVisit({ rating: 4, comments: 'Lambs!', cost: 0, goAgain: 'yes' });
      days.addVisit(farm.id, visit);
      days.add(testPlace({ name: 'Whitby' }));
      return farm.id;
    }

    it('days out, empty, and the sheet for a new place with mistakes in it', async () => {
      await visit('/days-out');
      await expectNoViolations(page());
      page().querySelector<HTMLButtonElement>('.page-header .primary')!.click();
      await fixture.whenStable();
      page().querySelector<HTMLFormElement>('.place-sheet form')!.requestSubmit();
      await vi.waitFor(() => expect(page().querySelector('#place-name-error')).not.toBeNull());
      await expectNoViolations(page());
    });

    it('days out, with places listed', async () => {
      seedDaysOut();
      await visit('/days-out');
      expect(page().querySelectorAll('.card').length).toBe(2);
      await expectNoViolations(page());
    });

    it('days out on the map, with one chosen, and putting a pin on it', async () => {
      const store = TestBed.inject(DaysOutStore);
      const zoo = store.add(testPlace({ name: 'Zoo', location: at(53.5, -1) }));
      store.addVisit(zoo.id, testVisit());
      store.add(testPlace({ name: 'Woods', location: at(54, -1.9) }));
      await visit('/days-out');
      page().querySelectorAll<HTMLButtonElement>('.view-switch button')[1].click();
      await vi.waitFor(() => expect(page().querySelectorAll('.map-pin').length).toBe(2));
      page().querySelector<HTMLElement>('.map-pin')!.click();
      await vi.waitFor(() => expect(page().querySelector('.chosen .card')).not.toBeNull());
      await expectNoViolations(page());

      page().querySelector<HTMLButtonElement>('.page-header .primary')!.click();
      await fixture.whenStable();
      page().querySelector<HTMLButtonElement>('#place-pin')!.click();
      await vi.waitFor(() =>
        expect(page().querySelector('app-pin-picker .button.primary')).not.toBeNull(),
      );
      await expectNoViolations(page());
    });

    it('a day out, with visits, and the sheet for another with mistakes in it', async () => {
      await visit(`/days-out/${seedDaysOut()}`);
      await expectNoViolations(page());
      page().querySelector<HTMLButtonElement>('.page-header .primary')!.click();
      await fixture.whenStable();
      page().querySelector<HTMLFormElement>('.visit-sheet form')!.requestSubmit();
      await vi.waitFor(() => expect(page().querySelector('#visit-rating-error')).not.toBeNull());
      await expectNoViolations(page());
    });

    it('days out with pictures, one not on this device yet: the list, a page and its sheet', async () => {
      const picture = await addTestPicture();
      const places = TestBed.inject(DaysOutStore);
      const { id } = places.add(testPlace({ picture }));
      places.add(testPlace({ picture: { ...picture, id: crypto.randomUUID() } }));
      await visit('/days-out');
      await vi.waitFor(() => {
        expect(page().querySelectorAll('.backdrop img').length).toBe(1);
        expect(page().querySelectorAll('.backdrop svg').length).toBe(1);
      });
      await expectNoViolations(page());
      await visit(`/days-out/${id}`);
      await expectNoViolations(page());
      page().querySelector<HTMLButtonElement>('#edit-place')!.click();
      await fixture.whenStable();
      expect(page().querySelector('app-picture-field img')).not.toBeNull();
      await expectNoViolations(page());
      await TestBed.inject(PictureStore).clear();
    });

    it('a day out that has gone', async () => {
      await visit('/days-out/nope');
      await expectNoViolations(page());
    });

    it('todos, empty', async () => {
      await visit('/todos');
      await expectNoViolations(page());
    });

    it('todos, in categories, with important and completed ones showing', async () => {
      seedTodos();
      await visit('/todos');
      page().querySelectorAll<HTMLInputElement>('.toggles input')[1].click();
      await fixture.whenStable();
      expect(page().querySelector('.todo-list.done')).not.toBeNull();
      expect(page().querySelector('.todo-list.important')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('todos, with a category collapsed and Delete completed showing', async () => {
      seedTodos();
      await visit('/todos');
      page().querySelector<HTMLButtonElement>('.collapse-toggle')!.click();
      await fixture.whenStable();
      expect(page().querySelector('[aria-expanded=false]')).not.toBeNull();
      expect(page().querySelector('app-todo-filters .danger')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('recipes, with the search open, then closed with something searched for', async () => {
      seedWeek();
      await visit('/recipes');
      page().querySelector<HTMLButtonElement>('#recipe-search-open')!.click();
      await fixture.whenStable();
      const search = page().querySelector<HTMLInputElement>('#recipe-search')!;
      expect(document.activeElement).toBe(search);
      await expectNoViolations(page());
      search.value = 'spag';
      search.dispatchEvent(new Event('input'));
      page().querySelector<HTMLElement>('#add-recipe')!.focus();
      await fixture.whenStable();
      expect(page().querySelector('.searching:not(.open)')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('todos, filtered to nothing', async () => {
      seedTodos();
      await visit('/todos');
      const search = page().querySelector<HTMLInputElement>('#todo-search')!;
      search.value = 'zebra';
      search.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(page().textContent).toContain('No tasks match');
      await expectNoViolations(page());
    });

    it('todo sheet, open on a todo with a link error', async () => {
      seedTodos();
      await visit('/todos');
      page().querySelector<HTMLButtonElement>('.todo-title')!.click();
      await fixture.whenStable();
      page().querySelector<HTMLButtonElement>('#todo-add-link')!.click();
      await fixture.whenStable();
      page().querySelector<HTMLFormElement>('dialog.todo-sheet form')!.requestSubmit();
      await fixture.whenStable();
      expect(page().querySelector('#todo-link-error-1')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('todos, with the categories sheet open', async () => {
      seedTodos();
      await visit('/todos');
      [...page().querySelectorAll<HTMLButtonElement>('.page-header button')]
        .find((b) => b.textContent?.includes('Categories'))!
        .click();
      await fixture.whenStable();
      expect(page().querySelector<HTMLDialogElement>('dialog.categories-sheet')!.open).toBe(true);
      await expectNoViolations(page());
    });

    it('settings, with family and categories', async () => {
      await visit('/settings');
      await expectNoViolations(page());
      seedTodos();
      await fixture.whenStable();
      await expectNoViolations(page());
    });

    function seedBills(): string {
      const bills = TestBed.inject(BillStore);
      const { id: _id, createdAt: _c, updatedAt: _u, ...base } = testBill({ due: bills.today });
      const energy = bills.add({
        ...base,
        name: 'Energy',
        provider: 'Sparks',
        category: 'Utilities',
        varies: true,
        accountUrl: 'https://sparks.example/account',
        phone: '0800 000 000',
        prices: [
          { from: null, amount: 9000 },
          { from: '2026-04-01', amount: 11000 },
        ],
      });
      bills.add({ ...base, name: 'Window cleaner', category: 'Home', method: 'manual' });
      bills.add({
        ...base,
        name: 'Car insurance',
        category: 'Insurance',
        frequency: 'yearly',
        contractEnd: bills.today,
        noticeDays: 0,
      });
      return energy.id;
    }

    it('bills, empty', async () => {
      await visit('/bills');
      expect(page().querySelector('.empty-state')).not.toBeNull();
      // The address for providers' emails is there before any bill is
      expect(page().querySelector('#show-email-address')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('bills, with some needing attention, the totals and payday', async () => {
      seedBills();
      await visit('/bills');
      expect(page().querySelectorAll('app-bill-attention li').length).toBe(3);
      expect(page().querySelector('.split')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('bill sheet, open on a bill with errors, its payments and price history', async () => {
      const id = seedBills();
      await visit('/bills');
      page().querySelector<HTMLButtonElement>(`#open-bill-${id}`)!.click();
      await fixture.whenStable();
      const amount = page().querySelector<HTMLInputElement>('#bill-amount')!;
      amount.value = 'lots';
      amount.dispatchEvent(new Event('input'));
      page().querySelector<HTMLFormElement>('dialog.bill-sheet form')!.requestSubmit();
      await fixture.whenStable();
      expect(page().querySelector('#bill-amount-error')).not.toBeNull();
      expect(page().querySelectorAll('.prices li').length).toBe(2);
      await expectNoViolations(page());
    });

    it('bill sheet, adding a new category', async () => {
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('.empty-state button')!.click();
      await fixture.whenStable();
      const select = page().querySelector<HTMLSelectElement>('#bill-category')!;
      select.value = [...select.options].at(-1)!.value;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(page().querySelector('#bill-category-new')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('bill sheet, every few weeks with a wrong number', async () => {
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('.empty-state button')!.click();
      await fixture.whenStable();
      const select = page().querySelector<HTMLSelectElement>('#bill-frequency')!;
      select.value = 'weeks';
      select.dispatchEvent(new Event('input'));
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      const every = page().querySelector<HTMLInputElement>('#bill-every')!;
      every.value = '99';
      every.dispatchEvent(new Event('input'));
      page().querySelector<HTMLFormElement>('dialog.bill-sheet form')!.requestSubmit();
      await fixture.whenStable();
      expect(page().querySelector('#bill-every-error')).not.toBeNull();
      await expectNoViolations(page());
    });

    function seedRenewal(quote: boolean): string {
      const bills = TestBed.inject(BillStore);
      const { id: _id, createdAt: _c, updatedAt: _u, ...base } = testBill({ due: bills.today });
      return bills.add({
        ...base,
        name: 'Car insurance',
        provider: 'Aviva',
        providerSince: '2025-11-01',
        pastProviders: [{ name: 'Admiral', from: null, to: '2025-11-01' }],
        category: 'Insurance',
        frequency: 'yearly',
        contractEnd: bills.today,
        noticeDays: 0,
        quote: quote ? { amount: 65200, renewsOn: bills.today } : null,
      }).id;
    }

    it('bills, a renewal with a quote to accept and shopping around', async () => {
      seedRenewal(true);
      await visit('/bills');
      expect(page().querySelector('app-bill-attention button.shop')).not.toBeNull();
      expect(page().querySelector('app-bill-attention .rise')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('bill sheet, a renewal quote and the providers before', async () => {
      const id = seedRenewal(true);
      await visit('/bills');
      page().querySelector<HTMLButtonElement>(`#open-bill-${id}`)!.click();
      await fixture.whenStable();
      expect(page().querySelector('#accept-quote')).not.toBeNull();
      expect(page().querySelector('#bill-providers-heading')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('bill sheet, adding a renewal quote with an error and switching provider', async () => {
      const id = seedRenewal(false);
      await visit('/bills');
      page().querySelector<HTMLButtonElement>(`#open-bill-${id}`)!.click();
      await fixture.whenStable();
      const quote = page().querySelector<HTMLInputElement>('#quote-amount')!;
      quote.value = 'lots';
      quote.dispatchEvent(new Event('input'));
      quote.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      const provider = page().querySelector<HTMLInputElement>('#bill-provider')!;
      provider.value = 'Direct Line';
      provider.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(page().querySelector('#quote-amount-error')).not.toBeNull();
      expect(page().querySelector('#bill-switched-on')).not.toBeNull();
      await expectNoViolations(page());
    });

    /** A renewal quote from a bill's provider, and a bill from a sender not yet known. */
    function seedEmails(): string {
      const id = seedRenewal(false);
      const bills = TestBed.inject(BillStore);
      bills.addSender(bills.byId(id)!, 'aviva.co.uk');
      const emails = TestBed.inject(LocalRecords).collection('bill-email');
      emails.put('quote', testEmail({ id: 'quote' }));
      emails.put(
        'other',
        testEmail({
          id: 'other',
          from: 'bills@water.example',
          subject: 'Payment failed',
          text: 'Pay at https://water.example/pay today.',
          reading: { is_bill_email: true, summary: 'A payment failed.', action: 'payment-problem' },
        }),
      );
      return id;
    }

    it('bills, emails waiting and the forwarding address', async () => {
      seedEmails();
      vi.spyOn(TestBed.inject(ServerFunctions), 'post').mockResolvedValue({
        address: 'abc+token@inbound.postmarkapp.com',
      });
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('#show-email-address')!.click();
      await fixture.whenStable();
      page().querySelector('app-bill-email-address details')!.setAttribute('open', '');
      expect(page().querySelectorAll('app-bill-emails ul > li').length).toBe(2);
      expect(page().querySelector('#email-address')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('email sheet, with changes to make and a link', async () => {
      seedEmails();
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('#open-email-quote')!.click();
      await fixture.whenStable();
      expect(page().querySelector('.suggestions')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('email sheet, from a sender not filed under a bill', async () => {
      seedEmails();
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('#open-email-other')!.click();
      await fixture.whenStable();
      expect(
        page().querySelector('.email-sheet a[href="https://water.example/pay"]'),
      ).not.toBeNull();
      await expectNoViolations(page());
    });

    it("bill sheet, with the bill's emails, one open", async () => {
      const id = seedEmails();
      await visit('/bills');
      page().querySelector<HTMLButtonElement>(`#open-bill-${id}`)!.click();
      await fixture.whenStable();
      page().querySelector('app-bill-email-list details')!.setAttribute('open', '');
      await expectNoViolations(page());
    });

    it('bills, renaming a category', async () => {
      seedBills();
      await visit('/bills');
      page().querySelector<HTMLButtonElement>('#rename-0')!.click();
      await fixture.whenStable();
      expect(page().querySelector('#category-name')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('cook mode, on the ingredients and on a step', async () => {
      const id = seedWeek();
      await visit(`/recipes/${id}/cook`);
      await expectNoViolations(page());
      page().querySelector<HTMLButtonElement>('.cook-controls .primary')!.click();
      await fixture.whenStable();
      expect(page().querySelector('.cook-progress')!.textContent).toContain('Step 1 of 2');
      await expectNoViolations(page());
    });
  });

  describe('Accessibility (axe), Sharing', { timeout: 30_000 }, () => {
    let fixture: ComponentFixture<App>;
    let backend: FakeBackend;

    beforeEach(async () => {
      backend = new FakeBackend();
      TestBed.configureTestingModule({
        providers: [
          provideRouter(routes, withComponentInputBinding()),
          provideFakeBackend(backend),
        ],
      });
      fixture = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/sharing');
      await fixture.whenStable();
    });

    const page = () => fixture.nativeElement as HTMLElement;
    const account = () => TestBed.inject(AccountService);

    async function submitForm(inputId: string, value: string): Promise<void> {
      const input = page().querySelector<HTMLInputElement>(`#${inputId}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.form!.requestSubmit();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    it('not set up', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [provideRouter(routes), { provide: SHARING_AVAILABLE, useValue: false }],
      });
      const plain = TestBed.createComponent(App);
      await TestBed.inject(Router).navigateByUrl('/sharing');
      await plain.whenStable();
      expect(plain.nativeElement.textContent).toContain("isn't set up yet");
      await expectNoViolations(plain.nativeElement);
    });

    it('signed out, with an email error', async () => {
      await submitForm('sign-in-email', 'not-an-email');
      expect(page().querySelector('#email-error')).not.toBeNull();
      await expectNoViolations(page());
    });

    it('signed out, with an email that was not invited', async () => {
      backend.failNextSend = 'otp_disabled';
      await submitForm('sign-in-email', 'stranger@example.com');
      expect(page().querySelector('#email-error')?.textContent).toContain("hasn't been invited");
      expect(document.activeElement?.id).toBe('sign-in-email');
      expect(backend.sentTo).toEqual([]);
      await expectNoViolations(page());
    });

    it('code sent, with a wrong code', async () => {
      await submitForm('sign-in-email', 'me@example.com');
      expect(backend.sentTo).toEqual(['me@example.com']);
      expect(document.activeElement?.id).toBe('code-sent');
      await submitForm('sign-in-code', '999999');
      expect(page().querySelector('#code-error')?.textContent).toContain("didn't work");
      await expectNoViolations(page());
    });

    it('signed in, choosing a household, with a wrong code', async () => {
      await account().verifyCode('me@example.com', backend.code);
      await fixture.whenStable();
      await submitForm('join-code', 'NOPE-NOPE');
      expect(page().querySelector('#join-code-error')?.textContent).toContain('No household');
      await expectNoViolations(page());
    });

    it('in a household, as a child', async () => {
      await account().verifyCode('me@example.com', backend.code);
      await fixture.whenStable();
      await submitForm('join-code', 'k7pm-3qxr');
      expect(page().textContent).toContain('K7PM-3QXR');
      expect(page().textContent).toContain('partner@example.com');
      expect(page().querySelector('.adult-toggle')).toBeNull();
      await expectNoViolations(page());
    });

    it('in a household, as an adult, making someone else one', async () => {
      await account().verifyCode('me@example.com', backend.code);
      await account().createHousehold('Home');
      backend.household = {
        ...backend.household!,
        members: ['me@example.com', 'partner@example.com'],
      };
      await account().refreshHousehold();
      await fixture.whenStable();
      // Only the partner's row has a box: no one can stop being an adult themselves
      const boxes = page().querySelectorAll<HTMLInputElement>('.adult-toggle input');
      expect(boxes.length).toBe(1);
      boxes[0].focus();
      boxes[0].click();
      await vi.waitFor(() => expect(backend.household!.adults).toContain('partner@example.com'));
      await fixture.whenStable();
      expect(document.activeElement).toBe(boxes[0]);
      expect(boxes[0].checked).toBe(true);
      await expectNoViolations(page());
    });

    it('bills, as a child in the household', async () => {
      await account().verifyCode('me@example.com', backend.code);
      await account().joinHousehold('K7PM3QXR');
      await TestBed.inject(Router).navigateByUrl('/bills');
      await fixture.whenStable();
      expect(page().querySelector('.notice')?.textContent).toContain('adults');
      expect(page().querySelector('a[href="/bills"]')).toBeNull();
      await expectNoViolations(page());
    });
  });

  describe('Accessibility (axe), adding recipes', { timeout: 30_000 }, () => {
    let fixture: ComponentFixture<App>;
    let backend: FakeBackend;

    beforeEach(async () => {
      backend = new FakeBackend();
      TestBed.configureTestingModule({
        providers: [
          provideRouter(routes, withComponentInputBinding()),
          provideFakeBackend(backend),
        ],
      });
      fixture = TestBed.createComponent(App);
      await TestBed.inject(AccountService).verifyCode('me@example.com', backend.code);
      await TestBed.inject(Router).navigateByUrl('/recipes/new');
      await fixture.whenStable();
    });

    const page = () => fixture.nativeElement as HTMLElement;

    async function settle(): Promise<void> {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    it('new recipe, with an import error', async () => {
      vi.spyOn(window, 'fetch').mockResolvedValue(
        Response.json({ error: 'no-recipe' }, { status: 422 }),
      );
      const input = page().querySelector<HTMLInputElement>('#import-url')!;
      input.value = 'https://food.example/blog';
      input.dispatchEvent(new Event('input'));
      input.form!.requestSubmit();
      await settle();
      expect(page().querySelector('#import-error')?.textContent).toContain(
        "Couldn't find a recipe",
      );
      await expectNoViolations(page());
    });

    it('tidy-up panel, open with an error', async () => {
      vi.spyOn(window, 'fetch').mockResolvedValue(
        Response.json({ error: 'not-set-up' }, { status: 503 }),
      );
      page().querySelector<HTMLDetailsElement>('.tidy-panel')!.open = true;
      const area = page().querySelector<HTMLTextAreaElement>('#tidy-text')!;
      area.value = 'Toast. Bread, butter.';
      area.dispatchEvent(new Event('input'));
      area.form!.requestSubmit();
      await settle();
      expect(page().querySelector('#tidy-error')?.textContent).toContain("isn't set up");
      await expectNoViolations(page());
    });

    it('days out, with places found to look near', async () => {
      TestBed.inject(DaysOutStore).add(testPlace());
      const places = [nominatimPlace(), nominatimPlace({ name: 'Doncaster' })];
      vi.spyOn(TestBed.inject(ServerFunctions), 'post').mockResolvedValue({ places });
      await TestBed.inject(Router).navigateByUrl('/days-out');
      await settle();
      const box = page().querySelector<HTMLInputElement>('#near-query')!;
      box.value = 'Doncaster';
      box.dispatchEvent(new Event('input'));
      page().querySelector<HTMLButtonElement>('.search-row button')!.click();
      await vi.waitFor(() => expect(page().querySelectorAll('.results li').length).toBe(2));
      await expectNoViolations(page());
    });

    it('paste dialog, with its preview', async () => {
      page().querySelector<HTMLButtonElement>('#paste-ingredients')!.click();
      await settle();
      const area = page().querySelector<HTMLTextAreaElement>('#paste-text')!;
      area.value = '200g plain flour\n1 tsp salt';
      area.dispatchEvent(new Event('input'));
      await settle();
      expect(page().querySelectorAll('.paste-preview li').length).toBe(2);
      await expectNoViolations(page());
    });

    it('recipe page, imported from a website', async () => {
      const recipe = TestBed.inject(RecipeStore).add({
        name: 'Red lentil dal',
        servings: 4,
        steps: ['Simmer.'],
        ingredients: [{ name: 'red lentils', quantity: 250, unit: 'g', aisle: 'pantry' }],
        source: 'https://www.food.example/dal',
      });
      await TestBed.inject(Router).navigateByUrl(`/recipes/${recipe.id}`);
      await settle();
      expect(page().textContent).toContain('food.example');
      await expectNoViolations(page());
    });
  });
});
