import { describe, expect, it } from 'vitest';
import { buildWeather, context, goodWeather, input, profile, STORM, SUN, SAT, SUNNY, TODAY, type WeatherFn } from './__fixtures__/scenario';
import { capacity, exceedsCapacity, load } from './fit';
import { MANUAL_SOURCE } from './risk';
import { evaluateOptions, suggest } from './suggest';
import { computeOvernightTiming, NEXT_DAY } from './timing';
import type { AstroDay, Candidate, RiskEntry } from './types';
import { overnightCandidates, harderGrade, type HutRow } from '../data/huts';

// Lidernenhütte SAC: approach from Chäppeliberg (WS+, 550 Hm, 2 h), tour Spilauer Stock (ZS-, 550 Hm, 2.5 h).
const approach: Candidate = {
  id: 'sac-ski-approach',
  name: 'Lidernenhütte SAC – Von Chäppeliberg (Riemenstaldner Tal)',
  kind: 'ski_tour',
  valley: { lat: 46.958, lon: 8.676, elevation: 1180 },
  summit: { lat: 46.9625, lon: 8.705, elevation: 1727 },
  elevationGain: 550,
  durationHours: 2.5,
  difficulty: 'WS+',
  steep: [2, 3, 3],
  link: 'https://www.sac-cas.ch/approach',
  source: 'swisstopo/SAC',
  track: { layer: 'ch.swisstopo-karto.skitouren', featureId: 'a' },
  travelMinutes: { home: 75 },
  done: false,
  active: true,
};
const tour: Candidate = {
  ...approach,
  id: 'sac-ski-tour',
  name: 'Spilauer Stock – Von der Lidernenhütte SAC',
  valley: { lat: 46.9625, lon: 8.705, elevation: 1727 },
  summit: { lat: 46.948, lon: 8.712, elevation: 2275 },
  elevationGain: 550,
  durationHours: 3.5,
  difficulty: 'ZS-',
  steep: [3, 3, 4],
  link: 'https://www.sac-cas.ch/tour',
  track: { layer: 'ch.swisstopo-karto.skitouren', featureId: 't' },
};
const hut: HutRow = { id: '42', name: 'Lidernenhütte SAC', lat: 46.9625, lon: 8.705, elevation: 1727, link: 'https://www.sac-cas.ch/hut', ski: { approach: approach.id, tour: tour.id } };
const [two] = overnightCandidates([hut], [approach, tour]).map((c) => ({ ...c, travelMinutes: { home: 75 } }));
const twoDays = two!;

const astro = (sunrise: number, sunset: number): AstroDay => ({
  sunrise,
  sunset,
  goldenMorning: { start: sunrise, end: sunrise + 45 },
  goldenEvening: { start: sunset - 45, end: sunset },
  blueMorning: { start: sunrise - 35, end: sunrise - 10 },
  blueEvening: { start: sunset + 10, end: sunset + 35 },
  moonIllumination: 0.5,
});

describe('Hütte mit Übernachtung: composition', () => {
  it('one two-day entry per hut and sport: hut + tour, harder grade, steeper slopes', () => {
    expect(twoDays).toMatchObject({
      id: 'hut-42-ski',
      name: 'Lidernenhütte SAC und Spilauer Stock',
      kind: 'ski_tour',
      valley: approach.valley,
      summit: tour.summit,
      elevationGain: 1100,
      difficulty: 'ZS-',
      steep: [3, 3, 4],
      link: 'https://www.sac-cas.ch/hut',
      track: approach.track,
    });
    expect(twoDays.overnight?.hut.name).toBe('Lidernenhütte SAC');
    expect(twoDays.overnight?.tour?.name).toBe(tour.name);
    // without a tour the hut itself is the destination
    const [only] = overnightCandidates([{ ...hut, ski: { approach: approach.id } }], [approach]);
    expect(only).toMatchObject({ name: 'Lidernenhütte SAC', summit: { elevation: 1727 }, elevationGain: 550, difficulty: 'WS+' });
    // a missing route → no entry
    expect(overnightCandidates([{ ...hut, ski: { approach: 'gone' } }], [approach, tour])).toEqual([]);
  });

  it('an unknown grade is never hidden behind a known one', () => {
    expect(harderGrade('WS', 'ZS-')).toBe('ZS-');
    expect(harderGrade('WS+', 'WS-')).toBe('WS+');
    expect(harderGrade('WS', '?')).toBe('?');
    expect(harderGrade(undefined, 'L')).toBe('L');
  });

  it('fitness counts the harder of the two days, not the sum', () => {
    const cap = capacity({ ...profile, fitness: { maxElevationGain: 800, maxHours: 6 } }, 'normal', []);
    expect(twoDays.elevationGain).toBeGreaterThan(800);
    expect(exceedsCapacity(twoDays, cap)).toBe(false);
    // day 2: tour 3.5 h + way down 0.875 h
    expect(load(twoDays, cap)).toBeCloseTo((3.5 + 2.5 * 0.35) / 6, 2);
  });
});

describe('Hütte mit Übernachtung: timing', () => {
  const winter: [AstroDay, AstroDay] = [astro(8 * 60, 16 * 60 + 40), astro(8 * 60, 16 * 60 + 40)];

  it('Saturday up to the hut, Sunday tour and down, home within the budget', () => {
    const r = computeOvernightTiming({ candidate: twoDays, travelMinutes: 75, budgets: ['full', 'full'], earliestStart: 5 * 60, astro: winter });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.timing;
    expect(t.activityStart).toBe(8 * 60 + 30);
    expect(t.hutArrival).toBe(8 * 60 + 30 + 2.5 * 60 * 0.65);
    expect(t.tourStart).toBe(7 * 60 + 30); // 30 min before sunrise
    expect(t.tourEnd).toBe(7 * 60 + 30 + 210);
    expect(t.descentStart).toBe(t.tourEnd! + 30);
    expect(t.back).toBe(NEXT_DAY + t.descentStart + 2.5 * 60 * 0.35 + 75);
  });

  it('a free Sunday, a short Sunday budget or too little daylight exclude it', () => {
    expect(computeOvernightTiming({ candidate: twoDays, travelMinutes: 75, budgets: ['full', 'free'], earliestStart: 300, astro: winter })).toEqual({ ok: false, reason: 'day_free' });
    expect(computeOvernightTiming({ candidate: twoDays, travelMinutes: 75, budgets: ['full', 'half'], earliestStart: 300, astro: winter })).toEqual({ ok: false, reason: 'time_budget' });
    const shortDay: [AstroDay, AstroDay] = [astro(7 * 60, 8 * 60), astro(8 * 60, 16 * 60)];
    expect(computeOvernightTiming({ candidate: twoDays, travelMinutes: 75, budgets: ['full', 'full'], earliestStart: 300, astro: shortDay })).toEqual({ ok: false, reason: 'daylight' });
  });
});

describe('Hütte mit Übernachtung: suggestions', () => {
  const ctx = (over: Partial<Parameters<typeof context>[0]> = {}, weather: WeatherFn = goodWeather) => {
    const base = context();
    const candidates = [...base.candidates, twoDays];
    return context({ candidates, weather: buildWeather(candidates, weather), riskEntries: [...base.riskEntries, green(TODAY)], ...over });
  };
  const green = (date: string): RiskEntry => ({ candidateId: twoDays.id, color: 'green', dangerLevel: 2, date, source: MANUAL_SOURCE });

  it('is evaluated once for the weekend, with a two-day schedule into Sunday', () => {
    const { valid } = evaluateOptions(ctx());
    const options = valid.filter((o) => o.option.candidate.id === twoDays.id);
    expect(options).toHaveLength(1);
    const s = options[0]!.suggestion;
    expect(s).toMatchObject({ day: 'sat', date: SAT, activityLabel: 'Skitour mit Übernachtung', overnight: { hutName: 'Lidernenhütte SAC', returnDate: SUN, tourName: tour.name } });
    // sunrise at the hut falls into the start of the tour (start 30 min before sunrise)
    expect(s.schedule.map((i) => i.kind)).toEqual(['depart', 'ascent', 'hut', 'ascent', 'light_morning', 'summit', 'hut', 'descent', 'end', 'home']);
    expect(s.schedule.filter((i) => i.time >= NEXT_DAY).length).toBe(7);
    expect(s.schedule.find((i) => i.kind === 'hut')?.label).toBe('Ankunft Lidernenhütte SAC, Übernachtung');
  });

  it('needs both days: a free Sunday or a stormy Sunday excludes it', () => {
    const free = evaluateOptions(ctx({ input: { ...input, budget: { sat: 'full', sun: 'free' } } }));
    expect(free.valid.some((o) => o.option.candidate.id === twoDays.id)).toBe(false);
    expect(free.excluded.find((e) => e.candidateId === twoDays.id)?.reasons).toContain('day_free');
    const storm = evaluateOptions(ctx({}, (c, d, p) => (c.id === twoDays.id && d === SUN ? STORM : p === 'summit' ? SUNNY : goodWeather(c, d, p))));
    expect(storm.valid.some((o) => o.option.candidate.id === twoDays.id)).toBe(false);
    expect(storm.excluded.find((e) => e.candidateId === twoDays.id)?.reasons).toContain('weather_knockout');
  });

  it('fail closed: without a risk colour (no bulletin, no grade) it is not suggested', () => {
    const noGrade = { ...twoDays, difficulty: undefined, steep: undefined };
    const base = context();
    const candidates = [...base.candidates, noGrade];
    const r = evaluateOptions(context({ candidates, weather: buildWeather(candidates, goodWeather) }));
    expect(r.valid.some((o) => o.option.candidate.id === twoDays.id)).toBe(false);
    expect(r.excluded.find((e) => e.candidateId === twoDays.id)?.reasons).toContain('risk_unknown');
  });

  it('red needs the trained group, like any tour', () => {
    const red: RiskEntry = { ...green(TODAY), color: 'red', dangerLevel: 3 };
    const p = { ...profile, activities: { ...profile.activities, ski_tour: { enabled: true, level: 3 as const } } };
    const r = evaluateOptions(ctx({ profile: p, riskEntries: [...context().riskEntries, red] }));
    expect(r.excluded.find((e) => e.candidateId === twoDays.id)?.reasons).toContain('risk_red_unconfirmed');
  });

  it('the evening check for Saturday still finds it; Sunday alone does not', () => {
    expect(evaluateOptions(ctx({ onlyDates: [SAT] })).valid.some((o) => o.option.candidate.id === twoDays.id)).toBe(true);
    expect(evaluateOptions(ctx({ onlyDates: [SUN] })).valid.some((o) => o.option.candidate.id === twoDays.id)).toBe(false);
  });

  it('gets a place among the suggestions when it is close to the weakest one', () => {
    const r = suggest(ctx());
    expect(r.suggestions.some((s) => s.overnight)).toBe(true);
    expect(r.suggestions).toHaveLength(3);
    // a free Sunday: no two-day plan
    expect(suggest(ctx({ input: { ...input, budget: { sat: 'full', sun: 'free' } } })).suggestions.some((s) => s.overnight)).toBe(false);
  });
});

describe('Hütte mit Übernachtung: texts', () => {
  it('title, duration, description and packing list say it is two days with a night in the hut', async () => {
    const { suggestionTitle, durationText } = await import('../ui/title');
    const { planDescription } = await import('../ui/description');
    const { packingList } = await import('./packing');
    const base = context();
    const candidates = [...base.candidates, twoDays];
    const ctx = context({ candidates, weather: buildWeather(candidates, goodWeather), riskEntries: [...base.riskEntries, { candidateId: twoDays.id, color: 'green', dangerLevel: 2, date: TODAY, source: MANUAL_SOURCE }] });
    const s = evaluateOptions(ctx).valid.find((o) => o.option.candidate.id === twoDays.id)!.suggestion;
    expect(suggestionTitle(s)).toBe('Zweitages-Skitour Lidernenhütte SAC und Spilauer Stock');
    expect(durationText(s)).toBe('2 Tage');
    const text = planDescription(s, twoDays, ['Vierwaldstättersee']);
    expect(text).toMatch(/^Skitour mit Übernachtung in der Lidernenhütte SAC \(1727 m\): Samstag Aufstieg von Chäppeliberg \(Riemenstaldner Tal\), Sonntag zum Gipfel Spilauer Stock \(2275 m\) und Abfahrt ins Tal, mit Aussicht auf den Vierwaldstättersee\. /);
    expect(text).toMatch(/Samstag 550 Hm ab 1180 m \(WS\+\), an der Hütte gegen \d\d:\d\d; Sonntag 550 Hm \(ZS-\), Gipfel gegen \d\d:\d\d, zurück im Tal um \d\d:\d\d\.$/);
    expect(text).not.toMatch(/sicher/i);
    expect(packingList(s)).toEqual(expect.arrayContaining(['Hüttenschlafsack', 'Bargeld oder Twint für die Hütte', 'LVS', 'Stirnlampe']));
  });
});

describe('Sonntags-Check in der Hütte', async () => {
  const { hutCheck } = await import('./hutCheck');
  const { isHutCheckTime } = await import('../data/planner');
  const base = context();
  const candidates = [...base.candidates, twoDays];
  const entry = (id: string, color: RiskEntry['color'], date = SAT): RiskEntry => ({ candidateId: id, color, dangerLevel: 2, date, source: MANUAL_SOURCE });
  const plan = evaluateOptions(context({ candidates, weather: buildWeather(candidates, goodWeather), riskEntries: [entry(twoDays.id, 'green', TODAY)] })).valid.find((o) => o.option.candidate.id === twoDays.id)!.suggestion;
  const satCtx = (riskEntries: RiskEntry[], weather: WeatherFn = goodWeather, over = {}) => context({ candidates, weather: buildWeather(candidates, weather), riskEntries, today: SAT, ...over });

  it('is the check from Saturday 16:00 and on Sunday', () => {
    expect(isHutCheckTime(plan, SAT, 15 * 60)).toBe(false);
    expect(isHutCheckTime(plan, SAT, 17 * 60)).toBe(true);
    expect(isHutCheckTime(plan, SUN, 6 * 60)).toBe(true);
    expect(isHutCheckTime({ date: SAT }, SAT, 17 * 60)).toBe(false);
  });

  it('holds with today’s colour within the level and good Sunday weather', () => {
    const r = hutCheck(satCtx([entry(twoDays.id, 'green'), entry(approach.id, 'green')]), plan, approach);
    expect(r.status).toBe('holds');
  });

  it('a stormy Sunday: skip the tour; the way down fits the level', () => {
    const storm: WeatherFn = (c, d, p) => (d === SUN ? STORM : goodWeather(c, d, p));
    const r = hutCheck(satCtx([entry(twoDays.id, 'green'), entry(approach.id, 'green')], storm), plan, approach);
    expect(r).toMatchObject({ status: 'skip_tour', reasonCode: 'weather_knockout', descent: 'fits' });
  });

  it('fail closed: no colour from today → skip; without a colour for the way down it says so', () => {
    const r = hutCheck(satCtx([]), plan, { ...approach, difficulty: undefined, steep: undefined });
    expect(r).toMatchObject({ status: 'skip_tour', reasonCode: 'risk_unknown', descent: 'unknown' });
    // yesterday's colour does not count
    expect(hutCheck(satCtx([entry(twoDays.id, 'green', TODAY)]), plan, approach).status).toBe('skip_tour');
  });

  it('tour above the level, way down within: skip the tour, go down', () => {
    const p1 = { ...profile, activities: { ...profile.activities, ski_tour: { enabled: true, level: 1 as const } } };
    const r = hutCheck(satCtx([entry(twoDays.id, 'orange'), entry(approach.id, 'green')], goodWeather, { profile: p1 }), plan, approach);
    expect(r).toMatchObject({ status: 'skip_tour', reasonCode: 'risk_above_level', descent: 'fits' });
    const both = hutCheck(satCtx([entry(twoDays.id, 'orange'), entry(approach.id, 'orange')], goodWeather, { profile: p1 }), plan, approach);
    expect(both).toMatchObject({ status: 'skip_tour', descent: 'above' });
  });
});
