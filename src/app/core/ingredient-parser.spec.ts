import { guessAisle } from './aisle-guess';
import { parseIngredientLine, parseIngredientList } from './ingredient-parser';

describe('parseIngredientLine', () => {
  const cases: [string, number | null, string | null, string][] = [
    ['500g beef mince', 500, 'g', 'beef mince'],
    ['1.5kg potatoes, peeled', 1.5, 'kg', 'potatoes, peeled'],
    ['2 onions, finely chopped', 2, null, 'onions, finely chopped'],
    ['2 large onions', 2, null, 'large onions'],
    ['1 tbsp olive oil', 1, 'tbsp', 'olive oil'],
    ['2 Tablespoons olive oil', 2, 'tbsp', 'olive oil'],
    ['1½ tsp smoked paprika', 1.5, 'tsp', 'smoked paprika'],
    ['1 ½ tsp smoked paprika', 1.5, 'tsp', 'smoked paprika'],
    ['1 1/2 cups plain flour', 1.5, 'cup', 'plain flour'],
    ['½ lemon, juiced', 0.5, null, 'lemon, juiced'],
    ['¼ tsp salt', 0.25, 'tsp', 'salt'],
    ['3-4 garlic cloves, crushed', 4, 'clove', 'garlic, crushed'],
    ['3 to 4 cloves of garlic', 4, 'clove', 'garlic'],
    ['2 x 400g tins chopped tomatoes', 2, 'tin', 'chopped tomatoes'],
    ['2 x 200g chicken breasts', 2, null, 'chicken breasts (200g)'],
    ['1 tin (400g) chickpeas, drained', 1, 'tin', 'chickpeas, drained (400g)'],
    ['400ml can coconut milk', 400, 'ml', 'coconut milk (can)'],
    ['a pinch of salt', 1, 'pinch', 'salt'],
    ['an onion', 1, null, 'onion'],
    ['A handful of basil leaves', null, null, 'basil leaves (1 handful)'],
    ['knob of butter', null, null, 'knob of butter'],
    ['8oz cheddar, grated', 226.8, 'g', 'cheddar, grated'],
    ['1 lb pork sausages', 453.6, 'g', 'pork sausages'],
    ['1 pint milk', 568, 'ml', 'milk'],
    ['250 ml vegetable stock', 250, 'ml', 'vegetable stock'],
    ['1 l water', 1, 'l', 'water'],
    ['1 bunch spring onions', 1, 'bunch', 'spring onions'],
    ['Salt and pepper, to taste', null, null, 'Salt and pepper, to taste'],
    ['- 100g butter', 100, 'g', 'butter'],
    ['• 2 eggs', 2, null, 'eggs'],
    ['3 eggs', 3, null, 'eggs'],
    ['600g/ 1.2lb chicken thigh', 600, 'g', 'chicken thigh'],
    ['1 cup / 250ml milk', 1, 'cup', 'milk'],
    ['2 T sugar', 2, 'tbsp', 'sugar'],
    ['2 t baking powder', 2, 'tsp', 'baking powder'],
  ];

  it.each(cases)('reads "%s"', (line, quantity, unit, name) => {
    const parsed = parseIngredientLine(line)!;
    expect(parsed.quantity === null ? null : parsed.quantity).toBe(quantity);
    expect(parsed.unit).toBe(unit);
    expect(parsed.name).toBe(name);
  });

  it('skips headings and blank lines', () => {
    expect(parseIngredientLine('For the sauce:')).toBeNull();
    expect(parseIngredientLine('   ')).toBeNull();
  });
});

describe('parseIngredientList', () => {
  it('reads each line of a pasted list, skipping headings', () => {
    const list = parseIngredientList(
      'For the base:\n200g plain flour\n\n1 tsp salt\r\nFor the topping:\n2 x 400g tins chopped tomatoes',
    );
    expect(list.map((i) => i.name)).toEqual(['plain flour', 'salt', 'chopped tomatoes']);
  });
});

describe('guessAisle', () => {
  const cases: [string, string][] = [
    ['red onions, diced', 'produce'],
    ['garlic', 'produce'],
    ['chopped tomatoes', 'pantry'],
    ['cherry tomatoes', 'produce'],
    ['chicken breasts', 'meat-fish'],
    ['chicken stock', 'pantry'],
    ['frozen peas', 'frozen'],
    ['peas', 'produce'],
    ['peanuts', 'pantry'],
    ['red pepper', 'produce'],
    ['black pepper', 'pantry'],
    ['green beans', 'produce'],
    ['kidney beans', 'pantry'],
    ['cheddar', 'dairy-eggs'],
    ['eggs', 'dairy-eggs'],
    ['coconut milk', 'pantry'],
    ['milk', 'dairy-eggs'],
    ['sourdough bread', 'bakery'],
    ['red wine', 'drinks'],
    ['bin bags', 'other'],
  ];

  it.each(cases)('puts "%s" in %s', (name, aisle) => {
    expect(guessAisle(name)).toBe(aisle);
  });

  it('puts anything in tins in the cupboard', () => {
    expect(guessAisle('tomatoes', 'tin')).toBe('pantry');
  });
});
