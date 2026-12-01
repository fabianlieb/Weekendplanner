import { describe, expect, it } from 'vitest';
import type { ScheduleItem, Suggestion } from '../engine/types';
import { cardDay, cardKind, cardStats, cardTitle, seedOf } from './cardFacts';

const sched = (start: number, end: number): ScheduleItem[] => [
  { time: start - 60, label: 'Abfahrt Zuhause', kind: 'depart' },
  { time: start, label: 'Start Aufstieg', kind: 'ascent' },
  { time: end, label: 'Zurück am Ausgangspunkt', kind: 'end' },
  { time: end + 60, label: 'Ankunft Zuhause', kind: 'home' },
];

const base = {
  activity: 'ski_tour',
  slot: 'day',
  candidateName: 'Chli Aubrig – Von Vorderthal (Sonne)',
  schedule: sched(8 * 60, 12 * 60),
  travel: { minutes: 55, mode: 'car', startPointName: 'Zuhause' },
  date: '2026-12-05',
} as unknown as Suggestion;

describe('suggestion card facts (variant A)', () => {
  it('short title without the sport; variant and trail number in the line below', () => {
    expect(cardTitle(base)).toEqual({ title: 'Chli Aubrig', variant: 'von Vorderthal (Sonne)' });
    expect(cardTitle({ activity: 'snowshoe', candidateName: 'Wisstannenweid SZ004' })).toEqual({ title: 'Wisstannenweid', variant: 'SZ004' });
    expect(cardTitle({ activity: 'snowshoe', candidateName: 'Furggelen-Schneeschuhtrail' })).toEqual({ title: 'Furggelen' });
    expect(cardTitle({ activity: 'ski', candidateName: 'Savognin' })).toEqual({ title: 'Savognin' });
  });

  it('kind with grade and variant', () => {
    expect(cardKind(base, { difficulty: 'WS-' })).toBe('Skitour WS- · von Vorderthal (Sonne)');
    expect(cardKind({ ...base, activity: 'snowshoe', candidateName: 'Wisstannenweid SZ004' })).toBe('Schneeschuhwanderung · SZ004');
    // trail colours would read as risk colours: in words
    expect(cardKind({ ...base, activity: 'snowshoe', candidateName: 'Wisstannenweid SZ004' }, { difficulty: 'rot' })).toBe('Schneeschuhwanderung mittel · SZ004');
  });

  it('key figures: time, ascent, travel', () => {
    expect(cardStats(base, { elevationGain: 930 })).toEqual([
      { value: '4 h', label: 'Dauer' },
      { value: '930 Hm', label: 'Aufstieg' },
      { value: '55 min', label: 'Anreise' },
    ]);
    // ski area: day pass instead of ascent; public transport is named
    const ski = cardStats({ ...base, activity: 'ski', priceChf: 69, travel: { ...base.travel, mode: 'transit', minutes: 95 } });
    expect(ski.map((s) => s.label)).toEqual(['Dauer', 'Tageskarte', 'Anreise ÖV']);
    expect(ski[1]!.value).toBe('CHF 69');
    expect(ski[2]!.value).toBe('1 h 35 min');
    // without known ascent only time and travel
    expect(cardStats(base).length).toBe(2);
    // two days in a hut
    expect(cardStats({ ...base, overnight: { returnDate: '2026-12-06' } } as unknown as Suggestion, { elevationGain: 1200 })[0]).toEqual({ value: '2 Tage', label: 'Dauer' });
  });

  it('photo: the light instead of the ascent', () => {
    const photo = { ...base, activity: 'photo', schedule: [...sched(6 * 60, 9 * 60), { time: 7 * 60 + 41, label: 'Sonnenaufgang', kind: 'light_morning' }] } as unknown as Suggestion;
    expect(cardStats(photo)[1]).toEqual({ value: '07:41', label: 'Morgenlicht' });
  });

  it('day label on the picture', () => {
    expect(cardDay(base)).toBe('SA 5.12.');
    expect(cardDay({ date: '2026-12-05', overnight: { returnDate: '2026-12-06' } } as unknown as Suggestion)).toBe('SA–SO 5.–6.12.');
  });

  it('stable seed per place', () => {
    expect(seedOf('chli-aubrig')).toBe(seedOf('chli-aubrig'));
    expect(seedOf('chli-aubrig')).not.toBe(seedOf('oberbogme'));
  });
});
