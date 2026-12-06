import { readRecipe } from './recipe-schema';

const SOURCE = 'https://food.example/dal';

describe('readRecipe', () => {
  it('reads a plain Recipe block', () => {
    const recipe = readRecipe(
      [
        {
          '@context': 'https://schema.org',
          '@type': 'Recipe',
          name: 'Red lentil dal',
          recipeYield: 4,
          recipeIngredient: ['250g red lentils', '1 onion, chopped', '2 tsp ground cumin'],
          recipeInstructions: [
            { '@type': 'HowToStep', text: 'Rinse the lentils.' },
            { '@type': 'HowToStep', text: 'Simmer for 20 minutes.' },
          ],
        },
      ],
      SOURCE,
    )!;
    expect(recipe.name).toBe('Red lentil dal');
    expect(recipe.servings).toBe(4);
    expect(recipe.ingredients.map((i) => [i.quantity, i.unit, i.name, i.aisle])).toEqual([
      [250, 'g', 'red lentils', 'pantry'],
      [1, null, 'onion, chopped', 'produce'],
      [2, 'tsp', 'ground cumin', 'pantry'],
    ]);
    expect(recipe.steps).toEqual(['Rinse the lentils.', 'Simmer for 20 minutes.']);
    expect(recipe.source).toBe(SOURCE);
  });

  it('finds the Recipe in a @graph, with sections, entities and HTML', () => {
    const recipe = readRecipe(
      [
        {
          '@graph': [
            { '@type': 'WebSite', name: 'Food site' },
            {
              '@type': ['Recipe', 'NewsArticle'],
              name: 'Mac &amp; cheese',
              recipeYield: ['6', '6 people'],
              recipeIngredient: ['300g <strong>macaroni</strong>', '600ml milk'],
              recipeInstructions: [
                {
                  '@type': 'HowToSection',
                  name: 'Sauce',
                  itemListElement: [{ '@type': 'HowToStep', text: 'Melt the butter.' }],
                },
                {
                  '@type': 'HowToSection',
                  name: 'To finish:',
                  itemListElement: [{ '@type': 'HowToStep', text: 'Bake &amp; serve.' }],
                },
              ],
            },
          ],
        },
      ],
      SOURCE,
    )!;
    expect(recipe.name).toBe('Mac & cheese');
    expect(recipe.servings).toBe(6);
    expect(recipe.ingredients.map((i) => i.name)).toEqual(['macaroni', 'milk']);
    expect(recipe.steps).toEqual(['Sauce:', 'Melt the butter.', 'To finish:', 'Bake & serve.']);
  });

  it('reads steps written as one block of text, and "Serves 4" as the yield', () => {
    const recipe = readRecipe(
      [
        {
          '@type': 'Recipe',
          name: 'Toast',
          recipeYield: 'Serves 2',
          recipeIngredient: ['2 slices bread'],
          recipeInstructions: '<p>Toast the bread.</p><p>Butter it.</p>',
        },
      ],
      SOURCE,
    )!;
    expect(recipe.servings).toBe(2);
    expect(recipe.steps).toEqual(['Toast the bread.', 'Butter it.']);
  });

  it('gives null when there is no recipe', () => {
    expect(readRecipe([{ '@type': 'Article', name: 'News' }], SOURCE)).toBeNull();
    expect(readRecipe([{ '@type': 'Recipe' }], SOURCE)).toBeNull();
  });
});
