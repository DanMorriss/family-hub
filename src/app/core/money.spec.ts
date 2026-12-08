import { formatChange, formatChangeOf, parsePounds } from './money';

describe('money', () => {
  it('reads pounds as typed', () => {
    expect(parsePounds('£1,084.50')).toBe(108450);
    expect(parsePounds('lots')).toBeNull();
  });

  it('gives a change its sign', () => {
    expect(formatChange(420)).toBe('+£4.20');
    expect(formatChange(-100)).toBe('−£1.00');
  });

  it('gives a change as a share of what it was, unless that was nothing', () => {
    expect(formatChangeOf(11200, 54000)).toBe('+£112.00 (+21%)');
    expect(formatChangeOf(-2700, 54000)).toBe('−£27.00 (−5%)');
    expect(formatChangeOf(5000, 0)).toBe('+£50.00');
  });
});
