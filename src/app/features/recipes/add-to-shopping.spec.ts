import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { Recipe } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { ShoppingListService } from '../../core/shopping-list.service';

describe('Adding a recipe to the shopping list', () => {
  let fixture: ComponentFixture<App>;
  let list: ShoppingListService;
  let soup: Recipe;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    fixture = TestBed.createComponent(App);
    list = TestBed.inject(ShoppingListService);
    const recipes = TestBed.inject(RecipeStore);
    soup = recipes.add({
      name: 'Leek soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'leeks', quantity: 2, unit: null, aisle: 'produce' },
        { name: 'stock', quantity: 1, unit: 'l', aisle: 'pantry' },
      ],
    });
    recipes.add({ name: 'Mystery', servings: 1, steps: [], ingredients: [] });
  });

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await settle();
  }

  const page = () => fixture.nativeElement as HTMLElement;
  const buttons = (label: string) =>
    [...page().querySelectorAll<HTMLButtonElement>('button')].filter((b) =>
      b.textContent?.trim().startsWith(label),
    );

  const dialog = () => page().querySelector<HTMLDialogElement>('dialog.ingredients-sheet')!;

  it('asks which ingredients from a card, staying on the page, with Undo', async () => {
    await visit('/recipes');
    // None on the recipe with no ingredients
    expect(buttons('Add to shopping list')).toHaveLength(1);
    const [add] = buttons('Add to shopping list');
    add.focus();
    add.click();
    await settle();
    expect(dialog().open).toBe(true);
    expect(dialog().textContent).toContain('For 2, as the recipe is written.');
    [...dialog().querySelectorAll('label')]
      .find((l) => l.textContent?.includes('stock'))!
      .querySelector('input')!
      .click();
    await settle();
    const closed = new Promise((resolve) =>
      dialog().addEventListener('close', resolve, { once: true }),
    );
    buttons('Add 1 item')[0].click();
    await closed;
    await settle();

    expect(dialog().open).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/recipes');
    expect(document.activeElement).toBe(add);
    expect(page().querySelector('.undo-message')?.textContent).toBe(
      'Added Leek soup to the shopping list.',
    );
    expect(list.items()).toMatchObject([{ name: 'leeks', quantity: 2 }]);

    // Again, it says what's there and asks before adding to it
    add.click();
    await settle();
    expect(dialog().textContent).toContain('2 on the list');
    buttons('Cancel')[0].click();
    await settle();

    buttons('Undo')[0].click();
    await settle();
    expect(list.items()).toEqual([]);
  });

  it('adds nothing when everything is left off', async () => {
    await visit(`/recipes/${soup.id}`);
    buttons('Add to shopping list')[0].click();
    await settle();
    dialog()
      .querySelectorAll('input')
      .forEach((i) => i.click());
    await settle();
    buttons('Leave them all off')[0].click();
    await settle();
    expect(list.items()).toEqual([]);
    expect(page().querySelector('.undo-bar')).toBeNull();
  });

  it("adds from the recipe's page, and comes off on the list with focus on Undo", async () => {
    await visit(`/recipes/${soup.id}`);
    buttons('Add to shopping list')[0].click();
    await settle();
    buttons('Add 2 items')[0].click();
    await visit('/shopping-list');
    const added = () => page().querySelector('app-added-recipes section');
    expect(added()?.textContent).toContain('Leek soup');

    added()!.querySelector('button')!.click();
    await settle();
    expect(added()).toBeNull();
    expect(list.items()).toEqual([]);
    expect(document.activeElement).toBe(buttons('Undo')[0]);

    buttons('Undo')[0].click();
    await settle();
    expect(added()).not.toBeNull();
    expect(list.items()).toHaveLength(2);
    expect(document.activeElement?.tagName).toBe('H1');
  });
});
