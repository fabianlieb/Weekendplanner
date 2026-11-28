import { describe, expect, it } from 'vitest';
import { candidates, context } from '../engine/__fixtures__/scenario';
import { suggest } from '../engine/suggest';
import type { Candidate, ScheduleItem } from '../engine/types';
import { placeGender, planDescription, routeParts } from './description';

const base = { done: false, active: true, travelMinutes: {} } as const;
const chaeserrugg: Candidate = {
  ...base,
  id: 'seed-chaeserrugg',
  name: 'Chäserrugg',
  kind: 'photo_spot',
  valley: { lat: 47.1236, lon: 9.3122, elevation: 427 },
  summit: { lat: 47.1544, lon: 9.3131, elevation: 2262 },
  parking: { lat: 47.1519, lon: 9.3131 },
  durationHours: 1.5,
  approachMinutes: 15,
};
const morning: ScheduleItem[] = [
  { time: 300, label: 'Abfahrt Zuhause', kind: 'depart' },
  { time: 425, label: 'Ankunft am Fotospot', kind: 'spot' },
  { time: 440, label: 'Blue Hour am Morgen', kind: 'light_morning' },
  { time: 472, label: 'Sonnenaufgang', kind: 'light_morning' },
  { time: 600, label: 'Ankunft Zuhause', kind: 'home' },
];

describe('plan description', () => {
  it('photo morning: what, where, the view, then the light', () => {
    const text = planDescription({ activity: 'photo', slot: 'morning', candidateName: 'Chäserrugg', schedule: morning }, chaeserrugg, ['Walensee']);
    expect(text).toBe(
      'Morgenwanderung zum Chäserrugg (2262 m) mit Fotostopp im Morgenlicht und Aussicht auf den Walensee. Rund 15 Minuten Fussweg, am Spot um 07:05; Blue Hour ab 07:20, Sonnenaufgang um 07:52.',
    );
  });

  it('ski tour: start, summit, numbers, times and the photo stop', () => {
    const c: Candidate = { ...chaeserrugg, id: 't', kind: 'ski_tour', name: 'Schären – Von Starkenbach', valley: { lat: 47.18, lon: 9.25, elevation: 894 }, summit: { lat: 47.14, lon: 9.23, elevation: 2193 }, elevationGain: 1290, difficulty: 'S-', durationHours: 4.5 };
    const schedule: ScheduleItem[] = [
      { time: 420, label: 'Abfahrt Zuhause', kind: 'depart' },
      { time: 510, label: 'Start Aufstieg', kind: 'ascent' },
      { time: 685, label: 'Gipfel', kind: 'summit' },
      { time: 780, label: 'Zurück am Ausgangspunkt', kind: 'end' },
      { time: 975, label: 'Ankunft Fotospot Hoher Kasten', kind: 'spot' },
      { time: 1005, label: 'Sonnenuntergang', kind: 'photo' },
      { time: 1080, label: 'Ankunft Zuhause', kind: 'home' },
    ];
    const text = planDescription({ activity: 'ski_tour', slot: 'day', candidateName: c.name, schedule, photo: { spotId: 'x', spotName: 'Hoher Kasten', lightLabel: 'Sonnenuntergang', time: 1005 } }, c, ['Walensee']);
    expect(text).toBe(
      'Skitour von Starkenbach zum Gipfel Schären (2193 m) mit Fotostopp und Aussicht auf den Walensee. 1290 Hm ab 894 m (S-), Gipfel gegen 11:25, zurück um 13:00, danach Fotostopp beim Fotospot Hoher Kasten zum Sonnenuntergang um 16:45.',
    );
  });

  it('names the destination with its article where it is clear', () => {
    expect(placeGender('Chäserrugg')).toBe('m');
    expect(placeGender('Stanserhorn')).toBe('n');
    expect(placeGender('Carschinahütte SAC')).toBe('f');
    expect(placeGender('Piz Beverin')).toBe('m');
    expect(placeGender('Pointe de la Côte')).toBe('f');
    expect(placeGender('Hoher Kasten')).toBeUndefined();
    expect(placeGender('Schären')).toBeUndefined();
    expect(routeParts('Clariden – Vom Klausenpass')).toEqual({ place: 'Clariden', route: 'Vom Klausenpass' });
    const hut = planDescription(
      { activity: 'snowshoe', slot: 'day', candidateName: 'Carschinahütte SAC – Von St. Antönien über Partnun', schedule: [] },
      { ...chaeserrugg, kind: 'snowshoe_trail', summit: { ...chaeserrugg.summit, elevation: 2236 }, elevationGain: 820, valley: { ...chaeserrugg.valley, elevation: 1420 } },
    );
    expect(hut).toBe('Schneeschuhwanderung von St. Antönien über Partnun zur Carschinahütte SAC (2236 m). 820 Hm ab 1420 m.');
    const piz = planDescription({ activity: 'ski_tour', slot: 'day', candidateName: 'Piz Beverin – Ab Wergenstein', schedule: [] }, undefined);
    expect(piz).toBe('Skitour ab Wergenstein auf den Piz Beverin.');
  });

  it('every suggestion of the scenario gets one or two sentences without «sicher»', () => {
    const r = suggest(context());
    for (const s of [...r.suggestions, ...(r.planB ? [r.planB] : [])]) {
      const c = candidates.find((x) => x.id === s.candidateId);
      const text = planDescription(s, c);
      expect(text.length).toBeGreaterThan(20);
      expect(text.split(/\.\s/).length).toBeLessThanOrEqual(2);
      expect(text).not.toMatch(/sicher/i);
      expect(text).toMatch(/\.$/);
    }
  });
});
