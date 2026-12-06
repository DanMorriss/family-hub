import { buyAmount, formatBuyAmount } from './buy-amount';

describe('buyAmount', () => {
  it('rounds plain counts up to the next whole one, keeping what is needed', () => {
    expect(buyAmount(1.5, null)).toEqual({ quantity: 2, needed: 1.5 });
    expect(buyAmount(0.25, null)).toEqual({ quantity: 1, needed: 0.25 });
  });

  it('rounds units sold whole up too', () => {
    expect(buyAmount(4.5, 'clove')).toEqual({ quantity: 5, needed: 4.5 });
    expect(buyAmount(1.33, 'tin')).toEqual({ quantity: 2, needed: 1.33 });
    expect(buyAmount(0.5, 'pack')).toEqual({ quantity: 1, needed: 0.5 });
    expect(buyAmount(1.5, 'bunch')).toEqual({ quantity: 2, needed: 1.5 });
    expect(buyAmount(6.5, 'slice')).toEqual({ quantity: 7, needed: 6.5 });
  });

  it('leaves whole amounts alone, even with a little floating-point error', () => {
    expect(buyAmount(3, null)).toEqual({ quantity: 3, needed: null });
    expect(buyAmount(0.1 * 3 * 10, 'tin')).toEqual({ quantity: 3, needed: null });
    expect(buyAmount(0.333 * 3, null)).toEqual({ quantity: 1, needed: null });
    expect(buyAmount(2.003, 'clove')).toEqual({ quantity: 2, needed: null });
  });

  it('leaves weights, volumes, spoons, cups and pinches as they are', () => {
    expect(buyAmount(250.5, 'g')).toEqual({ quantity: 250.5, needed: null });
    expect(buyAmount(1.5, 'kg')).toEqual({ quantity: 1.5, needed: null });
    expect(buyAmount(1.5, 'l')).toEqual({ quantity: 1.5, needed: null });
    expect(buyAmount(330, 'ml')).toEqual({ quantity: 330, needed: null });
    expect(buyAmount(1.5, 'tbsp')).toEqual({ quantity: 1.5, needed: null });
    expect(buyAmount(0.5, 'tsp')).toEqual({ quantity: 0.5, needed: null });
    expect(buyAmount(1.5, 'cup')).toEqual({ quantity: 1.5, needed: null });
    expect(buyAmount(0.5, 'pinch')).toEqual({ quantity: 0.5, needed: null });
  });

  it('has nothing to round for "to taste"', () => {
    expect(buyAmount(null, null)).toEqual({ quantity: null, needed: null });
  });
});

describe('formatBuyAmount', () => {
  it('says how many to buy, and what is needed when that is less', () => {
    expect(formatBuyAmount(2, null, 1.5)).toBe('2 (1.5 needed)');
    expect(formatBuyAmount(5, 'clove', 4.5)).toBe('5 cloves (4.5 needed)');
    expect(formatBuyAmount(3, null, null)).toBe('3');
    expect(formatBuyAmount(250, 'g', null)).toBe('250 g');
    expect(formatBuyAmount(null, null, null)).toBe('');
  });
});
