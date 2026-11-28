import { describe, expect, it } from 'vitest';
import { context } from '../engine/__fixtures__/scenario';
import { grmColour } from '../engine/grm';
import { packingList } from '../engine/packing';
import { buildRiskInfo } from '../engine/risk';
import { suggest } from '../engine/suggest';
import type { Candidate, Suggestion } from '../engine/types';
import { parseRoute } from './router';
import { sharedPlanFrom, shareUrl } from './share';
import { PACK_WORDS, decodeCompact, encodeCompact, encodeCompactPlain, fromCompact, shortShareUrl, toCompact } from './shareCompact';
import { decodeLine, encodeLine } from '../data/tracks';
import { sharedRouteCandidate } from './weekend/SharedView';

const r = suggest(context());
const all: Suggestion[] = [...r.suggestions, ...(r.planB ? [r.planB] : [])];
const nav = { lat: 46.751234, lon: 9.953219, label: 'Parkplatz Tschuggen' };
const planFor = (s: Suggestion) => sharedPlanFrom(s, 'Samstag, 5.12.', [...packingList(s, undefined), 'Eigenes Ding'], nav);

/** A tour with computed risk, bulletin problems and GRM point (the longest kind of link). */
function richPlan() {
  const s = all.find((x) => x.risk.applies) ?? all[0]!;
  const c = {
    id: 't',
    name: 'T',
    kind: 'ski_tour',
    difficulty: 'WS+',
    valley: { lat: 46.5, lon: 7.5, elevation: 1500 },
    summit: { lat: 46.52, lon: 7.5, elevation: 2600 },
    durationHours: 5,
    travelMinutes: {},
    done: false,
    active: true,
  } as Candidate;
  const grm = grmColour(2, 'plus', { difficulty: 'WS+' })!;
  const risk = buildRiskInfo(c, { kind: 'known', entry: { candidateId: 't', color: grm.color, dangerLevel: 2, date: '2026-12-03', source: 'GRM (berechnet)', grm } as never }, '2026-12-05', {
    level: 2,
    subdivision: 'plus',
    region: 'CH-1',
    regionName: 'Ybrig',
    validFrom: '2026-12-04T16:00:00Z',
    validTo: '2026-12-05T16:00:00Z',
    problems: [
      { type: 'wind_slab', aspects: ['N', 'NE', 'E'], lower: 2200 },
      { type: 'gliding_snow', aspects: ['E', 'SE', 'S', 'SW', 'W'] },
    ],
  });
  return { ...planFor(s), risk };
}

describe('short share links', () => {
  it('round-trip every suggestion, packing words as numbers, own items as text', async () => {
    for (const s of all) {
      const p = planFor(s);
      const back = await decodeCompact(await encodeCompact(p));
      expect(back).toBeDefined();
      expect(back!.name).toBe(p.name);
      expect(back!.schedule).toEqual(p.schedule);
      expect(back!.packing).toEqual(p.packing);
      expect(back!.nav).toEqual({ lat: 46.75123, lon: 9.95322, label: 'Parkplatz Tschuggen' });
      // the risk is rebuilt with the same wording
      for (const k of ['label', 'dangerLabel', 'bulletinHint', 'color', 'groupNote', 'freshnessNote', 'applies', 'signposted'] as const) {
        expect(back!.risk[k], `${s.id} ${k}`).toEqual(p.risk[k]);
      }
    }
    const compact = toCompact(planFor(all[0]!)) as unknown[];
    expect((compact[11] as unknown[]).some((x) => typeof x === 'number')).toBe(true);
    expect((compact[11] as unknown[]).at(-1)).toBe('Eigenes Ding');
  });

  it('keeps computed risk, problems and the GRM point', async () => {
    const p = richPlan();
    const back = (await decodeCompact(await encodeCompact(p)))!;
    expect(back.risk.label).toBe(p.risk.label);
    expect(back.risk.dangerLabel).toBe(p.risk.dangerLabel);
    expect(back.risk.bulletinHint).toBe(p.risk.bulletinHint);
    expect(back.risk.grmNote).toBe(p.risk.grmNote);
    expect(back.risk.slf?.problems).toEqual(p.risk.slf?.problems);
    expect(back.risk.slf?.tour).toEqual(p.risk.slf?.tour);
    expect(back.risk.grm).toMatchObject({ area: p.risk.grm!.area, color: p.risk.grm!.color });
  });

  it('is much shorter than the old link', async () => {
    const p = richPlan();
    const base = 'https://fabianlieb.github.io/Weekendplanner/?view=detail&id=x';
    const old = shareUrl(p, base);
    const plain = shortShareUrl(encodeCompactPlain(p), base);
    const short = shortShareUrl(await encodeCompact(p), base);
    expect(short.startsWith('https://fabianlieb.github.io/Weekendplanner/#s=')).toBe(true);
    expect(plain.length).toBeLessThan(old.length * 0.6);
    expect(short.length).toBeLessThan(old.length * 0.4);
  });

  it('the app opens the shared view for #s=, old links still work', () => {
    expect(parseRoute('', '#s=zABC').view).toBe('shared');
    expect(parseRoute('?view=shared', '#p=abc').view).toBe('shared');
    expect(parseRoute('?view=detail&id=1', '').view).toBe('detail');
  });

  it('rejects broken data', async () => {
    expect(await decodeCompact('zNOT-DEFLATE')).toBeUndefined();
    expect(await decodeCompact('xabc')).toBeUndefined();
    expect(await decodeCompact(undefined)).toBeUndefined();
    expect(fromCompact([3, 'x'])).toBeUndefined();
    expect(fromCompact('nope')).toBeUndefined();
  });

  it('the packing word list covers every default item (append only)', () => {
    const items = new Set<string>();
    for (const s of all) for (const i of packingList(s, undefined)) items.add(i);
    for (const i of items) expect(PACK_WORDS as readonly string[]).toContain(i);
    expect(PACK_WORDS[0]).toBe('LVS');
  });
});

describe('route in share links', () => {
  it('a catalogue route travels as a short reference, an own GPX as a simplified line', async () => {
    const p = { ...planFor(all[0]!), route: { track: { layer: 'ch.swisstopo-karto.skitouren', featureId: '{0014bf39-d511-496c-a778-33b9bfb62510}' }, summit: { lat: 46.512345, lon: 7.034567 } } };
    const back = (await decodeCompact(await encodeCompact(p)))!;
    expect(back.route).toEqual({ track: p.route.track, summit: { lat: 46.51235, lon: 7.03457 } });
    const withRoute = shortShareUrl(await encodeCompact(p), 'https://x.example/');
    const without = shortShareUrl(await encodeCompact(planFor(all[0]!)), 'https://x.example/');
    expect(withRoute.length - without.length).toBeLessThan(80);

    const lines: [number, number][][] = [Array.from({ length: 400 }, (_, i) => [46.5 + i / 4000, 7.5 + Math.sin(i / 20) / 100] as [number, number])];
    const line = encodeLine(lines);
    expect(decodeLine(line).length).toBeLessThanOrEqual(61);
    expect(decodeLine(line)[0]![0]).toBeCloseTo(46.5, 4);
    const own = { ...planFor(all[0]!), route: { line, summit: { lat: 46.6, lon: 7.5 } } };
    const back2 = (await decodeCompact(await encodeCompact(own)))!;
    expect(back2.route?.line).toBe(line);
  });

  it('the shared view builds a stand-in place: catalogue reference or own line', () => {
    const base = planFor(all[0]!);
    const cat = sharedRouteCandidate({ ...base, route: { track: { layer: 'ch.astra.schneeschuhwanderwege', featureId: '192' }, summit: { lat: 47, lon: 8.7 } } })!;
    expect(cat.track).toEqual({ layer: 'ch.astra.schneeschuhwanderwege', featureId: '192' });
    expect(cat.source).toBe('ASTRA/SchweizMobil');
    expect(cat.summit).toMatchObject({ lat: 47, lon: 8.7 });
    const own = sharedRouteCandidate({ ...base, route: { line: encodeLine([[[46.5, 7.5], [46.51, 7.51], [46.52, 7.5]]]), summit: { lat: 46.51, lon: 7.51 } } })!;
    expect(own.gpx).toContain('<trkpt lat="46.510000" lon="7.510000"/>');
    expect(sharedRouteCandidate(base)).toBeUndefined();
  });
});
