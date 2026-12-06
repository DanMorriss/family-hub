import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import axe from 'axe-core';
import { App } from './app';
import { routes } from './app.routes';
import { MealPlanStore } from './core/meal-plan-store';
import { RecipeStore } from './core/recipe-store';
import { ShoppingListService } from './core/shopping-list.service';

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
  const result = await axe.run(root, {
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    rules: Object.fromEntries(DOCUMENT_LEVEL_RULES.map((id) => [id, { enabled: false }])),
  });
  const found = result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(found).toEqual([]);
}

describe('Accessibility (axe)', { timeout: 30_000 }, () => {
  let fixture: ComponentFixture<App>;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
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
    plan.setMeal(plan.days()[0], 'dinner', recipe.id, 4);
    plan.setMeal(plan.days()[2], 'lunch', recipe.id, 2);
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

  it('planner, with meals and the recipe picker open', async () => {
    seedWeek();
    await visit('/planner');
    page().querySelector<HTMLButtonElement>('.add-meal')!.click();
    await fixture.whenStable();
    expect(page().querySelector('dialog')!.open).toBe(true);
    await expectNoViolations(page());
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

  it('new recipe form, with its errors showing', async () => {
    await visit('/recipes/new');
    page().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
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
});
