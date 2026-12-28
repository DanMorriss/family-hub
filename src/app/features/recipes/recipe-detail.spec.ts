import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { MealPlanStore } from '../../core/meal-plan-store';
import { Recipe } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';

describe('Deleting a recipe, with Undo', () => {
  let fixture: ComponentFixture<App>;
  let recipes: RecipeStore;
  let plan: MealPlanStore;
  let soup: Recipe;
  let monday: string;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    fixture = TestBed.createComponent(App);
    recipes = TestBed.inject(RecipeStore);
    plan = TestBed.inject(MealPlanStore);
    soup = recipes.add({
      name: 'Leek soup',
      servings: 2,
      steps: ['Simmer.'],
      ingredients: [{ name: 'leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    monday = plan.days()[0];
    plan.addDish(monday, soup.id, 2);
    plan.addDish(plan.days()[1], soup.id, 4);
    await visit(`/recipes/${soup.id}`);
  });

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await settle();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  const page = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...page().querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  const path = () => TestBed.inject(Router).url;

  async function deleteIt(): Promise<void> {
    button('Delete recipe').click();
    await settle();
  }

  it('deletes at once, taking it off the plan, and puts focus on Undo', async () => {
    await deleteIt();
    expect(path()).toBe('/recipes');
    expect(recipes.byId(soup.id)).toBeUndefined();
    expect(plan.dishes(monday)[0]).toBeUndefined();
    expect(page().querySelector('.undo-message')?.textContent).toBe('Deleted Leek soup.');
    expect(document.activeElement).toBe(button('Undo'));
  });

  it("deletes nothing if the list can't be reached, e.g. offline", async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockRejectedValue(new Error('offline'));
    await deleteIt();
    expect(path()).toBe(`/recipes/${soup.id}`);
    expect(recipes.byId(soup.id)).toBeDefined();
    expect(plan.dishes(monday)[0]?.recipeId).toBe(soup.id);
    expect(page().querySelector('.undo-bar')).toBeNull();
  });

  it('brings back the recipe and its meals on Undo, then shows it', async () => {
    await deleteIt();
    // Someone planned something else for that day meanwhile: both stay
    const other = recipes.add({ name: 'Toast', servings: 1, steps: [], ingredients: [] });
    plan.addDish(monday, other.id, 1);

    button('Undo').click();
    await settle();

    expect(recipes.byId(soup.id)?.name).toBe('Leek soup');
    const onMonday = plan.dishes(monday);
    expect(onMonday).toHaveLength(2);
    expect(onMonday.find((d) => d.recipeId === other.id)).toBeDefined();
    expect(onMonday.find((d) => d.recipeId === soup.id)).toMatchObject({
      servings: 2,
      onList: false,
    });
    expect(plan.dishes(plan.days()[1])).toMatchObject([{ recipeId: soup.id, servings: 4 }]);
    expect(path()).toBe(`/recipes/${soup.id}`);
    expect(page().querySelector('.undo-bar')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Leek soup');
  });

  it('goes when dismissed, with focus on the page heading', async () => {
    await deleteIt();
    page().querySelector<HTMLButtonElement>('[aria-label="Dismiss"]')!.click();
    await settle();
    expect(page().querySelector('.undo-bar')).toBeNull();
    expect(recipes.byId(soup.id)).toBeUndefined();
    expect(document.activeElement?.textContent?.trim()).toBe('Recipes');
  });

  it('goes at the next page change', async () => {
    await deleteIt();
    await visit('/planner');
    expect(page().querySelector('.undo-bar')).toBeNull();
    expect(document.activeElement?.tagName).toBe('H1');
  });
});
