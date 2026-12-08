import { TestBed } from '@angular/core/testing';
import { DayNotes } from './day-notes';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';

describe('MealPlanStore, several recipes in a meal', () => {
  let plan: MealPlanStore;
  let monday: string;
  const names = () => plan.dishes(monday, 'dinner').map((d) => d.recipeId);

  beforeEach(() => {
    plan = TestBed.inject(MealPlanStore);
    monday = plan.days()[0];
  });

  it('adds recipes after the first, in order, and not the same one twice', () => {
    expect(plan.dishes(monday, 'dinner')).toEqual([]);
    const curry = plan.addDish(monday, 'dinner', 'curry', 4);
    expect(curry).toBe(`${monday}|dinner`);
    const rice = plan.addDish(monday, 'dinner', 'rice', 4);
    plan.addDish(monday, 'dinner', 'naan', 2);
    expect(plan.addDish(monday, 'dinner', 'rice', 6)).toBe(rice);
    expect(names()).toEqual(['curry', 'rice', 'naan']);
    expect(plan.dish(rice)?.servings).toBe(4);
    expect(plan.dishes(monday, 'dinner')[0]?.recipeId).toBe('curry');
  });

  it('changes, resizes and removes one recipe, leaving the others', () => {
    const curry = plan.addDish(monday, 'dinner', 'curry', 4);
    const rice = plan.addDish(monday, 'dinner', 'rice', 4);
    plan.setOnList([rice], true);
    plan.setServings(rice, 3);
    expect(plan.dish(rice)).toMatchObject({ servings: 3, onList: true });
    // Another recipe goes off the shopping list, until someone adds it
    plan.changeRecipe(rice, 'chips');
    plan.setServings(rice, 2);
    expect(plan.dish(rice)).toMatchObject({ recipeId: 'chips', servings: 2, onList: false });

    // The first one going leaves the next one first
    plan.removeDish(curry);
    expect(names()).toEqual(['chips']);
    // And a recipe added now goes after it, in the first one's old place
    plan.addDish(monday, 'dinner', 'salad', 2);
    expect(names()).toEqual(['chips', 'salad']);
  });

  it("keeps a meal's extra recipes as a kind older versions of the app skip", () => {
    const records = TestBed.inject(LocalRecords);
    const curry = plan.addDish(monday, 'dinner', 'curry', 4);
    const rice = plan.addDish(monday, 'dinner', 'rice', 4);
    expect(records.collection('meal').get(curry)).toMatchObject({ recipeId: 'curry' });
    expect(records.collection('meal').get(rice)).toBeUndefined();
    expect(records.collection('dish').get(rice)).toMatchObject({ recipeId: 'rice', addedAt: 1 });
  });

  it('counts every recipe in the week, for the shopping list', () => {
    plan.addDish(monday, 'dinner', 'curry', 4);
    plan.addDish(monday, 'dinner', 'rice', 4);
    plan.addDish(plan.days()[1], 'lunch', 'soup', 2);
    expect(plan.mealsForWeek().map((d) => d.recipeId)).toEqual(['curry', 'rice', 'soup']);
  });

  it('takes a deleted recipe out of every meal, and puts it back where still free', () => {
    plan.addDish(monday, 'dinner', 'curry', 4);
    plan.addDish(monday, 'dinner', 'rice', 4);
    plan.addDish(monday, 'lunch', 'rice', 1);
    const removed = plan.removeRecipe('rice');
    expect(removed).toHaveLength(2);
    expect(names()).toEqual(['curry']);
    expect(plan.dishes(monday, 'lunch')).toEqual([]);

    plan.addDish(monday, 'lunch', 'soup', 1);
    plan.restore(removed);
    expect(names()).toEqual(['curry', 'rice']);
    expect(plan.dishes(monday, 'lunch').map((d) => d.recipeId)).toEqual(['soup']);
  });

  it("copies all of last week's recipes into this week's empty meals", () => {
    const lastMonday = plan.days()[0];
    plan.setOnList([plan.addDish(lastMonday, 'dinner', 'curry', 4)], true);
    plan.addDish(lastMonday, 'dinner', 'rice', 4);
    plan.addDish(lastMonday, 'lunch', 'soup', 2);
    plan.nextWeek();
    monday = plan.days()[0];
    plan.addDish(monday, 'lunch', 'salad', 1);

    plan.copyPreviousWeek();
    expect(names()).toEqual(['curry', 'rice']);
    // Off the shopping list, as a newly planned recipe is
    expect(plan.dishes(monday, 'dinner').map((d) => d.onList)).toEqual([false, false]);
    expect(plan.dishes(monday, 'lunch').map((d) => d.recipeId)).toEqual(['salad']);
    // Copying again changes nothing
    plan.copyPreviousWeek();
    expect(names()).toEqual(['curry', 'rice']);
  });

  it('reads a meal saved by an older version as its first recipe', () => {
    TestBed.inject(LocalRecords)
      .collection('meal')
      .put(`${monday}|dinner`, { date: monday, meal: 'dinner', recipeId: 'pie', servings: 3 });
    expect(plan.dishes(monday, 'dinner')).toEqual([
      { id: `${monday}|dinner`, date: monday, meal: 'dinner', recipeId: 'pie', servings: 3 },
    ]);
  });
});

describe('DayNotes', () => {
  it('saves a trimmed note per day, and an empty one removes it', () => {
    const notes = TestBed.inject(DayNotes);
    const records = TestBed.inject(LocalRecords).collection('note');
    notes.set('2026-12-07', '  Eating out  ');
    expect(notes.note('2026-12-07')).toBe('Eating out');
    expect(notes.note('2026-12-08')).toBe('');
    expect(records.get('2026-12-07')).toEqual({ date: '2026-12-07', text: 'Eating out' });

    notes.set('2026-12-07', 'x'.repeat(500));
    expect(notes.note('2026-12-07')).toHaveLength(200);

    notes.set('2026-12-07', '   ');
    expect(notes.note('2026-12-07')).toBe('');
    expect(records.get('2026-12-07')).toBeUndefined();
  });
});
