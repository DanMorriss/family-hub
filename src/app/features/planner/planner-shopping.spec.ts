import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { RecipeStore } from '../../core/recipe-store';
import { ShoppingListService } from '../../core/shopping-list.service';
import { closingSheet } from '../../testing/sheets';
import { Planner } from './planner';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Adding a planned recipe's ingredients to the shopping list, from its meal's sheet. */
describe('Planner, adding ingredients to the shopping list', () => {
  let fixture: ComponentFixture<Planner>;
  let plan: MealPlanStore;
  let list: ShoppingListService;
  let today: string;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const recipes = TestBed.inject(RecipeStore);
    plan = TestBed.inject(MealPlanStore);
    list = TestBed.inject(ShoppingListService);
    today = plan.today;
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'Carrots', quantity: 3, unit: null, aisle: 'produce' },
        { name: 'Leeks', quantity: 1, unit: null, aisle: 'produce' },
        { name: 'Stock', quantity: 500, unit: 'ml', aisle: 'pantry' },
      ],
    });
    const salad = recipes.add({
      name: 'Salad',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'Leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    plan.addDish(today, 'dinner', soup.id, 2);
    plan.setOnList([plan.addDish(today, 'lunch', salad.id, 2)], true);
    list.addManual('stock', 'pantry');
    fixture = TestBed.createComponent(Planner);
    await settle();
  });

  const el = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const all = (selector: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
  ];
  const button = (within: string, text: string) =>
    all(`${within} button`).find((b) => b.textContent?.trim().startsWith(text));
  const open = (selector: string) => (el(selector) as HTMLDialogElement | null)?.open ?? false;
  const text = (e: Element) => e.textContent?.replace(/\s+/g, ' ').trim();
  const onList = () => list.items().map((i) => `${i.name} ${i.quantity ?? ''}`.trim());
  const choice = (name: string) =>
    all('dialog.ingredients-sheet label')
      .find((l) => l.textContent?.includes(name))!
      .querySelector('input')!;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await wait(0);
    await fixture.whenStable();
  }

  /** Presses a button that closes a sheet, and waits for it to close and the next to open. */
  async function handOver(press: HTMLElement): Promise<void> {
    await closingSheet(fixture.nativeElement, () => press.click());
    await settle();
  }

  async function openSoup(): Promise<HTMLElement> {
    const soup = el(`#slot-meal-${today}-dinner`)!;
    soup.focus();
    soup.click();
    await settle();
    return soup;
  }

  it('asks about each ingredient already on the list before adding to it', async () => {
    const soup = await openSoup();
    await handOver(button('.meal-sheet', 'Add ingredients to the shopping list')!);
    expect(open('dialog.meal-sheet')).toBe(false);
    expect(open('dialog.ingredients-sheet')).toBe(true);

    const [fresh, already] = all('dialog.ingredients-sheet ul');
    expect([...fresh.querySelectorAll('label')].map(text)).toEqual(['Carrots, 3']);
    expect(el('#ingredients-on-list')!.textContent).toBe('On the list already');
    expect([...already.querySelectorAll('label')].map(text)).toEqual([
      'Leeks , 2 on the list , + 1',
      'Stock , On the list , + 500 ml',
    ]);
    expect(choice('Carrots').checked).toBe(true);
    expect(choice('Leeks').checked).toBe(false);
    expect(choice('Stock').checked).toBe(false);

    choice('Leeks').click();
    await settle();
    const add = all('dialog.ingredients-sheet button').find(
      (b) => (b as HTMLButtonElement).type === 'submit',
    )!;
    expect(add.textContent?.trim()).toBe('Add 2 items');
    await handOver(add);
    expect(onList()).toEqual(expect.arrayContaining(['Carrots 3', 'Leeks 3', 'stock']));
    expect(onList()).not.toContain('Stock 500');
    expect(plan.dishes(today, 'dinner')[0]).toMatchObject({ leftOut: [], notAdded: ['stock'] });
    expect(document.activeElement).toBe(soup);
    expect(all('[aria-live]').map((e) => e.textContent?.trim())).toContain(
      'Added 2 items for Soup to the shopping list.',
    );
  });

  it('does not offer it for a meal of a week gone by, which the list leaves out', async () => {
    plan.previousWeek();
    const [monday] = plan.days();
    plan.addDish(monday, 'dinner', plan.dishes(today, 'dinner')[0].recipeId, 2);
    await settle();
    el(`#slot-meal-${monday}-dinner`)!.click();
    await settle();
    expect(open('dialog.meal-sheet')).toBe(true);
    expect(el('.meal-sheet-list')).toBeNull();
  });

  it('changes them or takes them off from the sheet, focus moving to the button left', async () => {
    plan.chooseIngredients(plan.dishes(today, 'dinner')[0].id, [], 3, ['stock']);
    await settle();
    await openSoup();
    expect(el('.meal-sheet-on-list')!.textContent).toContain('on the shopping list');

    // Opened again, it shows what was chosen: Leeks added to, Stock left off
    await handOver(button('.meal-sheet', 'Change ingredients')!);
    expect(choice('Leeks').checked).toBe(true);
    expect(choice('Stock').checked).toBe(false);
    await handOver(button('dialog.ingredients-sheet', 'Cancel')!);

    await openSoup();
    button('.meal-sheet', 'Take off the list')!.click();
    await settle();
    expect(onList()).not.toContain('Carrots 3');
    const add = button('.meal-sheet', 'Add ingredients to the shopping list')!;
    expect(document.activeElement).toBe(add);
  });
});
