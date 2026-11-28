import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Candidate } from '../engine/types';
import { wgs84ToLv95 } from '../ui/geo';
import { PlannerDB } from './db';
import type { ProfilePoint } from './elevation';
import { lakeView, lineOfSight, nearLakes, type Lake } from './lakeView';
import data from './lakes.json';

const lakes = (data as unknown as { lakes: Lake[] }).lakes;

/** Straight slope from the place down to the water, with an optional ridge in between. */
const slope = (top: number, water: number, length: number, ridge?: { at: number; height: number }): ProfilePoint[] =>
  Array.from({ length: 101 }, (_, i) => {
    const d = (length * i) / 100;
    const h = top + ((water - top) * d) / length;
    return [d, ridge && Math.abs(d - ridge.at) < length / 200 ? Math.max(h, ridge.height) : h];
  });

describe('Aussicht auf den See', () => {
  it('the lake list covers the big lakes with points on the water', () => {
    const names = lakes.map((l) => l.name);
    for (const n of ['Genfersee', 'Bodensee', 'Lago Maggiore', 'Zürichsee', 'Vierwaldstättersee', 'Walensee', 'Silsersee']) expect(names).toContain(n);
    expect(lakes.find((l) => l.name === 'Walensee')).toMatchObject({ level: 420 });
    expect(lakes.every((l) => l.pts.length > 0 && l.areaKm2 >= 0.5)).toBe(true);
  });

  it('a lake below the summit is a candidate, a lake above or far away is not', () => {
    const { e, n } = wgs84ToLv95({ lat: 47.1544, lon: 9.3131 });
    const near = nearLakes({ e, n, elevation: 2262 }, lakes);
    expect(near[0]?.lake.name).toBe('Walensee');
    expect(near[0]!.targets.length).toBeGreaterThan(1);
    expect(nearLakes({ e, n, elevation: 450 }, lakes).map((c) => c.lake.name)).not.toContain('Walensee');
  });

  it('a ridge between place and water hides it; the edge of the summit area may be walked to', () => {
    expect(lineOfSight(slope(2200, 420, 4000))).toBe(true);
    expect(lineOfSight(slope(2200, 420, 4000, { at: 2000, height: 1600 }))).toBe(false);
    // a shoulder right below the top: seen from its edge (within reach and not too far down)
    const shoulder: ProfilePoint[] = slope(2200, 420, 4000).map(([d, h]) => [d, d > 0 && d <= 400 ? Math.max(h, 2120) : h]);
    expect(lineOfSight(shoulder)).toBe(true);
    // the catalogue height counts at the place when the point is a little off the top
    expect(lineOfSight(slope(2150, 420, 4000, { at: 1200, height: 1680 }))).toBe(false);
    expect(lineOfSight(slope(2150, 420, 4000, { at: 1200, height: 1680 }), 2262)).toBe(true);
  });

  describe('cache', () => {
    let db: PlannerDB;
    beforeEach(async () => {
      db = new PlannerDB(`view-${Math.random()}`);
      await db.open();
    });
    afterEach(async () => {
      db.close();
      await db.delete();
    });
    const place = { id: 'p', name: 'P', kind: 'photo_spot', valley: { lat: 47.12, lon: 9.31, elevation: 427 }, summit: { lat: 47.1544, lon: 9.3131, elevation: 2262 }, durationHours: 1, travelMinutes: {}, done: false, active: true } as Candidate;

    it('remembers the answer per place; offline is not cached', async () => {
      let calls = 0;
      const offline = () => Promise.reject(new Error('offline'));
      expect(await lakeView(db, place, offline)).toBeUndefined();
      expect(await db.viewCache.count()).toBe(0);
      const ok = () => {
        calls++;
        const pts = slope(2262, 420, 4000).map(([dist, h]) => ({ dist, alts: { COMB: h } }));
        return Promise.resolve({ ok: true, json: () => Promise.resolve(pts) });
      };
      const first = await lakeView(db, place, ok);
      expect(first?.[0]).toBe('Walensee');
      const after = calls;
      expect(await lakeView(db, place, ok)).toEqual(first);
      expect(calls).toBe(after);
    });
  });
});
