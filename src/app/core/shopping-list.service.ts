import { Service, computed, inject } from '@angular/core';
import { Contribution, aggregateIngredients } from './ingredient-utils';
import { MealPlanStore } from './meal-plan-store';
import { AISLES, AISLE_LABELS, Aisle, ManualItem, ShoppingItem } from './models';
import { RecipeStore } from './recipe-store';
import { StorageService } from './storage.service';

@Service()
export class ShoppingListService {
  private readonly plan = inject(MealPlanStore);
  private readonly recipes = inject(RecipeStore);
  private readonly storage = inject(StorageService);

  /** Ticked item ids, per week. */
  private readonly checked = this.storage.persisted<Record<string, string[]>>('checked', {});
  private readonly manual = this.storage.persisted<ManualItem[]>('manual-items', []);

  readonly items = computed<ShoppingItem[]>(() => {
    const week = this.plan.weekStart();
    const ticked = new Set(this.checked.value()[week] ?? []);

    const contributions: Contribution[] = this.plan.mealsForWeek().flatMap((meal) => {
      const recipe = this.recipes.byId(meal.recipeId);
      if (!recipe) return [];
      return recipe.ingredients.map((ingredient) => ({
        ingredient,
        scale: meal.servings / recipe.servings,
        source: recipe.name,
      }));
    });

    const fromRecipes = aggregateIngredients(contributions).map((item) => ({
      ...item,
      checked: ticked.has(item.id),
      manual: false,
    }));
    const extras = this.manual
      .value()
      .filter((m) => m.weekStart === week)
      .map((m) => ({
        id: m.id,
        name: m.name,
        quantity: null,
        unit: null,
        aisle: m.aisle,
        sources: [],
        checked: ticked.has(m.id),
        manual: true,
      }));
    return [...fromRecipes, ...extras];
  });

  readonly groups = computed(() =>
    AISLES.map((aisle) => ({
      aisle,
      label: AISLE_LABELS[aisle],
      items: this.items().filter((i) => i.aisle === aisle),
    })).filter((g) => g.items.length > 0),
  );

  readonly checkedCount = computed(() => this.items().filter((i) => i.checked).length);

  toggle(id: string): void {
    const week = this.plan.weekStart();
    this.checked.update((all) => {
      const current = new Set(all[week] ?? []);
      if (current.has(id)) current.delete(id);
      else current.add(id);
      return { ...all, [week]: [...current] };
    });
  }

  uncheckAll(): void {
    const week = this.plan.weekStart();
    this.checked.update((all) => ({ ...all, [week]: [] }));
  }

  addManual(name: string, aisle: Aisle): void {
    const item: ManualItem = {
      id: `manual|${crypto.randomUUID()}`,
      weekStart: this.plan.weekStart(),
      name: name.trim(),
      aisle,
    };
    this.manual.update((all) => [...all, item]);
  }

  removeManual(id: string): void {
    this.manual.update((all) => all.filter((m) => m.id !== id));
  }
}
