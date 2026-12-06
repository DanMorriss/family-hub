import {
  Contribution,
  aggregateIngredients,
  formatQuantity,
  normalizeName,
} from './ingredient-utils';
import { Ingredient } from './models';

const ing = (
  name: string,
  quantity: number | null,
  unit: Ingredient['unit'] = null,
): Ingredient => ({
  name,
  quantity,
  unit,
  aisle: 'other',
});
const from = (source: string, scale: number, ...ingredients: Ingredient[]): Contribution[] =>
  ingredients.map((ingredient) => ({ ingredient, scale, source }));

describe('normalizeName', () => {
  it('ignores case, plurals, prep words and notes', () => {
    expect(normalizeName('Red Onions, diced')).toBe('red onion');
    expect(normalizeName('finely chopped red onion (about 1)')).toBe('red onion');
    expect(normalizeName('Tomatoes')).toBe('tomato');
    expect(normalizeName('berries')).toBe('berry');
    expect(normalizeName('bay leaves')).toBe('bay leaf');
    expect(normalizeName('couscous')).toBe('couscous');
  });
});

describe('aggregateIngredients', () => {
  it('sums plain counts across recipes and prefers the plural name', () => {
    const [item] = aggregateIngredients([
      ...from('Chilli', 1, ing('onion', 1)),
      ...from('Curry', 1, ing('Onions, sliced', 2)),
    ]);
    expect(item.name).toBe('Onions');
    expect(item.quantity).toBe(3);
    expect(item.unit).toBeNull();
    expect(item.sources).toEqual(['Chilli', 'Curry']);
  });

  it('converts compatible units and switches to kg past 1000 g', () => {
    const [item] = aggregateIngredients([
      ...from('A', 1, ing('flour', 800, 'g')),
      ...from('B', 1, ing('flour', 0.5, 'kg')),
    ]);
    expect(item.quantity).toBe(1.3);
    expect(item.unit).toBe('kg');
  });

  it('keeps the original unit when every recipe used it', () => {
    const [item] = aggregateIngredients([
      ...from('A', 1, ing('olive oil', 1, 'tbsp')),
      ...from('B', 1, ing('olive oil', 2, 'tbsp')),
    ]);
    expect(item.quantity).toBe(3);
    expect(item.unit).toBe('tbsp');
  });

  it('turns 1000 g or more into kg even when every recipe used g', () => {
    const [item] = aggregateIngredients([
      ...from('A', 1, ing('beef mince', 500, 'g')),
      ...from('B', 1, ing('beef mince', 500, 'g')),
    ]);
    expect(item.quantity).toBe(1);
    expect(item.unit).toBe('kg');
  });

  it('keeps weight and volume as separate lines', () => {
    const items = aggregateIngredients([
      ...from('A', 1, ing('sugar', 100, 'g')),
      ...from('B', 1, ing('sugar', 1, 'cup')),
    ]);
    expect(items).toHaveLength(2);
  });

  it('scales by planned servings', () => {
    const [item] = aggregateIngredients(from('A', 2, ing('rice', 150, 'g')));
    expect(item.quantity).toBe(300);
  });

  it('drops "to taste" lines when a measured amount exists', () => {
    const items = aggregateIngredients([
      ...from('A', 1, ing('salt', null)),
      ...from('B', 1, ing('salt', 1, 'tsp')),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(1);
    expect(items[0].sources).toEqual(['B', 'A']);
  });

  it('keeps a "to taste" line when nothing else needs it', () => {
    const [item] = aggregateIngredients(from('A', 1, ing('black pepper', null)));
    expect(item.quantity).toBeNull();
  });

  it('skips blank ingredient names', () => {
    expect(aggregateIngredients(from('A', 1, ing('  ', 1)))).toEqual([]);
  });
});

describe('formatQuantity', () => {
  it('formats amounts with units', () => {
    expect(formatQuantity(200, 'g')).toBe('200 g');
    expect(formatQuantity(2, 'clove')).toBe('2 cloves');
    expect(formatQuantity(1, 'tin')).toBe('1 tin');
    expect(formatQuantity(1.333333, null)).toBe('1.33');
    expect(formatQuantity(null, null)).toBe('');
  });
});
