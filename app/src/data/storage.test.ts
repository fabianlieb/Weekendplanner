import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { candidates, freshRisks, input, profile } from '../engine/__fixtures__/scenario';
import { BACKUP_FORMAT, exportData, importJson, validateImport } from './backup';
import { isBackupDue, markBackedUp, snoozeBackup } from './backupReminder';
import { PlannerDB } from './db';
import type { RoutingFetch } from './routing';
import type { Suggestion } from '../engine/types';
import { loadSnow } from './snow';

// No network in tests: routing services fail, the engine uses its estimates.
beforeAll(() => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no network in tests')));
});
import { ManualRiskProvider } from './manualRiskProvider';
import { HERE, addToWeekend, adoptAlternative, chosenSuggestion, findSuggestion, computeSuggestions, currentWeekendPlan, planningWeekend, weekendOver, explainCandidate, feedbackWeekend, loadPreferences, needsAutoCompute, resolveStartPoint, runEveningCheck, summariseExclusions, weekendKey } from './planner';
import {
  DEFAULT_PROFILE,
  choosePlan,
  completePlan,
  deleteCandidate,
  getLastInput,
  getProfile,
  listCandidates,
  listFeedback,
  planEntries,
  removeAdded,
  riskEntriesOn,
  saveCandidate,
  saveFeedback,
  saveLastInput,
  saveProfile,
  setDone,
  setRisk,
} from './repositories';
import { loadWeather } from './weatherService';
import { fakeFetch } from './__fixtures__/openMeteoResponse';

let db: PlannerDB;
let n = 0;
beforeEach(async () => {
  db = new PlannerDB(`test-${n++}`);
  await db.open();
});
afterEach(async () => {
  await db.delete();
});

// Thursday 2026-12-03, 18:00 in Zurich
const THURSDAY = new Date('2026-12-03T17:00:00Z');
const FRIDAY = new Date('2026-12-04T17:00:00Z');
const weatherFetch = (calls: { url: string }[] = []) => fakeFetch({ start: '2026-11-30', days: 11, primaryHours: 24 * 7 }, calls);

async function seed() {
  await saveProfile(db, profile);
  for (const c of candidates) await saveCandidate(db, c);
  for (const r of freshRisks('2026-12-03')) await setRisk(db, r.candidateId, r.date, r.color, r.dangerLevel, THURSDAY);
}

describe('repositories', () => {
  it('returns the conservative default profile until one is saved', async () => {
    expect(await getProfile(db)).toEqual(DEFAULT_PROFILE);
    expect(Object.values(DEFAULT_PROFILE.activities).every((a) => a.level === 1)).toBe(true);
    await saveProfile(db, profile);
    expect(await getProfile(db)).toEqual(profile);
  });

  it('migrates an older profile with one risk level', async () => {
    const { activities: _a, ...old } = profile;
    await db.settings.put({ key: 'profile', value: { ...old, riskLevel: 3 } });
    const p = await getProfile(db);
    expect(p.activities.ski_tour).toEqual({ enabled: true, level: 3 });
    expect(p.activities.snowshoe).toEqual({ enabled: true, level: 3 });
    expect(p.activities.ski.enabled).toBe(true);
  });

  it('never stores the trained-group confirmation', async () => {
    await saveLastInput(db, { ...input, trainedGroupConfirmed: true });
    expect((await getLastInput(db))?.trainedGroupConfirmed).toBe(false);
  });

  it('candidates: save, mark done, delete (with its risk entries)', async () => {
    await seed();
    expect(await listCandidates(db)).toHaveLength(candidates.length);
    await setDone(db, 'laax', true);
    expect((await db.candidates.get('laax'))?.done).toBe(true);
    await deleteCandidate(db, 'schwarzhorn');
    expect(await db.candidates.get('schwarzhorn')).toBeUndefined();
    expect(await db.riskEntries.where('candidateId').equals('schwarzhorn').count()).toBe(0);
  });

  it('risk: one entry per tour and day, a new tap replaces it', async () => {
    await setRisk(db, 'pizol', '2026-12-03', 'green');
    await setRisk(db, 'pizol', '2026-12-03', 'orange', 3);
    await setRisk(db, 'pizol', '2026-12-04', 'red');
    const thu = await riskEntriesOn(db, '2026-12-03');
    expect(thu).toHaveLength(1);
    expect(thu[0]).toMatchObject({ color: 'orange', dangerLevel: 3, source: 'Skitourenguru (manuell)' });
  });

  it('manual risk provider returns all entries of the requested candidates', async () => {
    await seed();
    const entries = await new ManualRiskProvider(db).getEntries(['schwarzhorn', 'pizol']);
    expect(entries.map((e) => e.candidateId).sort()).toEqual(['pizol', 'schwarzhorn']);
    expect(entries[0]).not.toHaveProperty('key');
  });

  it('feedback is listed by weekend', async () => {
    await saveFeedback(db, { weekend: '2026-12-12', implemented: false, fittingSuggestions: 1, reasonIfNot: 'krank' });
    await saveFeedback(db, { weekend: '2026-12-05', implemented: true, fittingSuggestions: 3, strictness: 'fitting' });
    expect((await listFeedback(db)).map((f) => f.weekend)).toEqual(['2026-12-05', '2026-12-12']);
  });
});

describe('weather cache', () => {
  it('fetches once and serves the cache while fresh', async () => {
    const calls: { url: string }[] = [];
    const first = await loadWeather(db, candidates, { now: THURSDAY, fetchFn: weatherFetch(calls) });
    expect(calls).toHaveLength(1);
    expect(first.weather['flumserberg']?.summit['2026-12-05']?.hours).toHaveLength(24);
    await loadWeather(db, candidates, { now: new Date(THURSDAY.getTime() + 30 * 60000), fetchFn: weatherFetch(calls) });
    expect(calls).toHaveLength(1);
    await loadWeather(db, candidates, { now: new Date(THURSDAY.getTime() + 3 * 3600000), fetchFn: weatherFetch(calls) });
    expect(calls).toHaveLength(2);
  });

  it('falls back to the cache when offline and says so', async () => {
    await loadWeather(db, candidates, { now: THURSDAY, fetchFn: weatherFetch() });
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    const r = await loadWeather(db, candidates, { now: FRIDAY, fetchFn: offline });
    expect(r.fromStaleCache).toBe(true);
    expect(r.error).toContain('Keine Verbindung');
    expect(r.fetchedAt).toBe(THURSDAY.toISOString());
    expect(r.weather['flumserberg']?.summit['2026-12-05']).toBeDefined();
  });

  it('without cache and offline there is no weather (engine then suggests nothing)', async () => {
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    const r = await loadWeather(db, candidates, { now: THURSDAY, fetchFn: offline });
    expect(r.fromStaleCache).toBe(false);
    expect(Object.keys(r.weather['flumserberg']?.summit ?? {})).toHaveLength(0);
  });

  it('identical points are requested only once', async () => {
    const calls: { url: string }[] = [];
    const twin = { ...candidates[0]!, id: 'twin' };
    await loadWeather(db, [candidates[0]!, twin], { now: THURSDAY, fetchFn: weatherFetch(calls) });
    expect(new URL(calls[0]!.url).searchParams.get('latitude')?.split(',')).toHaveLength(2);
  });
});

describe('planner (storage + weather + engine)', () => {
  it('uses routed car times, and public transport never departs before the first trains', async () => {
    await seed();
    // Without manual travel times (a manual time always wins for the car).
    await db.candidates.bulkPut(candidates.map((c) => ({ ...c, travelMinutes: {} })));
    const osrm: RoutingFetch = async (url) => {
      const n = url.split('?')[0]!.split(';').length - 1;
      return { ok: true, json: async () => ({ code: 'Ok', durations: [[0, ...Array.from({ length: n }, () => 3000)]] }) };
    };
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], routingFetch: osrm });
    for (const s of plan.suggestions) expect(s.travel).toMatchObject({ mode: 'car', source: 'routed', minutes: Math.round(50 * 1.1 + 10) });

    // Public transport (timetable not reachable → estimates), departure not before 05:30.
    const offline: RoutingFetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    const byTrain = await computeSuggestions(db, { ...input, travelMode: 'transit' }, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], routingFetch: offline });
    expect(byTrain.plan.suggestions.length).toBeGreaterThan(0);
    for (const s of byTrain.plan.suggestions) {
      expect(s.travel).toMatchObject({ mode: 'transit', source: 'estimate' });
      expect(s.schedule[0]!.time).toBeGreaterThanOrEqual(5 * 60 + 30);
    }
  });

  it('«Warum nicht …?»: suggested places say so, others get the engine reasons', async () => {
    await seed();
    expect((await explainCandidate(db, candidates[0]!.id, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] })).status).toBe('no_plan');
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const suggested = await explainCandidate(db, plan.suggestions[0]!.candidateId, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(suggested).toMatchObject({ status: 'suggested', planB: false });

    const shown = new Set([...plan.suggestions, ...(plan.planB ? [plan.planB] : [])].map((s) => s.candidateId));
    const other = candidates.find((c) => !shown.has(c.id))!;
    const why = await explainCandidate(db, other.id, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(why.status).toBe('evaluated');
    if (why.status !== 'evaluated') return;
    // Either excluded with reasons, or valid but below the suggestions / lost to diversity.
    expect(why.excluded.length + why.valid.length).toBeGreaterThan(0);
    for (const e of why.excluded) expect(e.reasons.length).toBeGreaterThan(0);
    expect(why.bar).toBe(Math.min(...plan.suggestions.map((s) => s.score)));
    expect(await explainCandidate(db, 'unknown', { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] })).toEqual({ status: 'not_found' });
  });

  it('«Zum Wochenende hinzufügen»: a valid place from the list can be chosen as the plan and survives a recomputation', async () => {
    await seed();
    const opts = { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] };
    expect(await addToWeekend(db, 'pizol', opts)).toEqual({ status: 'no_plan' });
    const { plan } = await computeSuggestions(db, input, opts);
    // already suggested: nothing to add
    expect(await addToWeekend(db, plan.suggestions[0]!.candidateId, opts)).toMatchObject({ status: 'listed' });

    const shown = new Set(planEntries(plan).map((s) => s.candidateId));
    let added: Suggestion | undefined;
    for (const c of candidates.filter((c) => !shown.has(c.id))) {
      const r = await addToWeekend(db, c.id, opts);
      if (r.status === 'added') {
        added = r.suggestion;
        break;
      }
    }
    expect(added).toBeDefined();
    const stored = (await db.weekendPlans.get(plan.weekend))!;
    expect(stored.added?.map((s) => s.id)).toEqual([added!.id]);
    expect(findSuggestion(stored, added!.id)).toEqual(added);
    // adding again replaces, does not duplicate
    expect(await addToWeekend(db, added!.candidateId, opts)).toMatchObject({ status: 'listed' });

    await choosePlan(db, plan.weekend, added!.id);
    expect(chosenSuggestion((await db.weekendPlans.get(plan.weekend))!)?.id).toBe(added!.id);
    const again = await computeSuggestions(db, input, opts);
    expect(again.plan.chosenId).toBe(added!.id);
    expect(again.plan.added?.some((s) => s.id === added!.id) || planEntries(again.plan).some((s) => s.candidateId === added!.candidateId)).toBe(true);

    await removeAdded(db, plan.weekend, added!.id);
    expect((await db.weekendPlans.get(plan.weekend))?.added).toBeUndefined();
  });

  it('«Zum Wochenende hinzufügen» fails closed: a tour without today\'s risk colour is not added', async () => {
    await seed();
    const opts = { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] };
    await db.riskEntries.where('candidateId').equals('languard').delete();
    await computeSuggestions(db, input, opts);
    const r = await addToWeekend(db, 'languard', opts);
    expect(r.status).toBe('not_possible');
    if (r.status === 'not_possible') expect(r.reasons.some((x) => x === 'risk_unknown' || x === 'risk_stale')).toBe(true);
    expect((await db.weekendPlans.get('2026-12-05'))?.added).toBeUndefined();
  });

  it('a plan chosen on an earlier weekend raises that place next time', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const pick = plan.suggestions[2]!;
    await db.weekendPlans.put({ ...plan, weekend: '2026-11-28', chosenId: pick.id, chosen: pick });
    const prefs = await loadPreferences(db, [], '2026-12-05');
    expect(prefs.candidate[pick.candidateId]).toBeGreaterThan(0);
    const again = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const before = plan.suggestions.find((s) => s.candidateId === pick.candidateId);
    const after = [...again.plan.suggestions, ...(again.plan.planB ? [again.plan.planB] : [])].find((s) => s.candidateId === pick.candidateId && s.date === pick.date);
    if (before && after) expect(after.score).toBeGreaterThan(before.score);
  });

  it('measured snow: too little snow at a tour excludes it; the data stays for offline use', async () => {
    await seed();
    const snowJson = {
      generatedAt: '2026-12-03T05:00:00Z',
      date: '2026-12-03',
      stations: [{ c: 'PIZ2', n: 'Pizol Station', lat: 46.98, lon: 9.42, e: 2300, d: '2026-12-03', hs: 12, hn3: 0 }],
    };
    const snowFetch = async () => ({ ok: true, json: async () => snowJson });
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], snowFetch });
    expect([...plan.suggestions, ...(plan.planB ? [plan.planB] : [])].some((s) => s.candidateId === 'pizol')).toBe(false);
    expect(plan.excludedSummary?.snow_low).toBeGreaterThan(0);
    // offline afterwards: the stored copy is used
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect((await loadSnow(db, offline))?.stations[0]?.c).toBe('PIZ2');
  });

  it('travel mode: weekend choice, else the preference in the profile, else car', async () => {
    await seed();
    await db.settings.put({ key: 'profile', value: { ...(await db.settings.get('profile'))!.value as object, travelMode: 'transit' } });
    const pref = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    for (const s of pref.plan.suggestions) expect(s.travel.mode).toBe('transit');
    const weekend = await computeSuggestions(db, { ...input, travelMode: 'car' }, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    for (const s of weekend.plan.suggestions) expect(s.travel.mode).toBe('car');
  });

  it('Thursday: computes and stores 3 suggestions + Plan B', async () => {
    await seed();
    const { plan, weather } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(plan.weekend).toBe('2026-12-05');
    expect(plan.computedOn).toBe('2026-12-03');
    expect(plan.suggestions).toHaveLength(3);
    expect(plan.planB).toBeDefined();
    expect(weather.error).toBeUndefined();
    expect(await db.weekendPlans.get('2026-12-05')).toBeDefined();
  });

  it('Friday evening check: without Friday colours a chosen tour switches to Plan B', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const tour = plan.suggestions.find((s) => s.avalancheDependent);
    expect(tour).toBeDefined();
    await choosePlan(db, plan.weekend, tour!.id);

    const noColours = await runEveningCheck(db, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(noColours.status).toBe('checked');
    if (noColours.status === 'checked') expect(noColours.result.status).toBe('switch');

    for (const r of freshRisks('2026-12-04')) await setRisk(db, r.candidateId, r.date, r.color, r.dangerLevel, FRIDAY);
    const withColours = await runEveningCheck(db, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] });
    if (withColours.status === 'checked') expect(withColours.result.status).toBe('holds');
    expect((await db.weekendPlans.get(plan.weekend))?.checks).toHaveLength(2);
  });

  describe('evening check without a current forecast', () => {
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    async function chooseTour() {
      await seed();
      const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
      const tour = plan.suggestions.find((s) => s.avalancheDependent)!;
      await choosePlan(db, plan.weekend, tour.id);
      return { plan, tour };
    }
    const fridayColours = async () => {
      for (const r of freshRisks('2026-12-04')) await setRisk(db, r.candidateId, r.date, r.color, r.dangerLevel, FRIDAY);
    };

    it("yesterday's forecast gives no verdict and no stored check", async () => {
      const { plan } = await chooseTour();
      await fridayColours();
      const r = await runEveningCheck(db, { now: FRIDAY, fetchFn: offline, catalog: [] });
      expect(r).toMatchObject({ status: 'no_weather', hut: false, weatherAt: THURSDAY.toISOString() });
      expect((await db.weekendPlans.get(plan.weekend))?.checks).toHaveLength(0);
    });

    it('a risk reason still says no', async () => {
      await chooseTour(); // no colours from Friday
      const r = await runEveningCheck(db, { now: FRIDAY, fetchFn: offline, catalog: [] });
      expect(r.status).toBe('checked');
      if (r.status === 'checked') expect(r.result).toMatchObject({ status: 'switch', reasonCode: expect.stringMatching(/^risk_/) as string });
    });

    it('a forecast of the last hours is good enough', async () => {
      await chooseTour();
      const r = await runEveningCheck(db, { now: new Date(THURSDAY.getTime() + 2 * 3600000), fetchFn: offline, catalog: [] });
      expect(r.status).toBe('checked');
    });

    it('loads the plan first: the service limit for the many others does not block the check', async () => {
      await chooseTour();
      await fridayColours();
      let calls = 0;
      const limited = async (url: string) => (++calls === 1 ? weatherFetch()(url) : { ok: false, status: 429, json: async () => ({ error: true, reason: 'Minutely API request limit exceeded.' }) });
      const r = await runEveningCheck(db, { now: FRIDAY, fetchFn: limited, catalog: [] });
      expect(r.status).toBe('checked');
      if (r.status === 'checked') {
        expect(r.result.status).toBe('holds');
        expect(r.weather.error).toContain('Wetterdienst');
        expect(r.weather.error).not.toContain('limit exceeded');
      }
    });
  });

  describe('ski areas report what is open', () => {
    // Friday evening (the evening check) and Saturday morning, for the ski area of the test list.
    const report = (status: 'open' | 'closed', checkedAt: string, km: number) => async () => ({
      ok: true,
      json: async () => ({
        resorts: [
          {
            id: 'flumserberg',
            country: 'ch',
            name: 'Flumserberg',
            aliases: [],
            location: { lat: 47.09, lon: 9.28 },
            status,
            checked_at: checkedAt,
            lifts: { open: status === 'open' ? 16 : 0, total: 17 },
            slopes: { open_km: km, total_km: 65, open_km_estimated: false },
            snow: { mountain_cm: 80, valley_cm: 20, fresh_cm: 0 },
          },
        ],
      }),
    });
    const onlySki = { ...profile, activities: { ...profile.activities, ski_tour: { enabled: false, level: 1 as const }, snowshoe: { enabled: false, level: 1 as const }, photo: { enabled: false, level: 1 as const } } };
    const flumserberg = (p: { suggestions: Suggestion[]; planB?: Suggestion | undefined }) => [...p.suggestions, ...(p.planB ? [p.planB] : [])].find((s) => s.candidateId === 'flumserberg');

    it('the report is stored with the suggestion; little open ranks lower', async () => {
      await seed();
      await saveProfile(db, onlySki);
      const good = flumserberg((await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], resortFetch: report('open', '2026-12-03T13:41:00+01:00', 60) })).plan)!;
      expect(good.resort).toMatchObject({ liftsOpen: 16, liftsTotal: 17, kmOpen: 60, kmTotal: 65 });
      await db.settings.delete('resortReports');
      const poor = flumserberg((await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], resortFetch: report('open', '2026-12-03T13:41:00+01:00', 3) })).plan)!;
      expect(poor.score).toBeLessThan(good.score);
    });

    it('closed on Friday: the evening check names the ski area as the reason', async () => {
      await seed();
      await saveProfile(db, onlySki);
      const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], resortFetch: report('open', '2026-12-03T13:41:00+01:00', 60) });
      const s = plan.suggestions.find((x) => x.candidateId === 'flumserberg')!;
      await choosePlan(db, plan.weekend, s.id);
      const friday = await runEveningCheck(db, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [], resortFetch: report('closed', '2026-12-04T13:41:00+01:00', 0) });
      expect(friday.status).toBe('checked');
      if (friday.status === 'checked') expect(friday.result).toMatchObject({ status: 'switch', reason: 'Das Skigebiet meldet heute geschlossen.' });
    });

    it('closed on Saturday morning: not suggested for Saturday, Sunday stays possible', async () => {
      await seed();
      await saveProfile(db, onlySki);
      const now = new Date('2026-12-05T05:30:00Z');
      const run = async (status: 'open' | 'closed') => {
        await db.settings.delete('resortReports');
        await db.weekendPlans.clear();
        await computeSuggestions(db, input, { now, fetchFn: weatherFetch(), catalog: [], resortFetch: report(status, '2026-12-05T06:20:00+01:00', status === 'open' ? 60 : 0) });
        // Drop the plan's entries, so that the place itself is evaluated.
        const plan = (await currentWeekendPlan(db, now))!;
        await db.weekendPlans.put({ ...plan, suggestions: [], planB: undefined });
        const why = await explainCandidate(db, 'flumserberg', { now, fetchFn: weatherFetch(), catalog: [], resortFetch: report(status, '2026-12-05T06:20:00+01:00', 0) });
        if (why.status !== 'evaluated') throw new Error(why.status);
        return why;
      };
      const reasonsOn = (why: Awaited<ReturnType<typeof run>>, day: 'sat' | 'sun') => why.excluded.filter((e) => e.day === day).flatMap((e) => e.reasons);
      const closed = await run('closed');
      expect(reasonsOn(closed, 'sat')).toContain('resort_closed');
      expect(reasonsOn(closed, 'sun')).not.toContain('resort_closed');
      expect(reasonsOn(await run('open'), 'sat')).not.toContain('resort_closed');
    });
  });

  describe('long weekends', () => {
    const fetchFrom = (start: string) => fakeFetch({ start, days: 14, primaryHours: 24 * 14 });
    const at = (iso: string) => new Date(iso);

    it('Christmas on a Friday is planned, with the day in the stored budget', async () => {
      await seed();
      const { plan } = await computeSuggestions(db, input, { now: at('2026-12-22T17:00:00Z'), fetchFn: fetchFrom('2026-12-19'), catalog: [] });
      expect(plan.weekend).toBe('2026-12-26');
      expect(plan.input.budget).toMatchObject({ fri: 'full', mon: 'free' });
      const { plan: onlyFriday } = await computeSuggestions(
        db,
        { ...input, budget: { sat: 'free', sun: 'free' } },
        { now: at('2026-12-22T17:00:00Z'), fetchFn: fetchFrom('2026-12-19'), catalog: [] },
      );
      expect(onlyFriday.suggestions.length).toBeGreaterThan(0);
      expect(onlyFriday.suggestions.every((s) => s.day === 'fri' && s.date === '2026-12-25')).toBe(true);
    });

    it('a chosen Friday plan passes the evening check on Thursday', async () => {
      await seed();
      const now = at('2026-12-22T17:00:00Z');
      const { plan } = await computeSuggestions(db, { ...input, budget: { sat: 'free', sun: 'free' } }, { now, fetchFn: fetchFrom('2026-12-19'), catalog: [] });
      const s = plan.suggestions.find((x) => !x.avalancheDependent)!;
      await choosePlan(db, plan.weekend, s.id);
      const r = await runEveningCheck(db, { now: at('2026-12-24T17:00:00Z'), fetchFn: fetchFrom('2026-12-21'), catalog: [] });
      expect(r.status).toBe('checked');
      if (r.status === 'checked') expect(r.result.status).toBe('holds');
    });

    it('Easter Monday belongs to the weekend before, until sunset', async () => {
      await seed();
      expect(weekendKey('2027-03-29')).toBe('2027-03-27');
      expect(await planningWeekend(db, at('2027-03-28T18:00:00Z'))).toBe('2027-03-27'); // Sunday evening: Monday is still ahead
      expect(await planningWeekend(db, at('2027-03-29T07:00:00Z'))).toBe('2027-03-27');
      expect(await planningWeekend(db, at('2027-03-29T19:00:00Z'))).toBe('2027-04-03');
      expect(await planningWeekend(db, at('2027-04-05T07:00:00Z'))).toBe('2027-04-10'); // an ordinary Monday
    });

    it('a free Monday counts for this weekend only and is not kept in the settings', async () => {
      await seed();
      const withMonday = { ...input, budget: { ...input.budget, mon: 'full' as const } };
      const { plan } = await computeSuggestions(db, withMonday, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
      expect(plan.input.budget.mon).toBe('full');
      expect(await planningWeekend(db, at('2026-12-07T08:00:00Z'))).toBe('2026-12-05');
      await saveLastInput(db, withMonday);
      expect((await getLastInput(db))?.budget).toEqual({ sat: 'full', sun: 'full' });
    });
  });

  describe('Sunday: once today is over, the next weekend', () => {
    // Sunday 2026-12-06; sunset in the centre of Switzerland about 16:35
    const SUN_EVENING = new Date('2026-12-06T17:00:00Z'); // 18:00
    const SUN_AFTERNOON = new Date('2026-12-06T15:15:00Z'); // 16:15: nothing fits in daylight any more
    const SUN_MORNING = new Date('2026-12-06T07:00:00Z'); // 08:00
    const later = () => fakeFetch({ start: '2026-12-03', days: 11, primaryHours: 24 * 7 });

    it('detects the end of the weekend at sunset', () => {
      expect(weekendOver(SUN_EVENING)).toBe(true);
      expect(weekendOver(SUN_MORNING)).toBe(false);
      expect(weekendOver(new Date('2026-12-05T20:00:00Z'))).toBe(false); // Saturday evening
    });

    it('Sunday evening without an active plan: suggestions for the next weekend', async () => {
      await seed();
      expect(await planningWeekend(db, SUN_EVENING)).toBe('2026-12-12');
      const { plan } = await computeSuggestions(db, input, { now: SUN_EVENING, fetchFn: later(), catalog: [] });
      expect(plan.weekend).toBe('2026-12-12');
      expect(plan.suggestions.length).toBeGreaterThan(0);
      expect(plan.suggestions.every((s) => s.date >= '2026-12-12')).toBe(true);
      expect((await currentWeekendPlan(db, SUN_EVENING))?.weekend).toBe('2026-12-12');
    });

    it('Sunday afternoon: nothing fits any more today → the next weekend', async () => {
      await seed();
      const { plan } = await computeSuggestions(db, input, { now: SUN_AFTERNOON, fetchFn: later(), catalog: [] });
      expect(plan.weekend).toBe('2026-12-12');
      expect((await currentWeekendPlan(db, SUN_AFTERNOON))?.weekend).toBe('2026-12-12');
    });

    it('an active plan keeps the current weekend until it is ticked off', async () => {
      await seed();
      const { plan } = await computeSuggestions(db, input, { now: SUN_MORNING, fetchFn: later(), catalog: [] });
      expect(plan.weekend).toBe('2026-12-05');
      await choosePlan(db, plan.weekend, plan.suggestions[0]!.id);
      expect((await currentWeekendPlan(db, SUN_EVENING))?.weekend).toBe('2026-12-05');
      await completePlan(db, plan.weekend, SUN_EVENING);
      expect(await planningWeekend(db, SUN_EVENING)).toBe('2026-12-12');
    });
  });

  it('evening check without a chosen plan asks to choose', async () => {
    await seed();
    await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect((await runEveningCheck(db, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] })).status).toBe('no_choice');
  });

  it('recomputing keeps the chosen plan if it still exists', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    await choosePlan(db, plan.weekend, plan.suggestions[0]!.id);
    const again = await computeSuggestions(db, input, { now: new Date(THURSDAY.getTime() + 60000), fetchFn: weatherFetch(), catalog: [] });
    expect(chosenSuggestion(again.plan)?.id).toBe(plan.suggestions[0]!.id);
  });

  it('stores a summary of why candidates were not suggested', async () => {
    await seed();
    await db.riskEntries.clear();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(plan.excludedSummary?.risk_unknown).toBe(4); // 3 tours + 1 unsignposted trail without colour
    // Languard is also too far away → not «awaiting colour»; the other three would fit.
    expect([...(plan.awaitingColour ?? [])].sort()).toEqual(['fronalpstock', 'pizol', 'schwarzhorn']);
    expect(plan.suggestions.every((s) => !s.avalancheDependent)).toBe(true);
  });

  it('summary counts only candidates without any valid option', () => {
    const ex = [
      { candidateId: 'a', day: 'sat' as const, slot: 'day' as const, reasons: ['travel_too_long' as const] },
      { candidateId: 'a', day: 'sun' as const, slot: 'day' as const, reasons: ['travel_too_long' as const, 'day_free' as const] },
      { candidateId: 'b', day: 'sat' as const, slot: 'day' as const, reasons: ['conditions_poor' as const] },
    ];
    expect(summariseExclusions(ex, new Set(['b']))).toEqual({ travel_too_long: 1 });
  });

  it('adopting an alternative from the evening check makes it the chosen Plan B', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const alt = { ...plan.suggestions[1]!, id: 'other:2026-12-05:day', candidateId: 'other' };
    await adoptAlternative(db, plan.weekend, alt);
    const stored = await db.weekendPlans.get(plan.weekend);
    expect(stored?.chosenId).toBe(alt.id);
    expect(stored?.planB?.id).toBe(alt.id);
    expect(chosenSuggestion(stored!)?.id).toBe(alt.id);
  });

  it('feedback refers to the current weekend on Sat/Sun, else the last one', () => {
    expect(feedbackWeekend('2026-12-05')).toBe('2026-12-05'); // Sat
    expect(feedbackWeekend('2026-12-06')).toBe('2026-12-05'); // Sun
    expect(feedbackWeekend('2026-12-07')).toBe('2026-12-05'); // Mon
    expect(feedbackWeekend('2026-12-11')).toBe('2026-12-05'); // Fri
  });

  it('current location snaps to a nearby saved start point, else becomes an ad-hoc start point', () => {
    const saved = profile.startPoints;
    const nearHome = { lat: 47.38, lon: 8.55 };
    expect(resolveStartPoint(HERE, saved, nearHome)).toMatchObject({ startPoint: { id: 'home' }, adhoc: false, usedLocation: true });
    const far = { lat: 46.5, lon: 7.0 };
    expect(resolveStartPoint(HERE, saved, far)).toMatchObject({ startPoint: { id: HERE, name: 'Standort', lat: 46.5 }, adhoc: true });
    expect(resolveStartPoint(HERE, saved, undefined)).toMatchObject({ startPoint: { id: 'home' }, usedLocation: false });
    expect(resolveStartPoint('cabin', saved, nearHome)).toMatchObject({ startPoint: { id: 'cabin' }, usedLocation: false });
    expect(resolveStartPoint(HERE, [], undefined).startPoint).toBeUndefined();
  });

  it('an ad-hoc start point is stored with the plan and used by the evening check', async () => {
    await seed();
    const here = { id: HERE, name: 'Standort', lat: 47.05, lon: 9.0 };
    const { plan } = await computeSuggestions(db, { ...input, startPointId: HERE }, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [], extraStartPoint: here });
    expect(plan.startPoint).toEqual(here);
    expect(plan.suggestions.length).toBeGreaterThan(0);
    expect(plan.suggestions.every((s) => s.travel.startPointName === 'Standort' && s.travel.estimated)).toBe(true);
    await choosePlan(db, plan.weekend, plan.suggestions[0]!.id);
    const check = await runEveningCheck(db, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(check.status).toBe('checked');
  });

  it('auto-update only without plan, or once a day from the morning on', async () => {
    await seed();
    expect(needsAutoCompute(undefined, '2026-12-03', 2)).toBe(true);
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(needsAutoCompute(plan, '2026-12-03', 18)).toBe(false); // same day: stays, manual only
    expect(needsAutoCompute(plan, '2026-12-04', 3)).toBe(false); // night: not yet
    expect(needsAutoCompute(plan, '2026-12-04', 7)).toBe(true); // next morning: once
  });

  it('a plan chosen before snapshots existed keeps its card after recomputation', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const tour = plan.suggestions.find((s) => s.avalancheDependent)!;
    await db.weekendPlans.put({ ...plan, chosenId: tour.id }); // old format: id only, no snapshot
    await db.riskEntries.clear();
    const again = await computeSuggestions(db, input, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(chosenSuggestion(again.plan)?.id).toBe(tour.id);
  });

  it('a chosen plan survives recomputation even if it is no longer suggested', async () => {
    await seed();
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [] });
    const tour = plan.suggestions.find((s) => s.avalancheDependent)!;
    await choosePlan(db, plan.weekend, tour.id);
    await db.riskEntries.clear(); // Friday morning: Thursday colours no longer valid
    const again = await computeSuggestions(db, input, { now: FRIDAY, fetchFn: weatherFetch(), catalog: [] });
    expect(again.plan.suggestions.some((s) => s.id === tour.id)).toBe(false);
    expect(chosenSuggestion(again.plan)?.id).toBe(tour.id);
  });

  it('weekend key', () => {
    expect(weekendKey('2026-12-03')).toBe('2026-12-05');
    expect(weekendKey('2026-12-06')).toBe('2026-12-05'); // Sunday belongs to Saturday's plan
  });
});

describe('backup export/import', () => {
  it('round trip: export → import (replace) restores everything', async () => {
    await seed();
    await saveFeedback(db, { weekend: '2026-12-05', implemented: true, fittingSuggestions: 2, strictness: 'too_easy' });
    const backup = await exportData(db);
    expect(backup.format).toBe(BACKUP_FORMAT);
    const text = JSON.stringify(backup);

    const other = new PlannerDB(`test-restore-${n++}`);
    await other.open();
    await saveCandidate(other, { ...candidates[0]!, id: 'leftover' });
    const res = await importJson(other, text, 'replace');
    expect(res.ok).toBe(true);
    expect(await getProfile(other)).toEqual(profile);
    expect((await listCandidates(other)).map((c) => c.id).sort()).toEqual(candidates.map((c) => c.id).sort());
    expect(await other.riskEntries.count()).toBe(4);
    expect(await listFeedback(other)).toHaveLength(1);
    await other.delete();
  });

  it('marks on catalogue entries are part of the backup; an older file without them leaves them alone', async () => {
    await db.catalogState.put({ id: 'route-1', favorite: true, done: true });
    const backup = await exportData(db);
    const other = new PlannerDB(`test-marks-${n++}`);
    await other.open();
    await other.catalogState.put({ id: 'route-2', hidden: true });
    const { catalogState: _marks, ...older } = backup;
    await importJson(other, JSON.stringify(older), 'replace');
    expect((await other.catalogState.toArray()).map((s) => s.id)).toEqual(['route-2']);
    await importJson(other, JSON.stringify(backup), 'replace');
    expect(await other.catalogState.toArray()).toEqual([{ id: 'route-1', favorite: true, done: true }]);
    await other.delete();
  });

  it('reminds of the backup once there is something to lose', async () => {
    expect(await isBackupDue(db, THURSDAY)).toBe(false);
    await saveFeedback(db, { weekend: '2026-11-28', implemented: true, fittingSuggestions: 2, strictness: 'fitting' });
    expect(await isBackupDue(db, THURSDAY)).toBe(true);
    await snoozeBackup(db, THURSDAY);
    expect(await isBackupDue(db, FRIDAY)).toBe(false);
    await markBackedUp(db, THURSDAY);
    const later = new Date(THURSDAY.getTime() + 40 * 24 * 3600000);
    expect(await isBackupDue(db, later)).toBe(false); // nothing new since
    await saveFeedback(db, { weekend: '2026-12-05', implemented: true, fittingSuggestions: 1, strictness: 'fitting' });
    expect(await isBackupDue(db, later)).toBe(true);
  });

  it('merge keeps existing data', async () => {
    await saveCandidate(db, { ...candidates[0]!, id: 'mine' });
    const res = await importJson(db, JSON.stringify([candidates[1]]), 'merge');
    expect(res.ok).toBe(true);
    expect((await listCandidates(db)).map((c) => c.id).sort()).toEqual(['laax', 'mine']);
  });

  it('a minimal candidate list gets ids and defaults', () => {
    const r = validateImport({
      candidates: [
        {
          name: 'Rigi Kulm',
          kind: 'photo_spot',
          valley: { lat: 47.0856, lon: 8.4419, elevation: 440 },
          summit: { lat: 47.0567, lon: 8.485, elevation: 1797 },
          durationHours: 1.5,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.data.candidates[0]!;
      expect(c.id).toMatch(/^c-/);
      expect(c).toMatchObject({ done: false, active: true, travelMinutes: {} });
    }
  });

  it('rejects invalid data with understandable messages', () => {
    const r = validateImport([{ name: '', kind: 'bike', valley: { lat: 200, lon: 9, elevation: 1 }, durationHours: 0 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const all = r.errors.join('\n');
      expect(all).toContain('Name fehlt');
      expect(all).toContain('Typ muss');
      expect(all).toContain('Breitengrad');
      expect(all).toContain('summit');
      expect(all).toContain('Dauer');
    }
  });

  it('tours need elevation gain; links must be http(s)', () => {
    const base = { ...candidates.find((c) => c.id === 'pizol')!, link: 'javascript:alert(1)' };
    const { elevationGain: _drop, ...noGain } = base;
    const r = validateImport([noGain]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join()).toContain('Höhenmeter fehlen');
      expect(r.errors.join()).toContain('Link muss');
    }
  });

  it('accepts an optional parking point and rejects a broken one', () => {
    const ok = validateImport([{ ...candidates[0]!, parking: { lat: 47.09, lon: 9.28 } }]);
    expect(ok.ok && ok.data.candidates[0]?.parking).toEqual({ lat: 47.09, lon: 9.28 });
    expect(validateImport([{ ...candidates[0]!, parking: { lat: 'x' } }]).ok).toBe(false);
  });

  it('rejects invalid risk colours (no own risk values can be smuggled in)', () => {
    const r = validateImport({
      format: BACKUP_FORMAT,
      version: 1,
      candidates: [candidates[2]],
      riskEntries: [{ candidateId: candidates[2]!.id, color: 'yellow', date: '2026-12-03' }],
    });
    expect(r.ok).toBe(false);
  });

  it('rejects non-JSON and unknown formats', async () => {
    expect((await importJson(db, 'not json', 'merge')).ok).toBe(false);
    expect(validateImport({ format: 'other' }).ok).toBe(false);
    expect(validateImport({ format: BACKUP_FORMAT, version: 99 }).ok).toBe(false);
  });

  it('duplicate ids are reported', () => {
    const r = validateImport([candidates[0], candidates[0]]);
    expect(r.ok).toBe(false);
  });
});

describe('catalogue', () => {
  it('applies the user markings (favourite, done, hidden)', async () => {
    const { getCatalog, setCatalogState, getCandidate, copyToOwn } = await import('./catalog');
    const entry = { ...candidates.find((c) => c.id === 'pizol')!, id: 'sac-ski-x', source: 'swisstopo/SAC' };
    await setCatalogState(db, 'sac-ski-x', { favorite: true });
    await setCatalogState(db, 'sac-ski-x', { done: true });
    let cat = await getCatalog(db, [entry]);
    expect(cat[0]).toMatchObject({ favorite: true, done: true, active: true });
    await setCatalogState(db, 'sac-ski-x', { hidden: true });
    cat = await getCatalog(db, [entry]);
    expect(cat[0]?.active).toBe(false);
    expect((await getCandidate(db, 'sac-ski-x', [entry]))?.name).toBe(entry.name);
    const own = copyToOwn(entry, 'own-1');
    expect(own.source).toBeUndefined();
    expect(own.note).toMatch(/Übernommen aus: swisstopo\/SAC/);
  });

  it('suggestions can come from the catalogue only; at most 5 tours ask for a colour', async () => {
    await saveProfile(db, profile);
    const tours = Array.from({ length: 8 }, (_, i) => ({
      ...candidates.find((c) => c.id === 'pizol')!,
      id: `sac-ski-${i}`,
      name: `Tour ${i}`,
      summit: { lat: 46.97 + i * 0.02, lon: 9.39, elevation: 2800 },
      source: 'swisstopo/SAC',
      done: false,
    }));
    const resorts = candidates.filter((c) => c.kind === 'ski_resort').map((c) => ({ ...c, id: `ski-${c.id}`, source: 'Skigebiete (eingebaut)' }));
    const { plan } = await computeSuggestions(db, input, { now: THURSDAY, fetchFn: weatherFetch(), catalog: [...tours, ...resorts] });
    expect(plan.suggestions.length).toBeGreaterThan(0);
    expect(plan.suggestions.every((s) => s.candidateId.startsWith('ski-') || s.candidateId.startsWith('sac-'))).toBe(true);
    expect(plan.suggestions.some((s) => s.avalancheDependent)).toBe(false); // no colours → no tours
    expect(plan.awaitingColour?.length).toBe(5);
  });
});
