import { TestBed } from '@angular/core/testing';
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
    plan.setMeal(monday, 'dinner', pasta.id, 2);
    plan.setMeal(tuesday, 'dinner', pasta.id, 4);
    plan.setMeal('2000-01-01', 'dinner', pasta.id, 2); // another week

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

  it('forgets planned meals of a deleted recipe', () => {
    const soup = recipes.add({
      name: 'Soup',
      servings: 1,
      steps: [],
      ingredients: [{ name: 'leek', quantity: 1, unit: null, aisle: 'produce' }],
    });
    plan.setMeal(plan.days()[0], 'lunch', soup.id, 1);
    recipes.remove(soup.id);
    plan.removeRecipe(soup.id);
    expect(list.items()).toEqual([]);
  });
});
