import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlannerDB } from './db';
import { fetchProfile, loadProfile, profileStats, type ProfilePoint } from './elevation';

const lines: [number, number][][] = [
  [
    [46.8, 9.8],
    [46.81, 9.81],
    [46.82, 9.8],
  ],
];

describe('elevation profile', () => {
  it('asks the swisstopo service with the route in LV95 and reads the heights', async () => {
    let asked: { url: string; body: string } | undefined;
    const fake = async (url: string, init?: RequestInit) => {
      asked = { url, body: String(init?.body) };
      return { ok: true, json: async () => [{ dist: 0, alts: { COMB: 1500.4 } }, { dist: 1200.6, alts: { COMB: 1810 } }, { dist: 2400, alts: { DTM25: 1650 } }] };
    };
    const p = await fetchProfile(lines, fake);
    expect(asked!.url).toContain('profile.json?sr=2056&nb_points=200');
    const geom = JSON.parse(asked!.body);
    expect(geom.type).toBe('LineString');
    expect(geom.coordinates[0][0]).toBeGreaterThan(2_700_000);
    expect(p).toEqual([
      [0, 1500],
      [1201, 1810],
      [2400, 1650],
    ]);
  });

  it('counts ascent and descent without the model noise', () => {
    const pts: ProfilePoint[] = [
      [0, 1000],
      [100, 1002],
      [200, 999],
      [300, 1100],
      [400, 1300],
      [500, 1297],
      [600, 1200],
    ];
    expect(profileStats(pts)).toEqual({ lengthKm: 0.6, ascent: 300, descent: 100, min: 999, max: 1300, maxAt: 400 });
  });

  describe('cache', () => {
    let db: PlannerDB;
    beforeEach(async () => {
      db = new PlannerDB(`elev-${Math.random()}`);
      await db.open();
    });
    afterEach(async () => {
      db.close();
      await db.delete();
    });

    it('asks once, then from the cache; offline without copy: nothing', async () => {
      let calls = 0;
      const fake = async () => {
        calls++;
        return { ok: true, json: async () => [{ dist: 0, alts: { COMB: 1500 } }, { dist: 1000, alts: { COMB: 1700 } }] };
      };
      const now = new Date('2026-12-01T10:00:00Z');
      expect(await loadProfile(db, 'a', lines, now, fake)).toHaveLength(2);
      expect(await loadProfile(db, 'a', lines, now, fake)).toHaveLength(2);
      expect(calls).toBe(1);
      const offline = async () => {
        throw new TypeError('Failed to fetch');
      };
      expect(await loadProfile(db, 'b', lines, now, offline)).toBeUndefined();
    });
  });
});
