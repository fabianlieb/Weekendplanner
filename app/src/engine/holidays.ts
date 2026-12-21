// Swiss public holidays and long weekends. The planner works on Saturday and Sunday; the Friday
// before and the Monday after belong to the weekend on a public holiday, or when the user says so.
// Only the holidays of (nearly) all cantons; the others (e.g. 1 May, All Saints) differ by canton.

import type { DayKey, IsoDate, TimeBudget, WeekendInput } from './types';
import { addDays } from './util';

const FIXED: Record<string, string> = {
  '01-01': 'Neujahr',
  '08-01': 'Bundesfeier',
  '12-25': 'Weihnachten',
  '12-26': 'Stephanstag',
};

/** Days after Easter Sunday. */
const MOVING: Record<number, string> = { [-2]: 'Karfreitag', 1: 'Ostermontag', 39: 'Auffahrt', 50: 'Pfingstmontag' };

/** Easter Sunday (Gregorian calendar, Gauss / Meeus). */
export function easterSunday(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/** Name of the public holiday on this date, if it is one. */
export function publicHoliday(date: IsoDate): string | undefined {
  const fixed = FIXED[date.slice(5)];
  if (fixed) return fixed;
  const easter = easterSunday(Number(date.slice(0, 4)));
  return Object.entries(MOVING).find(([days]) => addDays(easter, Number(days)) === date)?.[1];
}

/** Order of the days of a long weekend. */
export const DAY_ORDER: readonly DayKey[] = ['fri', 'sat', 'sun', 'mon'];

/** Date of a day of the weekend with this Saturday. */
export function dayDate(sat: IsoDate, day: DayKey): IsoDate {
  return addDays(sat, DAY_ORDER.indexOf(day) - 1);
}

/**
 * Time budget of all four days. Friday and Monday: the user's choice for this weekend, else a full
 * day on a public holiday, else free (= not planned).
 */
export function fullBudget(budget: WeekendInput['budget'], sat: IsoDate): Record<DayKey, TimeBudget> {
  const extra = (d: 'fri' | 'mon'): TimeBudget => budget[d] ?? (publicHoliday(dayDate(sat, d)) ? 'full' : 'free');
  return { fri: extra('fri'), sat: budget.sat, sun: budget.sun, mon: extra('mon') };
}

/** The choice for Friday and Monday belongs to one weekend only: removed for the next one. */
export function withoutExtraDays(input: WeekendInput): WeekendInput {
  return { ...input, budget: { sat: input.budget.sat, sun: input.budget.sun } };
}

/** The days of a weekend (key = its Saturday) that are still ahead on `today`. */
export function weekendDays(sat: IsoDate, today: IsoDate, budget: WeekendInput['budget'] = { sat: 'full', sun: 'full' }): Partial<Record<DayKey, IsoDate>> {
  const b = fullBudget(budget, sat);
  const out: Partial<Record<DayKey, IsoDate>> = {};
  for (const d of DAY_ORDER) {
    const date = dayDate(sat, d);
    if (date >= today && (d === 'sat' || d === 'sun' || b[d] !== 'free')) out[d] = date;
  }
  return out;
}

/** Last day of the weekend: Sunday, or Monday on a long weekend. */
export function lastWeekendDay(sat: IsoDate, budget?: WeekendInput['budget']): IsoDate {
  return weekendDays(sat, sat, budget).mon ?? dayDate(sat, 'sun');
}
