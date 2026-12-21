import { describe, expect, it } from 'vitest';
import { suggest } from './suggest';
import { context } from './__fixtures__/scenario';
import { easterSunday, fullBudget, lastWeekendDay, publicHoliday, weekendDays, withoutExtraDays } from './holidays';

const full = { sat: 'full', sun: 'full' } as const;

describe('public holidays', () => {
  it('knows Easter', () => {
    expect(easterSunday(2024)).toBe('2024-03-31');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2030)).toBe('2030-04-21');
  });

  it('fixed and moving holidays', () => {
    expect(publicHoliday('2026-12-25')).toBe('Weihnachten');
    expect(publicHoliday('2027-01-01')).toBe('Neujahr');
    expect(publicHoliday('2027-03-26')).toBe('Karfreitag');
    expect(publicHoliday('2027-03-29')).toBe('Ostermontag');
    expect(publicHoliday('2027-05-06')).toBe('Auffahrt');
    expect(publicHoliday('2027-05-17')).toBe('Pfingstmontag');
    expect(publicHoliday('2026-12-24')).toBeUndefined();
    expect(publicHoliday('2026-12-18')).toBeUndefined();
  });
});

describe('days of a weekend', () => {
  it('an ordinary weekend has two days', () => {
    expect(weekendDays('2026-12-19', '2026-12-17')).toEqual({ sat: '2026-12-19', sun: '2026-12-20' });
    expect(weekendDays('2026-12-19', '2026-12-20')).toEqual({ sun: '2026-12-20' });
    expect(lastWeekendDay('2026-12-19')).toBe('2026-12-20');
  });

  it('Christmas and New Year on a Friday belong to the weekend', () => {
    expect(weekendDays('2026-12-26', '2026-12-22')).toEqual({ fri: '2026-12-25', sat: '2026-12-26', sun: '2026-12-27' });
    expect(weekendDays('2027-01-02', '2027-01-01')).toEqual({ fri: '2027-01-01', sat: '2027-01-02', sun: '2027-01-03' });
    expect(weekendDays('2026-12-26', '2026-12-26').fri).toBeUndefined();
  });

  it('Easter has four days and ends on Monday', () => {
    expect(Object.keys(weekendDays('2027-03-27', '2027-03-25'))).toEqual(['fri', 'sat', 'sun', 'mon']);
    expect(lastWeekendDay('2027-03-27')).toBe('2027-03-29');
  });

  it("the user's choice wins: a holiday can be free, an ordinary Monday planned", () => {
    expect(weekendDays('2026-12-26', '2026-12-22', { ...full, fri: 'free' }).fri).toBeUndefined();
    expect(weekendDays('2026-12-19', '2026-12-17', { ...full, mon: 'half' }).mon).toBe('2026-12-21');
    expect(fullBudget(full, '2026-12-26')).toEqual({ fri: 'full', sat: 'full', sun: 'full', mon: 'free' });
    expect(withoutExtraDays({ ...context().input, budget: { ...full, mon: 'half' } }).budget).toEqual(full);
  });

  it('the engine suggests a place on a holiday Friday, and none on a day without a budget', () => {
    const ctx = context();
    const sat = ctx.weekend?.sat ?? '2026-12-05';
    const onFriday = { ...ctx, weekend: { fri: sat }, input: { ...ctx.input, budget: { ...ctx.input.budget, fri: 'full' as const } } };
    const s = suggest(onFriday).suggestions;
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => x.day === 'fri')).toBe(true);
    expect(suggest({ ...onFriday, input: ctx.input }).suggestions).toHaveLength(0);
  });
});
