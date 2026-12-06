import { readTidiedRecipe } from './tidied-recipe';

describe('readTidiedRecipe', () => {
  it('keeps what fits the format and drops the rest', () => {
    expect(
      readTidiedRecipe({
        name: ' Toast ',
        servings: 0,
        ingredients: [
          { quantity: -1, unit: 'handful', name: 'bread', aisle: 'bakery' },
          { quantity: 1, unit: 'g', name: '  ', aisle: 'pantry' },
          { quantity: 1, unit: 'tbsp', name: 'butter', aisle: 'nowhere' },
          { quantity: 2, unit: null, name: 'onion', aisle: 'other' },
        ],
        steps: ['Toast it.', ' ', 42],
      }),
    ).toEqual({
      name: 'Toast',
      servings: null,
      ingredients: [
        { quantity: null, unit: null, name: 'bread', aisle: 'bakery' },
        { quantity: 1, unit: 'tbsp', name: 'butter', aisle: 'dairy-eggs' },
        { quantity: 2, unit: null, name: 'onion', aisle: 'produce' },
      ],
      steps: ['Toast it.'],
      source: '',
    });
  });

  it('gives nothing when there is no name or ingredient', () => {
    expect(readTidiedRecipe({ name: ' ', ingredients: [], steps: ['Stir.'] })).toBeNull();
    expect(readTidiedRecipe('Toast')).toBeNull();
  });
});
