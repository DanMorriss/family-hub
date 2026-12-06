import { Service, inject } from '@angular/core';
import { ImportedRecipe, readRecipe } from '../../core/recipe-schema';
import { AccountService } from '../../sync/account.service';

/** Where api/import-recipe.ts is served. */
const IMPORT_URL = '/api/import-recipe';

const PROBLEMS = [
  'sign-in',
  'bad-url',
  'not-found',
  'no-recipe',
  'not-a-page',
  'site-refused',
  'too-many-redirects',
  'timeout',
  'offline',
  'unavailable',
] as const;
export type ImportProblem = (typeof PROBLEMS)[number];

export class ImportFailed extends Error {
  constructor(readonly problem: ImportProblem) {
    super(problem);
  }
}

const asProblem = (code: unknown): ImportProblem =>
  PROBLEMS.find((p) => p === code) ?? 'unavailable';

/** Fetches a recipe page through the app's import function and reads the recipe from it. */
@Service()
export class RecipeImporter {
  private readonly account = inject(AccountService);

  async import(url: string): Promise<ImportedRecipe> {
    const token = await this.account.accessToken().catch(() => null);
    if (!token) throw new ImportFailed('sign-in');

    let response: Response;
    try {
      response = await fetch(IMPORT_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ url }),
      });
    } catch {
      throw new ImportFailed('offline');
    }
    const body = (await response.json().catch(() => null)) as {
      error?: unknown;
      url?: unknown;
      data?: unknown;
    } | null;
    if (!response.ok || !Array.isArray(body?.data)) throw new ImportFailed(asProblem(body?.error));

    const recipe = readRecipe(body.data, typeof body.url === 'string' ? body.url : url);
    if (!recipe) throw new ImportFailed('no-recipe');
    return recipe;
  }
}
