import { TestBed } from '@angular/core/testing';
import { AisleMemory } from './aisle-memory';
import { addDays } from './date-utils';
import { normalizeName } from './ingredient-utils';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { Recipe } from './models';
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

  it('removes recipe items and extras alike, and puts them back as they were', () => {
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

  it('combines ingredients, scaled by servings', () => {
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
    planOnList('2000-01-01', 'dinner', pasta.id, 2); // long gone

    const spaghetti = list.items().find((i) => i.name === 'spaghetti');
    expect(spaghetti?.quantity).toBe(600);
    expect(list.groups().map((g) => g.label)).toEqual(['Fruit & veg', 'Cupboard']);
  });

  describe('one list for every week', () => {
    const DAY = 24 * 60 * 60 * 1000;
    let now: number;
    let soup: Recipe;
    const leeks = () => list.items().filter((i) => i.name.startsWith('leek'));

    beforeEach(() => {
      now = Date.now();
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      soup = recipes.add({
        name: 'Soup',
        servings: 2,
        steps: [],
        ingredients: [{ name: 'leeks', quantity: 2, unit: null, aisle: 'produce' }],
      });
    });

    afterEach(() => vi.restoreAllMocks());

    const planned = (weeks: number) => addDays(plan.thisWeek, weeks * 7);

    it('adds up this week and later ones, whichever week the plan shows', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      planOnList(planned(1), 'dinner', soup.id, 4);
      planOnList(planned(-1), 'dinner', soup.id, 2);
      expect(leeks()).toMatchObject([{ quantity: 6, sources: ['Soup'] }]);
      plan.nextWeek();
      expect(leeks()).toMatchObject([{ quantity: 6 }]);
    });

    it('lists only what is left once another week needs something already bought', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      list.toggle(leeks()[0].id);
      expect(leeks()).toMatchObject([{ quantity: 2, checked: true }]);

      now += 1000;
      planOnList(planned(1), 'dinner', soup.id, 4);
      expect(leeks()).toMatchObject([{ quantity: 4, checked: false }]);

      // Ticking keeps the row as it was, and unticking brings back only that
      list.toggle(leeks()[0].id);
      expect(leeks()).toMatchObject([{ quantity: 4, checked: true }]);
      list.toggle(leeks()[0].id);
      expect(leeks()).toMatchObject([{ quantity: 4, checked: false }]);
    });

    it('ticks only the row ticked, with a to-taste need about', () => {
      const add = (weeks: number, quantity: number | null, unit: 'tbsp' | 'g' | null) => {
        const ingredients = [{ name: 'butter', quantity, unit, aisle: 'dairy-eggs' as const }];
        const recipe = recipes.add({ name: `${unit}`, servings: 2, steps: [], ingredients });
        planOnList(planned(weeks), 'dinner', recipe.id, 2);
      };
      add(0, 2, 'tbsp');
      add(1, 250, 'g');
      add(1, null, null);
      const row = (unit: string) => list.items().find((i) => i.unit === unit)!;
      list.toggle(row('tbsp').id);
      expect(row('tbsp').checked).toBe(true);
      expect(row('g').checked).toBe(false);
      list.toggle(row('g').id);
      list.toggle(row('tbsp').id);
      expect(row('g').checked).toBe(true);
    });

    it('lists what is planned after ticking ahead, once that week comes', () => {
      planOnList(planned(1), 'dinner', soup.id, 2);
      const { id } = plan.dishes(planned(1), 'dinner')[0];
      now -= 8 * DAY;
      list.toggle(leeks()[0].id);
      now += 8 * DAY;
      expect(leeks()).toEqual([]);

      planOnList(planned(1), 'lunch', soup.id, 4);
      expect(leeks()).toMatchObject([{ quantity: 4, checked: false }]);
      // More servings of the one already bought: only the extra
      plan.setServings(id, 3);
      expect(leeks()).toMatchObject([{ quantity: 5, checked: false }]);
    });

    it('unticks everything, with an older tick behind something on the list again', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      list.toggle(leeks()[0].id);
      now += 1000;
      planOnList(planned(1), 'dinner', soup.id, 4);
      expect(list.checkedCount()).toBe(0);
      expect(list.canUntick()).toBe(true);
      list.uncheckAll();
      expect(leeks()).toMatchObject([{ quantity: 6, checked: false }]);
      expect(list.canUntick()).toBe(false);
    });

    it('honours an added recipe ticked as one extra by an older version', () => {
      const { id, weekStart } = list.addRecipe(soup);
      TestBed.inject(LocalRecords)
        .collection('tick')
        .put(`${weekStart}|${id}`, { week: weekStart, itemId: id });
      expect(leeks()).toMatchObject([{ checked: true }]);
    });

    it('honours ticks saved when the list was split by week', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      const itemId = leeks()[0].id;
      TestBed.inject(LocalRecords)
        .collection('tick')
        .put(`${plan.thisWeek}|${itemId}`, { week: plan.thisWeek, itemId });
      expect(leeks()).toMatchObject([{ checked: true }]);
      list.toggle(itemId);
      expect(leeks()).toMatchObject([{ checked: false }]);
    });

    it('carries over extras from earlier weeks until they are ticked', () => {
      const extras = TestBed.inject(LocalRecords).collection('extra');
      const weekStart = planned(-3);
      extras.put('manual|1', { id: 'manual|1', weekStart, name: 'Bin bags', aisle: 'household' });
      expect(list.items()).toMatchObject([{ name: 'Bin bags', checked: false }]);
      // Still there to untick straight after, though it was added weeks ago
      list.toggle('manual|1');
      expect(list.items()).toMatchObject([{ name: 'Bin bags', checked: true }]);
    });

    it('drops what was ticked in an earlier week', () => {
      list.addManual('Bin bags', 'household');
      list.addRecipe(soup);
      planOnList(planned(1), 'dinner', soup.id, 2);
      now -= 8 * DAY;
      list.items().forEach((i) => list.toggle(i.id));
      expect(list.items()).toEqual([]);
      expect(list.addedRecipes()).toEqual([]);
    });

    it('adds a recipe on its own, with what is planned, and takes it off again', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      const added = list.addRecipe(soup);
      expect(leeks()).toMatchObject([{ quantity: 4, manual: false }]);
      expect(list.addedRecipes()).toEqual([added]);

      list.removeRecipe(added);
      expect(leeks()).toMatchObject([{ quantity: 2 }]);
      expect(list.addedRecipes()).toEqual([]);
      list.restore({ extras: [added], marks: [] });
      expect(leeks()).toMatchObject([{ quantity: 4 }]);
    });

    it('keeps an added recipe as it was, whatever happens to the recipe', () => {
      list.addRecipe(soup);
      list.toggle(leeks()[0].id);
      recipes.update({
        ...soup,
        ingredients: [{ name: 'baby leeks', quantity: 9, unit: null, aisle: 'produce' }],
      });
      expect(list.items()).toMatchObject([{ name: 'leeks', quantity: 2, checked: true }]);
      recipes.remove(soup.id);
      expect(list.items()).toHaveLength(1);
    });

    it('keeps a removed item off, whether ticked or not, until more is needed', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      list.toggle(leeks()[0].id);
      now += 1000;
      planOnList(planned(1), 'dinner', soup.id, 4);
      // The two ticked before go too, rather than showing in its place
      const removed = list.remove(leeks());
      expect(leeks()).toEqual([]);
      now += 1000;
      planOnList(planned(1), 'lunch', soup.id, 1);
      expect(leeks()).toMatchObject([{ quantity: 1, checked: false }]);
      list.restore(removed);
      expect(leeks()).toMatchObject([{ quantity: 5, checked: false }]);
    });

    it('removes everything ticked before of a row, over several ticks', () => {
      const id = plan.addDish(planned(0), 'dinner', soup.id, 2);
      plan.setOnList([id], true);
      list.toggle(leeks()[0].id);
      now += 1000;
      plan.setServings(id, 4);
      list.toggle(leeks()[0].id);
      now += 1000;
      planOnList(planned(1), 'dinner', soup.id, 2);
      list.remove(leeks());
      expect(leeks()).toEqual([]);
    });

    describe('with an ingredient not added, as it was on the list already', () => {
      const names = () => list.items().map((i) => i.name);
      const addSoupBesides = () => {
        const stew = { ...soup, name: 'Stew' };
        stew.ingredients = ['leeks', 'beans'].map((name) => ({ ...soup.ingredients[0], name }));
        list.addRecipe(stew, [], ['leek']);
      };
      const oldLeeks = (weeks: number) =>
        TestBed.inject(LocalRecords)
          .collection('extra')
          .put('manual|1', {
            id: 'manual|1',
            weekStart: planned(weeks),
            name: 'leeks',
            aisle: 'produce',
          });

      it('leaves it off while the other is still to buy, however old', () => {
        oldLeeks(-10);
        addSoupBesides();
        expect(names()).toEqual(['beans', 'leeks']);
        expect(leeks()).toMatchObject([{ manual: true }]);
      });

      it('leaves it off once the other is bought and removed', () => {
        list.addManual('leeks', 'produce');
        addSoupBesides();
        list.toggle(leeks()[0].id);
        const removed = list.remove(leeks());
        expect(names()).toEqual(['beans']);
        list.restore(removed);
        expect(leeks()).toMatchObject([{ manual: true, checked: true }]);
      });

      it('does not bring it back weeks later', () => {
        const extras = TestBed.inject(LocalRecords).collection<object>('extra');
        oldLeeks(-6);
        now -= 40 * DAY;
        list.toggle('manual|1');
        now += 40 * DAY;
        addSoupBesides();
        for (const [id, data] of extras.entries()) {
          extras.put(id, { ...data, weekStart: planned(-6) });
        }
        expect(names()).toEqual(['beans']);
      });
    });

    it('honours an item removed when the list was split by week', () => {
      planOnList(planned(0), 'dinner', soup.id, 2);
      const itemId = leeks()[0].id;
      const week = plan.thisWeek;
      TestBed.inject(LocalRecords)
        .collection('tick')
        .put(`${week}|${itemId}`, { week, itemId, removed: true });
      expect(leeks()).toEqual([]);
    });

    it('does not bring back what was not added, once the week it was bought for is over', () => {
      planOnList(planned(-1), 'dinner', soup.id, 2);
      const dinner = plan.addDish(planned(0), 'dinner', soup.id, 2);
      plan.chooseIngredients(dinner, [], 1, ['leek']);
      expect(leeks()).toEqual([]);
      plan.setOnList([plan.dishes(planned(-1), 'dinner')[0].id], false);
      expect(leeks()).toMatchObject([{ quantity: 2 }]);
    });

    it('adds a recipe on its own without what was left out or is there already', () => {
      const pie = recipes.add({
        ...soup,
        name: 'Pie',
        ingredients: ['leeks', 'flour', 'eggs'].map((name) => ({ ...soup.ingredients[0], name })),
      });
      list.addManual('leeks', 'produce');
      list.addRecipe(pie, ['egg'], ['leek']);
      const names = () => list.items().map((i) => `${i.name} ${i.quantity}`);
      expect(names()).toEqual(['flour 2', 'leeks null']);
      list.remove(list.items().filter((i) => i.manual));
      expect(names()).toEqual(['flour 2', 'leeks 2']);
    });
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

  it('keeps an item in the aisle someone moved it to, now and later', () => {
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
    expect(list.items().map((i) => i.aisle)).toEqual(['dairy-eggs']);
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
