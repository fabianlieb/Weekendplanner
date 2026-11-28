import { describe, expect, it } from 'vitest';
import { day, SUNNY, type HourParams } from './__fixtures__/scenario';
import { snowQuality } from './snowQuality';
import type { AstroDay, CandidateWeather, HourWeather, PointDayWeather } from './types';

const D = '2027-03-20';
const astro: AstroDay = {
  sunrise: 6 * 60 + 15,
  sunset: 18 * 60 + 30,
  goldenMorning: { start: 375, end: 420 },
  goldenEvening: { start: 1065, end: 1110 },
  blueMorning: { start: 345, end: 365 },
  blueEvening: { start: 1120, end: 1140 },
  moonIllumination: 0.5,
};
/** A day whose temperature follows `temp(hour)`, otherwise like `base`. */
const shaped = (base: HourParams, temp: (h: number) => number, newSnow = 0, cloud?: (h: number) => number): PointDayWeather => {
  const d = day(D, base, newSnow);
  return { ...d, hours: d.hours.map((h): HourWeather => ({ ...h, temperature: temp(h.hour), ...(cloud ? { cloudCover: cloud(h.hour) } : {}) })) };
};
const weather = (summit: PointDayWeather, valley: PointDayWeather): CandidateWeather => ({ summit: { [D]: summit }, valley: { [D]: valley } });
const tour = { start: 8 * 60, end: 14 * 60 };

describe('Schneequalität', () => {
  it('fresh snow, cold and calm: powder; with strong wind: wind-packed', () => {
    const cold = weather(day(D, { ...SUNNY, temperature: -8 }, 25), day(D, { ...SUNNY, temperature: -3 }, 20));
    expect(snowQuality({ weather: cold, date: D, astro, window: tour })).toMatchObject({ kind: 'powder', bonus: 5 });
    const windy = weather(day(D, { ...SUNNY, temperature: -8, windGusts: 70 }, 25), day(D, SUNNY, 20));
    expect(snowQuality({ weather: windy, date: D, astro, window: tour })?.kind).toBe('wind');
  });

  it('clear frosty night and a warm sunny day: Sulz with its window, and advice for the descent', () => {
    // mid elevation: −4 °C at night, 0 °C at 09:00, +8 °C at 14:00
    const temp = (h: number) => (h <= 6 ? -6 : -6 + (h - 6) * 2.5);
    const spring = weather(shaped(SUNNY, (h) => temp(h) - 2), shaped(SUNNY, (h) => temp(h) + 2));
    const q = snowQuality({ weather: spring, date: D, astro, window: tour, descentAt: 9 * 60 });
    expect(q?.kind).toBe('corn');
    expect(q?.window?.start).toBeGreaterThanOrEqual(9 * 60);
    expect(q?.window!.end).toBeGreaterThan(q!.window!.start);
    expect(q?.text).toMatch(/^Sulz wahrscheinlich: Abfahrt ideal etwa \d\d:\d\d–\d\d:\d\d – eher später abfahren$/);
    expect(snowQuality({ weather: spring, date: D, astro, window: tour, descentAt: q!.window!.start + 30 })?.text).not.toMatch(/eher/);
  });

  it('no refreeze (mild cloudy night): wet snow; cold dull day: crust', () => {
    const mild = weather(shaped(SUNNY, () => 4, 0, () => 90), shaped(SUNNY, () => 8, 0, () => 90));
    expect(snowQuality({ weather: mild, date: D, astro, window: tour })).toMatchObject({ kind: 'wet', bonus: -6 });
    const cold = weather(shaped({ ...SUNNY, sunshineMinutes: 0, cloudCover: 100 }, () => -8, 0, () => 100), shaped({ ...SUNNY, sunshineMinutes: 0 }, () => -4, 0, () => 100));
    expect(snowQuality({ weather: cold, date: D, astro, window: tour })?.kind).toBe('crust');
  });

  it('Sulz only with the spring sun: the same day in November is crust', () => {
    const temp = (h: number) => (h <= 6 ? -6 : -6 + (h - 6) * 2.5);
    const nov = '2026-11-29';
    const shift = (d: PointDayWeather): PointDayWeather => ({ ...d, date: nov });
    const w = { summit: { [nov]: shift(shaped(SUNNY, (h) => temp(h) - 2)) }, valley: { [nov]: shift(shaped(SUNNY, (h) => temp(h) + 2)) } };
    expect(snowQuality({ weather: w, date: nov, astro, window: tour })?.kind).toBe('crust');
  });

  it('a few cm of new snow or missing data: no statement', () => {
    const some = weather(day(D, SUNNY, 7), day(D, SUNNY, 7));
    expect(snowQuality({ weather: some, date: D, astro, window: tour })).toBeUndefined();
    expect(snowQuality({ weather: { summit: {}, valley: {} }, date: D, astro, window: tour })).toBeUndefined();
  });
});
