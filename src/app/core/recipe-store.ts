import { Service, computed, inject } from '@angular/core';
import { Recipe } from './models';
import { StorageService } from './storage.service';

@Service()
export class RecipeStore {
  private readonly state = inject(StorageService).persisted<Recipe[]>('recipes', []);

  readonly recipes = computed(() =>
    [...this.state.value()].sort((a, b) => a.name.localeCompare(b.name)),
  );

  private readonly byIdMap = computed(() => new Map(this.state.value().map((r) => [r.id, r])));

  byId(id: string): Recipe | undefined {
    return this.byIdMap().get(id);
  }

  add(draft: Omit<Recipe, 'id'>): Recipe {
    const recipe: Recipe = { ...draft, id: crypto.randomUUID() };
    this.state.update((all) => [...all, recipe]);
    return recipe;
  }

  update(recipe: Recipe): void {
    this.state.update((all) => all.map((r) => (r.id === recipe.id ? recipe : r)));
  }

  remove(id: string): void {
    this.state.update((all) => all.filter((r) => r.id !== id));
  }
}
