import { TestBed } from '@angular/core/testing';
import { DayNotes } from './day-notes';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';

describe('MealPlanStore, several meals in a day', () => {
  let plan: MealPlanStore;
  let monday: string;
  const names = () => plan.dishes(monday).map((d) => d.recipeId);

  beforeEach(() => {
    plan = TestBed.inject(MealPlanStore);
    monday = plan.days()[0];
  });

  it('adds meals in order, and not the same one twice', () => {
    expect(plan.dishes(monday)).toEqual([]);
    plan.addDish(monday, 'curry', 4);
    const rice = plan.addDish(monday, 'rice', 4);
    plan.addDish(monday, 'naan', 2);
    expect(plan.addDish(monday, 'rice', 6)).toBe(rice);
    expect(names()).toEqual(['curry', 'rice', 'naan']);
    expect(plan.dish(rice)?.servings).toBe(4);
    expect(plan.dishes(monday)[0]?.recipeId).toBe('curry');
  });

  it('changes, resizes and removes one recipe, leaving the others', () => {
    const curry = plan.addDish(monday, 'curry', 4);
    const rice = plan.addDish(monday, 'rice', 4);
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
    // And a recipe added now goes after it
    plan.addDish(monday, 'salad', 2);
    expect(names()).toEqual(['chips', 'salad']);
  });

  it('gives every meal its own record, so two devices adding to a day both keep theirs', () => {
    const records = TestBed.inject(LocalRecords);
    const curry = plan.addDish(monday, 'curry', 4);
    expect(records.collection('meal').entries()).toEqual([]);
    // As it arrives from a phone that hadn't seen the curry
    records
      .collection('dish')
      .put(`${monday}|dinner|other`, { ...plan.dish(curry), id: undefined, recipeId: 'soup' });
    expect(names().sort()).toEqual(['curry', 'soup']);
  });

  it('counts every recipe in the week, for the shopping list', () => {
    plan.addDish(monday, 'curry', 4);
    plan.addDish(monday, 'rice', 4);
    plan.addDish(plan.days()[1], 'soup', 2);
    expect(plan.mealsForWeek().map((d) => d.recipeId)).toEqual(['curry', 'rice', 'soup']);
  });

  it('takes a deleted recipe out of every day, and puts it back where it was', () => {
    const [, tuesday] = plan.days();
    plan.addDish(monday, 'curry', 4);
    plan.addDish(monday, 'rice', 4);
    plan.addDish(tuesday, 'rice', 1);
    const removed = plan.removeRecipe('rice');
    expect(removed).toHaveLength(2);
    expect(names()).toEqual(['curry']);
    expect(plan.dishes(tuesday)).toEqual([]);

    plan.restore(removed);
    expect(names()).toEqual(['curry', 'rice']);
    expect(plan.dishes(tuesday).map((d) => d.recipeId)).toEqual(['rice']);
  });

  it("copies last week's meals into this week's empty days", () => {
    const [lastMonday, lastTuesday] = plan.days();
    plan.setOnList([plan.addDish(lastMonday, 'curry', 4)], true);
    plan.addDish(lastMonday, 'rice', 4);
    plan.addDish(lastTuesday, 'soup', 2);
    plan.nextWeek();
    const tuesday = plan.days()[1];
    monday = plan.days()[0];
    plan.addDish(tuesday, 'salad', 1);

    plan.copyPreviousWeek();
    expect(names()).toEqual(['curry', 'rice']);
    // Off the shopping list, as a newly planned recipe is
    expect(plan.dishes(monday).map((d) => d.onList)).toEqual([false, false]);
    expect(plan.dishes(tuesday).map((d) => d.recipeId)).toEqual(['salad']);
    // Copying again changes nothing
    plan.copyPreviousWeek();
    expect(names()).toEqual(['curry', 'rice']);
  });

  it('shows meals planned as breakfast, lunch and dinner in that order, before new ones', () => {
    const records = TestBed.inject(LocalRecords);
    const old = (meal: string, recipeId: string) => ({ date: monday, meal, recipeId, servings: 3 });
    records.collection('meal').put(`${monday}|dinner`, old('dinner', 'curry'));
    records
      .collection('dish')
      .put(`${monday}|dinner|side`, { ...old('dinner', 'rice'), addedAt: 1 });
    records.collection('meal').put(`${monday}|lunch`, old('lunch', 'soup'));
    records.collection('meal').put(`${monday}|breakfast`, old('breakfast', 'porridge'));
    plan.addDish(monday, 'cake', 8);
    expect(names()).toEqual(['porridge', 'soup', 'curry', 'rice', 'cake']);

    // And they can still be changed and removed
    plan.setServings(`${monday}|lunch`, 5);
    expect(plan.dish(`${monday}|lunch`)?.servings).toBe(5);
    plan.removeDish(`${monday}|breakfast`);
    expect(names()).toEqual(['soup', 'curry', 'rice', 'cake']);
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
