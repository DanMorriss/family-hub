import { TestBed } from '@angular/core/testing';
import { AisleMemory } from './aisle-memory';
import { ItemSuggestions } from './item-suggestions';
import { MealPlanStore } from './meal-plan-store';
import { RecipeStore } from './recipe-store';
import { ShoppingListService } from './shopping-list.service';

describe('ItemSuggestions', () => {
  let list: ShoppingListService;
  let suggestions: ItemSuggestions;
  const names = (text: string) => suggestions.matching(text).map((s) => s.name);
  const item = (name: string) => list.items().find((i) => i.name === name)!;

  beforeEach(() => {
    list = TestBed.inject(ShoppingListService);
    suggestions = TestBed.inject(ItemSuggestions);
  });

  it('suggests what was bought and removed, in the aisle it was in', () => {
    list.addManual('Milk', 'dairy-eggs');
    list.toggle(item('Milk').id);
    list.remove([item('Milk')]);
    expect(list.items()).toEqual([]);
    expect(suggestions.matching('mi')).toEqual([
      { name: 'Milk', text: 'Milk', aisle: 'dairy-eggs', onList: false },
    ]);
    expect(names('')).toEqual([]);
    expect(names('  ')).toEqual([]);
    expect(names('x')).toEqual([]);
  });

  it('gives the aisle an item was moved to since, and says when it is on the list', () => {
    list.addManual('Bin bags', 'other');
    list.moveToAisle(item('Bin bags'), 'household');
    expect(suggestions.matching('bin')).toMatchObject([{ aisle: 'household', onList: true }]);
    list.toggle(item('Bin bags').id);
    expect(suggestions.matching('bin')).toMatchObject([{ onList: false }]);
  });

  it('puts names that start with it first, then the most added, each once', () => {
    list.addManual('Oat milk', 'dairy-eggs');
    list.addManual('Mince', 'meat-fish');
    list.addManual('milk', 'dairy-eggs');
    list.addManual('Milk', 'dairy-eggs');
    expect(names('mi').map((n) => n.toLowerCase())).toEqual(['milk', 'mince', 'oat milk']);
    // Not from the middle of a word
    expect(names('ilk')).toEqual([]);
    for (const n of ['Mints', 'Mixer', 'Miso']) list.addManual(n, 'other');
    expect(names('mi')).toHaveLength(4);
  });

  it('keeps an amount typed first', () => {
    list.addManual('2 tins chopped tomatoes', 'pantry');
    expect(suggestions.matching('3 tins chop')).toMatchObject([
      { name: 'chopped tomatoes', text: '3 tins chopped tomatoes', aisle: 'pantry' },
    ]);
    expect(suggestions.matching('tom')).toMatchObject([{ text: 'chopped tomatoes' }]);
    expect(names('3 ')).toEqual([]);
  });

  it('keeps pints and ounces typed first too, and leaves out those saved in a name', () => {
    list.addManual('2 pints milk', 'dairy-eggs');
    expect(suggestions.matching('3 mi')).toMatchObject([
      { name: 'milk', text: '3 milk', onList: true },
    ]);
    expect(suggestions.matching('4 pints mi')).toMatchObject([{ text: '4 pints milk' }]);
  });

  it("suggests a recipe's ingredients once they have been added, not before", () => {
    const soup = TestBed.inject(RecipeStore).add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [
        { name: 'leeks, sliced', quantity: 2, unit: null, aisle: 'produce' },
        { name: 'salt', quantity: null, unit: null, aisle: 'pantry' },
      ],
    });
    const plan = TestBed.inject(MealPlanStore);
    const id = plan.addDish(plan.today, soup.id, 2);
    expect(names('le')).toEqual([]);
    plan.chooseIngredients(id, ['salt'], 2);
    // Left off the list, so it hasn't been on it
    expect(names('salt')).toEqual([]);
    // An aisle set on the recipe keeps the name as written there
    TestBed.inject(AisleMemory).remember('leeks, sliced', 'produce');
    expect(suggestions.matching('le')).toEqual([
      { name: 'leeks', text: 'leeks', aisle: 'produce', onList: true },
    ]);
    // The recipe itself is on the list as an extra, but isn't something to buy
    list.addRecipe(soup);
    expect(names('soup')).toEqual([]);
  });
});
