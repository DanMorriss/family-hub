import { addDays, startOfWeek, weekDates } from './date-utils';

describe('date utils', () => {
  it('starts the week on Monday', () => {
    expect(startOfWeek(new Date(2026, 11, 6))).toBe('2026-11-30'); // Sunday
    expect(startOfWeek(new Date(2026, 11, 7))).toBe('2026-12-07'); // Monday
    expect(startOfWeek(new Date(2026, 11, 9))).toBe('2026-12-07'); // Wednesday
  });

  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });
});
