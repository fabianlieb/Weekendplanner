import { describe, expect, it } from 'vitest';
import { candidates, context } from './__fixtures__/scenario';
import { areaAt, areaName, areaOfRegion } from './areas';
import type { SlfRegion } from './slf';
import { evaluateOptions, suggest } from './suggest';
import { seasonOf, seasonReview, type LogEntry } from '../data/logbook';

const square = (id: string, lat: number, lon: number): SlfRegion => ({
  id,
  name: id,
  polygons: [[[[lon - 0.1, lat - 0.1], [lon + 0.1, lat - 0.1], [lon + 0.1, lat + 0.1], [lon - 0.1, lat + 0.1], [lon - 0.1, lat - 0.1]]]],
});

describe('Regionen', () => {
  it('groups the SLF warning regions into areas by their number', () => {
    expect(areaOfRegion('CH-4223')).toBe('42');
    expect(areaName('42')).toBe('Oberwallis');
    expect(areaName(areaOfRegion('CH-7113')!)).toBe('Engadin');
    expect(areaOfRegion('CH-9221')).toBe('9');
    expect(areaName('9')).toBe('Mittelland');
    const regions = [square('CH-3221', 47.2, 9.3), square('CH-7111', 46.5, 9.8)];
    expect(areaAt([{ lat: 46.52, lon: 9.81 }], regions)).toBe('71');
    expect(areaAt([{ lat: 45, lon: 7 }, { lat: 47.21, lon: 9.29 }], regions)).toBe('32');
    expect(areaAt([{ lat: 45, lon: 7 }], regions)).toBeUndefined();
  });

  it('with a Tourenbuch a place in an area not visited yet is «Neue Region», with a small bonus', () => {
    const areas = Object.fromEntries(candidates.map((c, i) => [c.id, i % 2 ? '71' : '32']));
    const plain = evaluateOptions(context({ areas }));
    expect(plain.valid.some((o) => o.suggestion.newArea)).toBe(false); // no Tourenbuch yet: nothing is «new»
    const r = evaluateOptions(context({ areas, visitedAreas: ['32'] }));
    const fresh = r.valid.filter((o) => o.suggestion.newArea);
    expect(fresh.length).toBeGreaterThan(0);
    for (const o of fresh) {
      expect(o.suggestion.newArea).toBe('Engadin');
      expect(o.suggestion.reasons.at(-1)).toBe('Neue Region für dich: Engadin.');
      const before = plain.valid.find((p) => p.suggestion.id === o.suggestion.id)!;
      expect(o.total - before.total).toBeCloseTo(4, 5);
    }
  });

  it('one of the three suggestions comes from a new area when one is close enough', () => {
    const base = suggest(context());
    const chosenIds = new Set(base.suggestions.map((s) => s.candidateId));
    const weakest = Math.min(...base.suggestions.map((s) => s.score));
    // the best place outside the suggestions, within reach of the weakest one
    const next = evaluateOptions(context())
      .valid.filter((o) => !chosenIds.has(o.option.candidate.id) && o.total >= weakest - 8)
      .sort((x, y) => y.total - x.total)[0];
    expect(next).toBeDefined();
    const areas = Object.fromEntries(candidates.map((c) => [c.id, c.id === next!.option.candidate.id ? '71' : '32']));
    const r = suggest(context({ areas, visitedAreas: ['32'] }));
    expect(r.suggestions.map((s) => s.candidateId)).toContain(next!.option.candidate.id);
    expect(r.suggestions.filter((s) => s.newArea)).toHaveLength(1);
  });
});

describe('Saisonrückblick', () => {
  const e = (date: string, area: string, extra: Partial<LogEntry> = {}): LogEntry => ({
    weekend: date,
    date,
    candidateId: `${date}-${area}`,
    name: date,
    activity: 'ski_tour',
    activityLabel: 'Skitour',
    status: 'done',
    elevationGain: 1000,
    area,
    ...extra,
  });

  it('season from August to July', () => {
    expect(seasonOf('2026-11-28')).toBe('2026/27');
    expect(seasonOf('2027-03-14')).toBe('2026/27');
    expect(seasonOf('2026-07-31')).toBe('2025/26');
  });

  it('tours, height metres, places, hut nights, areas and the new ones of the season', () => {
    const log = [e('2026-02-01', '32'), e('2026-12-05', '32'), e('2027-01-09', '71', { hut: true }), e('2027-01-16', '42', { status: 'not_done' })];
    expect(seasonReview(log, '2026/27')).toEqual({ season: '2026/27', tours: 2, elevationGain: 2000, places: 2, hutNights: 1, areas: ['32', '71'], newAreas: ['71'] });
  });
});
