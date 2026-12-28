import { TestBed } from '@angular/core/testing';
import { fakeDevice } from '../testing/fake-sync-server';
import { LocalRecords } from './local-records';
import { MealPlanStore } from './meal-plan-store';
import { RecipeStore } from './recipe-store';
import { ShoppingListService } from './shopping-list.service';
import { SyncRecord } from './synced-collection';

describe('SyncedCollection', () => {
  const clock = { now: 1000 };
  const recipes = () => fakeDevice(clock)[0];

  it('dates each change after the one it replaces, even with a clock behind', () => {
    const c = recipes();
    c.merge([{ id: 'r1', updatedAt: 5000, deletedAt: null, data: { name: 'A' } }]);
    c.put('r1', { name: 'B' });
    expect(c.pendingRecords()[0].updatedAt).toBe(5001);
  });

  it('keeps a deletion, so it can be sent', () => {
    const c = recipes();
    c.put('r1', { name: 'A' });
    c.remove('r1');
    expect(c.get('r1')).toBeUndefined();
    expect(c.pendingRecords()[0].deletedAt).not.toBeNull();
  });

  it('lets a deletion win a tie', () => {
    const c = recipes();
    const at = 2000;
    c.merge([{ id: 'r1', updatedAt: at, deletedAt: null, data: { name: 'A' } }]);
    c.merge([{ id: 'r1', updatedAt: at, deletedAt: at, data: null }]);
    expect(c.get('r1')).toBeUndefined();
  });

  it('stays pending when changed again while being sent', () => {
    const c = recipes();
    c.put('r1', { name: 'A' });
    const sent: SyncRecord[] = c.pendingRecords();
    c.put('r1', { name: 'B' });
    c.markSent(sent);
    expect(c.pendingRecords().map((r) => r.data)).toEqual([{ name: 'B' }]);
  });
});

describe('data saved before sync', () => {
  const PREFIX = 'meal-planner:v1:';

  it('moves recipes, the plan, ticks and extras into records, ready to sync', () => {
    localStorage.setItem(
      PREFIX + 'recipes',
      JSON.stringify([{ id: 'r1', name: 'Soup', servings: 2, steps: [], ingredients: [] }]),
    );
    localStorage.setItem(
      PREFIX + 'plan',
      JSON.stringify([{ date: '2026-12-07', meal: 'lunch', recipeId: 'r1', servings: 2 }]),
    );
    localStorage.setItem(PREFIX + 'checked', JSON.stringify({ '2026-12-07': ['milk|none'] }));
    localStorage.setItem(
      PREFIX + 'manual-items',
      JSON.stringify([{ id: 'manual|1', weekStart: '2026-12-07', name: 'Milk', aisle: 'other' }]),
    );

    expect(TestBed.inject(RecipeStore).byId('r1')?.name).toBe('Soup');
    expect(TestBed.inject(MealPlanStore).dishes('2026-12-07', 'lunch')[0]?.recipeId).toBe('r1');
    TestBed.inject(ShoppingListService);
    const pending = TestBed.inject(LocalRecords)
      .all()
      .map((c) => c.pendingRecords().length);
    // recipe, meal, tick, extra; nothing was saved for aisles, notes, dishes or todos before sync
    expect(pending).toEqual([1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(localStorage.getItem(PREFIX + 'recipes')).toBeNull();
    expect(localStorage.getItem(PREFIX + 'checked')).toBeNull();
  });
});

describe('where sync has got to', () => {
  it('starts again from the beginning once this version knows more kinds of record', () => {
    const local = () => TestBed.inject(LocalRecords);
    localStorage.setItem('meal-planner:v1:sync-seq', JSON.stringify({ home: 42 }));
    localStorage.setItem(
      'meal-planner:v1:sync-kinds',
      JSON.stringify({
        home: 'aisle,bill,bill-email,bill-payment,bill-setting,category,dish,extra,meal,note,person,place,recipe,tick,todo,visit',
      }),
    );
    expect(local().seqFor('home', true)).toBe(42);
    // No longer an adult, or newly one: the server sends a different set of records
    expect(local().seqFor('home', false)).toBe(0);

    // Saved by a version of the app that didn't know about remembered aisles, notes or dishes, so skipped them
    TestBed.resetTestingModule();
    localStorage.setItem(
      'meal-planner:v1:sync-kinds',
      JSON.stringify({ home: 'extra,meal,recipe,tick' }),
    );
    expect(local().seqFor('home', true)).toBe(0);

    local().setSeq('home', 50, true);
    expect(local().seqFor('home', true)).toBe(50);
    expect(local().seqFor('another', true)).toBe(0);

    local().setSeq('home', 60, false);
    expect(local().seqFor('home', false)).toBe(60);
    expect(local().seqFor('home', true)).toBe(0);
  });
});
