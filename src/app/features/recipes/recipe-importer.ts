import { Service, inject } from '@angular/core';
import { ImportedRecipe, readRecipe } from '../../core/recipe-schema';
import { ServerCallFailed, ServerFunctions } from '../../shared/server-functions';

/** Fetches a recipe page through api/import-recipe.ts and reads the recipe from it. */
@Service()
export class RecipeImporter {
  private readonly server = inject(ServerFunctions);

  async import(url: string): Promise<ImportedRecipe> {
    const body = (await this.server.post('/api/import-recipe', { url })) as {
      url?: unknown;
      data?: unknown;
    };
    if (!Array.isArray(body.data)) throw new ServerCallFailed('unavailable');
    const recipe = readRecipe(body.data, typeof body.url === 'string' ? body.url : url);
    if (!recipe) throw new ServerCallFailed('no-recipe');
    return recipe;
  }
}
