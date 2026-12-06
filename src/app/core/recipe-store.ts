import { Service, computed, inject } from '@angular/core';
import { LocalRecords } from './local-records';
import { Recipe } from './models';
import { StorageService } from './storage.service';

@Service()
export class RecipeStore {
  private readonly records = inject(LocalRecords).collection<Recipe>('recipe');

  readonly recipes = computed(() =>
    [...this.records.items()].sort((a, b) => a.name.localeCompare(b.name)),
  );

  constructor() {
    // Recipes saved before sync, as one list
    const legacy = inject(StorageService).takeLegacy<Recipe[]>('recipes');
    if (legacy?.length) this.records.apply(legacy.map((r) => ({ id: r.id, data: r })));
  }

  byId(id: string): Recipe | undefined {
    return this.records.get(id);
  }

  add(draft: Omit<Recipe, 'id'>): Recipe {
    const recipe: Recipe = { ...draft, id: crypto.randomUUID() };
    this.records.put(recipe.id, recipe);
    return recipe;
  }

  update(recipe: Recipe): void {
    this.records.put(recipe.id, recipe);
  }

  remove(id: string): void {
    this.records.remove(id);
  }
}
