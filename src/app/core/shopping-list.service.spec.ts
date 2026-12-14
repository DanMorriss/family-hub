import { TestBed } from '@angular/core/testing';
import { AisleMemory } from './aisle-memory';
import { normalizeName } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { RecipeStore } from './recipe-store';
import { ShoppingListService } from './shopping-list.service';

describe('ShoppingListService', () => {
  let recipes: RecipeStore;
  let plan: MealPlanStore;
  let list: ShoppingListService;

  beforeEach(() => {
    localStorage.clear();
    recipes = TestBed.inject(RecipeStore);
    plan = TestBed.inject(MealPlanStore);
    list = TestBed.inject(ShoppingListService);
  });

  /** Plans a recipe and adds its ingredients to the list, as someone does on the list's page. */
  const planOnList = (...args: Parameters<MealPlanStore['addDish']>) =>
    plan.setOnList([plan.addDish(...args)], true);

  it('leaves a planned recipe off the list until it is added', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    const [monday, tuesday] = plan.days();
    const dinner = plan.addDish(tuesday, 'dinner', soup.id, 2);
    plan.addDish(monday, 'lunch', soup.id, 2);
    expect(list.items()).toEqual([]);

    plan.setOnList([dinner], true);
    expect(list.items().map((i) => `${i.name} ${i.quantity}`)).toEqual(['leeks 2']);
    plan.setOnList([dinner], false);
    expect(list.items()).toEqual([]);
  });

  it('removes recipe items and extras alike for the week, and puts them back as they were', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'leeks', quantity: 2, unit: null, aisle: 'produce' },
        { name: 'stock', quantity: 1, unit: 'l', aisle: 'pantry' },
      ],
    });
    planOnList(plan.days()[0], 'dinner', soup.id, 2);
    list.addManual('Milk', 'dairy-eggs');
    const item = (name: string) => list.items().find((i) => i.name === name)!;
    list.toggle(item('leeks').id);

    const removed = list.remove([item('leeks'), item('Milk')]);
    expect(list.items().map((i) => i.name)).toEqual(['stock']);
    expect(list.checkedCount()).toBe(0);
    plan.nextWeek();
    planOnList(plan.days()[0], 'dinner', soup.id, 2);
    expect(list.items().map((i) => i.name)).toContain('leeks');
    plan.previousWeek();

    list.restore(removed);
    expect(list.items().map((i) => `${i.name} ${i.checked}`)).toEqual(
      expect.arrayContaining(['leeks true', 'Milk false', 'stock false']),
    );
  });

  it('reads an amount in an extra, and edits one in place, still ticked', () => {
    list.addManual('2 tins chopped tomatoes', 'pantry');
    const [tomatoes] = list.items();
    expect([tomatoes.name, tomatoes.quantity, tomatoes.unit]).toEqual([
      'chopped tomatoes',
      2,
      'tin',
    ]);
    list.toggle(tomatoes.id);

    const edited = list.edit(tomatoes, 'Passata');
    expect(edited.id).toBe(tomatoes.id);
    expect(list.items().map((i) => [i.name, i.quantity, i.aisle, i.checked])).toEqual([
      ['Passata', null, 'pantry', true],
    ]);
    edited.undo();
    expect(list.items().map((i) => [i.name, i.quantity, i.checked])).toEqual([
      ['chopped tomatoes', 2, true],
    ]);
  });

  it('keeps an extra as typed unless it starts with an amount it can read as written', () => {
    for (const text of ['A loaf of bread', '7up', '2 pints milk', '1 lb mince', '500g mince']) {
      list.addManual(text, 'other');
    }
    list.addManual('1.5 tins beans', 'other');
    expect(list.items().map((i) => [i.name, i.quantity, i.unit, i.needed])).toEqual([
      ['A loaf of bread', null, null, null],
      ['7up', null, null, null],
      ['2 pints milk', null, null, null],
      ['1 lb mince', null, null, null],
      ['mince', 500, 'g', null],
      ['beans', 1.5, 'tin', null],
    ]);
  });

  it("puts an extra in place of a recipe's item edited, in its aisle and ticked as it was", () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'leeks', quantity: 2, unit: null, aisle: 'produce' },
        { name: 'stock', quantity: 1, unit: 'l', aisle: 'pantry' },
      ],
    });
    const dinner = plan.addDish(plan.days()[0], 'dinner', soup.id, 2);
    plan.setOnList([dinner], true);
    list.toggle(list.items().find((i) => i.name === 'leeks')!.id);
    const leeks = list.items().find((i) => i.name === 'leeks')!;

    const edited = list.edit(leeks, '3 leeks');
    expect(edited.id).not.toBe(leeks.id);
    expect(list.items().map((i) => [i.name, i.quantity, i.aisle, i.checked, i.manual])).toEqual([
      ['stock', 1, 'pantry', false, false],
      ['leeks', 3, 'produce', true, true],
    ]);
    edited.undo();
    expect(list.items().map((i) => [i.name, i.quantity, i.checked, i.manual])).toEqual([
      ['leeks', 2, true, false],
      ['stock', 1, false, false],
    ]);
    // Once edited, it no longer follows the recipe
    list.edit(list.items()[0], '3 leeks');
    plan.setOnList([dinner], false);
    expect(list.items().map((i) => i.name)).toEqual(['leeks']);
  });

  it('leaves off the ingredients chosen, and takes a recipe off with all of them', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'Leeks', quantity: 2, unit: null, aisle: 'produce' },
        { name: 'Vegetable stock', quantity: 1, unit: 'l', aisle: 'pantry' },
      ],
    });
    const id = plan.addDish(plan.days()[0], 'dinner', soup.id, 2);
    const stock = normalizeName('Vegetable stock');
    plan.chooseIngredients(id, [stock], 2);
    expect(list.items().map((i) => i.name)).toEqual(['Leeks']);
    expect(plan.dish(id)).toMatchObject({ onList: true, leftOut: [stock] });

    plan.chooseIngredients(id, [normalizeName('Leeks'), stock], 2);
    expect(list.items()).toEqual([]);
    expect(plan.dish(id)?.onList).toBe(false);
  });

  it('keeps recipes planned before the choice on the list', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    const monday = plan.days()[0];
    // As saved by an older version: no onList
    TestBed.inject(LocalRecords)
      .collection('meal')
      .put(`${monday}|dinner`, { date: monday, meal: 'dinner', recipeId: soup.id, servings: 2 });
    expect(list.items().map((i) => i.name)).toEqual(['leeks']);
  });

  it('says what is on the list besides a recipe, by name', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'Leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    const [monday, tuesday] = plan.days();
    const lunch = plan.addDish(monday, 'lunch', soup.id, 2);
    const dinner = plan.addDish(tuesday, 'dinner', soup.id, 4);
    plan.setOnList([lunch, dinner], true);
    list.addManual('Bin bags', 'household');
    const besides = list.onListBesides(lunch);
    expect(besides.get('leek')?.map((i) => i.quantity)).toEqual([4]);
    expect(besides.get('bin bag')?.map((i) => i.manual)).toEqual([true]);
    expect(
      list
        .onListBesides(dinner)
        .get('leek')
        ?.map((i) => i.quantity),
    ).toEqual([2]);
  });

  it('adds what was not added to the same from elsewhere, once nothing else has it', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'Leeks', quantity: 1, unit: null, aisle: 'produce' },
        { name: 'Stock', quantity: 1, unit: 'l', aisle: 'pantry' },
      ],
    });
    const salad = recipes.add({
      name: 'Salad',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'Leeks', quantity: 2, unit: null, aisle: 'produce' }],
    });
    const [monday, tuesday] = plan.days();
    const lunch = plan.addDish(monday, 'lunch', salad.id, 2);
    plan.setOnList([lunch], true);
    const dinner = plan.addDish(tuesday, 'dinner', soup.id, 2);
    plan.chooseIngredients(dinner, [], 2, ['leek']);
    const listed = () => list.items().map((i) => `${i.name} ${i.quantity}`);
    expect(listed()).toEqual(['Leeks 2', 'Stock 1']);

    // The salad's leeks go: the soup's go on after all
    plan.setOnList([lunch], false);
    expect(listed()).toEqual(['Leeks 1', 'Stock 1']);
    // Not while something added by hand has them
    list.addManual('leek', 'produce');
    expect(listed()).toEqual(['Stock 1', 'leek null']);
  });

  it('combines ingredients from this week only, scaled by servings', () => {
    const pasta = recipes.add({
      name: 'Pasta',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'spaghetti', quantity: 200, unit: 'g', aisle: 'pantry' },
        { name: 'garlic', quantity: 2, unit: 'clove', aisle: 'produce' },
      ],
    });
    const [monday, tuesday] = plan.days();
    planOnList(monday, 'dinner', pasta.id, 2);
    planOnList(tuesday, 'dinner', pasta.id, 4);
    planOnList('2000-01-01', 'dinner', pasta.id, 2); // another week

    const spaghetti = list.items().find((i) => i.name === 'spaghetti');
    expect(spaghetti?.quantity).toBe(600);
    expect(list.groups().map((g) => g.label)).toEqual(['Fruit & veg', 'Cupboard']);
  });

  it('remembers ticked items and keeps them per week', () => {
    list.addManual('Bin bags', 'household');
    const id = list.items()[0].id;
    list.toggle(id);
    expect(list.checkedCount()).toBe(1);

    plan.nextWeek();
    expect(list.items()).toEqual([]);
    plan.previousWeek();
    expect(list.items()[0].checked).toBe(true);
  });

  it('sinks ticked items to the bottom of their aisle, and brings them back when unticked', () => {
    for (const name of ['Apples', 'Bin bags', 'Carrots', 'Dates']) {
      list.addManual(name, name === 'Bin bags' ? 'household' : 'produce');
    }
    const names = () => list.groups().map((g) => g.items.map((i) => i.name));
    const id = (name: string) => list.items().find((i) => i.name === name)!.id;
    expect(names()).toEqual([['Apples', 'Carrots', 'Dates'], ['Bin bags']]);

    list.toggle(id('Apples'));
    expect(names()).toEqual([['Carrots', 'Dates', 'Apples'], ['Bin bags']]);
    list.toggle(id('Dates'));
    expect(names()).toEqual([['Carrots', 'Apples', 'Dates'], ['Bin bags']]);

    list.toggle(id('Apples'));
    expect(names()).toEqual([['Apples', 'Carrots', 'Dates'], ['Bin bags']]);
    list.uncheckAll();
    expect(names()).toEqual([['Apples', 'Carrots', 'Dates'], ['Bin bags']]);
  });

  it('rounds things sold whole up to buy, keeping what the recipes need', () => {
    const curry = recipes.add({
      name: 'Curry',
      servings: 4,
      steps: [],
      ingredients: [
        { name: 'onions', quantity: 3, unit: null, aisle: 'produce' },
        { name: 'garlic', quantity: 9, unit: 'clove', aisle: 'produce' },
        { name: 'rice', quantity: 300, unit: 'g', aisle: 'pantry' },
      ],
    });
    planOnList(plan.days()[0], 'dinner', curry.id, 2);
    const item = (name: string) => list.items().find((i) => i.name === name)!;

    expect(item('onions')).toMatchObject({ quantity: 2, needed: 1.5, unit: null });
    expect(item('garlic')).toMatchObject({ quantity: 5, needed: 4.5, unit: 'clove' });
    expect(item('rice')).toMatchObject({ quantity: 150, needed: null, unit: 'g' });
  });

  it('forgets planned meals of a deleted recipe', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 1,
      steps: [],
      ingredients: [{ name: 'leek', quantity: 1, unit: null, aisle: 'produce' }],
    });
    planOnList(plan.days()[0], 'lunch', soup.id, 1);
    recipes.remove(soup.id);
    plan.removeRecipe(soup.id);
    expect(list.items()).toEqual([]);
  });

  it('keeps an item in the aisle someone moved it to, this week and later', () => {
    const porridge = recipes.add({
      name: 'Porridge',
      servings: 1,
      steps: [],
      ingredients: [{ name: 'Oat milk', quantity: 300, unit: 'ml', aisle: 'pantry' }],
    });
    const [monday] = plan.days();
    planOnList(monday, 'breakfast', porridge.id, 1);
    const oatMilk = () => list.items().find((i) => i.name === 'Oat milk')!;
    expect(oatMilk().aisle).toBe('pantry');

    list.moveToAisle(oatMilk(), 'dairy-eggs');
    expect(oatMilk().aisle).toBe('dairy-eggs');
    expect(list.groups().map((g) => g.aisle)).toEqual(['dairy-eggs']);

    // Another recipe calling it "oat milk, chilled" next week goes to the same place
    const smoothie = recipes.add({
      name: 'Smoothie',
      servings: 1,
      steps: [],
      ingredients: [{ name: 'oat milk, chilled', quantity: 200, unit: 'ml', aisle: 'other' }],
    });
    plan.nextWeek();
    planOnList(plan.days()[0], 'breakfast', smoothie.id, 1);
    expect(list.items()[0].aisle).toBe('dairy-eggs');
  });

  it('remembers the aisle chosen for something added by hand', () => {
    list.addManual('Kitchen roll', 'household');
    list.addManual('Mystery item', 'other');
    const memory = TestBed.inject(AisleMemory);
    expect(memory.aisleFor('kitchen roll')).toBe('household');
    expect(memory.aisleFor('Mystery item')).toBeNull();
  });

  it('adds up every recipe in a meal', () => {
    const curry = recipes.add({
      name: 'Curry',
      servings: 4,
      steps: [],
      ingredients: [{ name: 'onions', quantity: 2, unit: null, aisle: 'produce' }],
    });
    const rice = recipes.add({
      name: 'Rice',
      servings: 4,
      steps: [],
      ingredients: [
        { name: 'rice', quantity: 300, unit: 'g', aisle: 'pantry' },
        { name: 'onion', quantity: 1, unit: null, aisle: 'produce' },
      ],
    });
    const monday = plan.days()[0];
    planOnList(monday, 'dinner', curry.id, 4);
    planOnList(monday, 'dinner', rice.id, 2);
    const items = list.groups().flatMap((g) => g.items);
    // 2 onions for the curry and half of 1 for the rice: 3 to buy
    expect(items.find((i) => i.name.toLowerCase().startsWith('onion'))).toMatchObject({
      quantity: 3,
      needed: 2.5,
    });
    expect(items.find((i) => i.name === 'rice')?.quantity).toBe(150);
  });
});
