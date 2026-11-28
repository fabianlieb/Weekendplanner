import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { profile } from '../engine/__fixtures__/scenario';
import { POOL_CAP, selectPool } from '../engine/pool';
import type { Candidate } from '../engine/types';
import { overnightCandidates, overnightRoutes, type HutRow } from './huts';

const routes = (JSON.parse(readFileSync('public/catalog/routes.json', 'utf8')) as { entries: Candidate[] }).entries.map((e) => ({ ...e, travelMinutes: {}, done: false, active: true }));
const huts = (JSON.parse(readFileSync('public/catalog/huts.json', 'utf8')) as { huts: HutRow[] }).huts;

describe('Hüttenliste', () => {
  it('every hut refers to catalogue routes; each becomes a two-day entry', () => {
    const ids = new Set(routes.map((r) => r.id));
    expect(huts.length).toBeGreaterThan(100);
    for (const h of huts) for (const ref of [h.ski, h.snowshoe]) if (ref) expect(ids.has(ref.approach) && (!ref.tour || ids.has(ref.tour))).toBe(true);
    const two = overnightCandidates(huts, routes);
    expect(two.length).toBe(huts.reduce((n, h) => n + (h.ski ? 1 : 0) + (h.snowshoe ? 1 : 0), 0));
    // every entry has a grade or steepness, so the risk can be computed (else: not suggested)
    expect(two.every((c) => c.difficulty || c.steep)).toBe(true);
    const lidernen = two.find((c) => c.id.startsWith('hut-') && c.name.startsWith('Lidernenhütte SAC'));
    expect(lidernen?.overnight?.approach.name).toMatch(/^Lidernenhütte SAC – /);
    const parts = overnightRoutes(lidernen!);
    expect(parts?.approach.summit.elevation).toBe(lidernen!.overnight!.hut.elevation);
  });

  it('two-day entries have their own share of the pool and do not push out day tours', () => {
    const two = overnightCandidates(huts, routes);
    const start = { id: 'home', name: 'Zuhause', lat: 46.95, lon: 8.7 };
    const pool = selectPool({ own: [], catalog: [...routes, ...two], profile: { ...profile, maxDifficulty: { ski_tour: 'S', snowshoe: 'schwer' } }, startPoint: start, maxTravelHours: 3, dayForm: 'normal' });
    expect(pool.filter((c) => c.overnight).length).toBe(POOL_CAP.overnight);
    expect(pool.filter((c) => c.kind === 'ski_tour' && !c.overnight).length).toBe(POOL_CAP.ski_tour);
  });
});
