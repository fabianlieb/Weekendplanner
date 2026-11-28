import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { describe, expect, it } from 'vitest';
import { PlannerDB } from '../data/db';
import { SEED_CANDIDATES } from '../data/seed';
import { planDescription } from '../ui/description';
import { navigationTarget } from '../ui/geo';
import { buildWeather, context, goodWeather, SAT } from './__fixtures__/scenario';
import { photoAccess, winterWalkMinutes } from './photoAccess';
import { evaluateOptions } from './suggest';
import type { Candidate } from './types';

const base = { done: false, active: true, travelMinutes: { home: 60 } } as const;
// The start-list entry as it was stored before: «15 min» from Walenstadt (the fog-sea valley point).
const oldChaeserrugg: Candidate = {
  ...base,
  id: 'seed-chaeserrugg',
  name: 'Chäserrugg',
  kind: 'photo_spot',
  valley: { lat: 47.1236, lon: 9.3122, elevation: 427 },
  summit: { lat: 47.1544, lon: 9.3131, elevation: 2262 },
  durationHours: 1.5,
  approachMinutes: 15,
};
const uetliberg = { ...SEED_CANDIDATES.find((c) => c.id === 'seed-uetliberg')!, travelMinutes: { home: 20 } };
/** Only these places, with good weather. */
const only = (...cs: Candidate[]) => context({ candidates: cs, weather: buildWeather(cs, goodWeather) });

describe('Zugang zum Fotospot', () => {
  it('on foot: the walk is computed from distance and height; 15 min for 1800 m up is not taken', () => {
    expect(winterWalkMinutes(oldChaeserrugg.valley, oldChaeserrugg.summit)).toBeGreaterThan(6 * 60);
    expect(photoAccess(oldChaeserrugg)).toEqual({ ok: false, reason: 'approach_too_long' });
    const r = evaluateOptions(only(oldChaeserrugg));
    expect(r.valid).toHaveLength(0);
    expect(r.excluded.every((e) => e.reasons.includes('approach_too_long'))).toBe(true);
    // a parking right below the spot: the stored walk counts
    const near = { ...oldChaeserrugg, parking: { lat: 47.1525, lon: 9.3131 } };
    expect(photoAccess(near)).toMatchObject({ ok: true, kind: 'walk', approach: 15 });
  });

  it('by mountain railway: without first ascent and last descent it is not suggested', () => {
    const lift: Candidate = { ...oldChaeserrugg, access: 'lift', parking: { lat: 47.19477, lon: 9.30925 }, approachMinutes: 10 };
    expect(photoAccess(lift)).toEqual({ ok: false, reason: 'lift_unknown' });
    const r = evaluateOptions(only(lift));
    expect(r.excluded.every((e) => e.reasons.includes('lift_unknown'))).toBe(true);
    // lift from 08:30 to 16:30: no sunrise (about 08:00) and no sunset light in December
    const day: Candidate = { ...lift, lift: { first: 8 * 60 + 30, last: 16 * 60 + 30, rideMinutes: 25 } };
    const r2 = evaluateOptions(only(day));
    expect(r2.valid).toHaveLength(0);
    expect(r2.excluded.every((e) => e.reasons.includes('lift_closed'))).toBe(true);
  });

  it('by train with a timetable that fits: ride up and down are in the schedule, navigation to the valley station', () => {
    const r = evaluateOptions(only(uetliberg));
    const morning = r.valid.find((o) => o.option.slot === 'morning' && o.option.date === SAT)!;
    expect(morning).toBeDefined();
    const kinds = morning.suggestion.schedule.map((i) => i.kind);
    expect(kinds.slice(0, 3)).toEqual(['depart', 'lift', 'spot']);
    expect(morning.suggestion.schedule.find((i) => i.label === 'Talfahrt')).toBeDefined();
    expect(navigationTarget(uetliberg)).toEqual({ point: uetliberg.parking, label: 'Talstation' });
    expect(planDescription(morning.suggestion, uetliberg)).toContain('Mit der Bahn hinauf (rund 25 Minuten), dann rund 10 Minuten zu Fuss');
  });
});

describe('Startliste im Gerät nachführen', () => {
  it('stored start-list photo spots get valley station and railway, own changes stay', async () => {
    const name = `migrate-${Math.random()}`;
    const old = new Dexie(name);
    old.version(6).stores({
      settings: 'key',
      candidates: 'id, kind, done, active',
      riskEntries: 'key, candidateId, date',
      feedback: 'weekend',
      weekendPlans: 'weekend',
      weatherCache: 'key, fetchedAt',
      catalogState: 'id',
      imageCache: 'id',
      trackCache: 'id',
      travelCache: 'id',
      profileCache: 'id',
      viewCache: 'id',
    });
    await old.open();
    await old.table('candidates').bulkPut([
      { ...oldChaeserrugg, note: 'Eigene Notiz' },
      { ...oldChaeserrugg, id: 'seed-saentis', name: 'Säntis', access: 'walk', parking: { lat: 47.25, lon: 9.34 } },
    ]);
    old.close();

    const db = new PlannerDB(name);
    await db.open();
    const c = (await db.candidates.get('seed-chaeserrugg'))!;
    expect(c).toMatchObject({ access: 'lift', parking: { lat: 47.19477, lon: 9.30925 }, approachMinutes: 10 });
    expect(c.note).toMatch(/^Chäserrugg-Bahnen ab Unterwasser\. .* Eigene Notiz$/);
    // already set by the user: unchanged
    expect(await db.candidates.get('seed-saentis')).toMatchObject({ access: 'walk', parking: { lat: 47.25, lon: 9.34 } });
    db.close();
    await db.delete();
  });
});

describe('Backup', () => {
  it('keeps access and railway times', async () => {
    const { validateCandidate, Errors } = await import('../data/backup');
    const e = new Errors();
    const c = validateCandidate({ ...uetliberg }, 'x', e);
    expect(e.list).toEqual([]);
    expect(c).toMatchObject({ access: 'lift', lift: { first: 360, last: 1380, rideMinutes: 25 } });
  });
});

describe('Vorabend-Check', () => {
  it('a chosen spot that cannot be reached any more says why', async () => {
    const { eveningCheck } = await import('./eveningCheck');
    const ok = { ...oldChaeserrugg, parking: { lat: 47.1525, lon: 9.3131 } };
    const plan = evaluateOptions(only(ok)).valid.find((o) => o.option.slot === 'morning')!.suggestion;
    const r = eveningCheck(only({ ...oldChaeserrugg, access: 'lift' }), plan);
    expect(r).toMatchObject({ status: 'switch', reasonCode: 'lift_unknown' });
    if (r.status === 'switch') expect(r.reason).toMatch(/nicht erreichbar/);
  });
});
