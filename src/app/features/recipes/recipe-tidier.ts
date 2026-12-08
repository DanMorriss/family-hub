import { Service, inject } from '@angular/core';
import { ImportedRecipe } from '../../core/recipe-schema';
import { readTidiedRecipe } from '../../core/tidied-recipe';
import { PreparedPhoto } from './recipe-photo';
import { ServerCallFailed, ServerFunctions } from '../../shared/server-functions';

/** Has Claude read a pasted recipe, or a photo of one (api/tidy-recipe.ts), for the form. */
@Service()
export class RecipeTidier {
  private readonly server = inject(ServerFunctions);

  async tidy(input: { text: string } | { image: PreparedPhoto }): Promise<ImportedRecipe> {
    const body = (await this.server.post('/api/tidy-recipe', input)) as { recipe?: unknown };
    const recipe = readTidiedRecipe(body.recipe);
    if (!recipe) throw new ServerCallFailed('no-recipe');
    return recipe;
  }
}
