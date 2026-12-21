import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closedOn, matchResort, openShare, resortPenalty, resortSnow, type ResortReport } from '../engine/resort';
import { THRESHOLDS } from '../engine/thresholds';
import { resortFigures, resortLine } from '../ui/resortText';
import sample from './__fixtures__/liftradar.json';
import { PlannerDB } from './db';
import { loadResorts, parseResorts } from './resortReports';
import { CATALOG_RESORTS } from './resorts';

// LiftRadar's overview of 21 December 2026, 13:43 (excerpt).
const reports = parseResorts(sample);
const get = (id: string) => reports.find((r) => r.id === id)!;
const resort = (id: string) => CATALOG_RESORTS.find((c) => c.id === `ski-${id}`)!;
const MONDAY_EVENING = new Date('2026-12-21T17:00:00Z');

describe('reading LiftRadar', () => {
  it('keeps the Swiss areas with lifts, kilometres and snow', () => {
    expect(reports.some((r) => r.id === 'soelden')).toBe(false);
    expect(get('laax')).toMatchObject({ status: 'open', liftsOpen: 26, liftsTotal: 32, kmOpen: 77.4, kmTotal: 216, kmEstimated: true, mountainCm: 125 });
    expect(get('laax').sources).toContain('https://infosnow.ch/');
  });

  it('unknown values stay unknown', () => {
    expect(get('aletsch-arena').kmOpen).toBeUndefined();
    expect(parseResorts({ resorts: [{ id: 'x', country: 'ch', name: 'X' }, null, 'y'] })).toEqual([]);
    expect(parseResorts(undefined)).toEqual([]);
  });
});

describe('matching', () => {
  it('finds the built-in ski areas', () => {
    expect(matchResort(resort('flumserberg'), reports)?.id).toBe('flumserberg');
    expect(matchResort(resort('toggenburg'), reports)?.id).toBe('chaeserrugg');
    expect(matchResort(resort('maennlichen'), reports)?.id).toBe('grindelwald-wengen');
    expect(matchResort(resort('arosa'), reports)?.id).toBe('arosa');
    expect(matchResort(resort('lenzerheide'), reports)?.id).toBe('lenzerheide');
  });

  it('own entries by name in the area or right at a station', () => {
    const own = { ...resort('jakobshorn'), id: 'c-123' };
    expect(matchResort(own, reports)?.id).toBe('jakobshorn');
    expect(matchResort({ ...own, name: 'Mein Hausberg' }, reports)?.id).toBe('jakobshorn');
  });

  it('nothing rather than a wrong neighbour', () => {
    expect(matchResort(resort('savognin'), reports)).toBeUndefined();
    expect(matchResort(resort('stoos'), reports)).toBeUndefined();
    expect(matchResort({ ...resort('laax'), kind: 'ski_tour' }, reports)).toBeUndefined();
  });
});

describe('effect on the ranking', () => {
  const t = THRESHOLDS.resort;
  const open = (km: number): ResortReport => ({ ...get('flumserberg'), kmOpen: km, kmTotal: 100 });
  it('little open costs points, most of it open none', () => {
    expect(openShare(open(25))).toBe(0.25);
    expect(resortPenalty(open(80))).toBe(0);
    expect(resortPenalty(open(5))).toBe(t.littleOpenPenalty);
    expect(resortPenalty(open(30))).toBeGreaterThan(0);
    expect(resortPenalty(get('diavolezza-lagalb'))).toBe(t.closedPenalty);
    expect(resortPenalty(undefined)).toBe(0);
  });
  it('closed counts as closed only on the day of the report', () => {
    expect(closedOn(get('diavolezza-lagalb'), '2026-12-21')).toBe(true);
    expect(closedOn(get('diavolezza-lagalb'), '2026-12-26')).toBe(false);
    expect(closedOn(get('laax'), '2026-12-21')).toBe(false);
  });
});

describe('wording', () => {
  it('one line for the cards', () => {
    expect(resortLine(get('flumserberg'))).toBe('16/17 Lifte · ca. 54/65 km Pisten offen');
    expect(resortLine(get('aletsch-arena'))).toBe('33/35 Lifte offen');
    expect(resortLine(get('diavolezza-lagalb'))).toMatch(/^Meldet geschlossen \(Stand Mo/);
  });
  it('key figures; implausible snow (less on the mountain than in the valley) is left out', () => {
    expect(resortFigures(get('laax')).map((f) => f.value)).toEqual(['26/32', '77/216 km', '125 cm']);
    expect(resortSnow(get('elsigen-metsch'))).toBeUndefined();
    expect(resortFigures(get('elsigen-metsch'))).toHaveLength(2);
  });
});

describe('loading', () => {
  let db: PlannerDB;
  let n = 0;
  beforeEach(async () => {
    db = new PlannerDB(`resorts-${n++}`);
    await db.open();
  });
  afterEach(() => db.delete());

  it('asks at most once an hour and uses the last copy offline, but not an old one', async () => {
    let calls = 0;
    const online = async () => (calls++, { ok: true, json: async () => sample as unknown });
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect((await loadResorts(db, { now: MONDAY_EVENING, fetchFn: online })).length).toBeGreaterThan(10);
    await loadResorts(db, { now: new Date(MONDAY_EVENING.getTime() + 30 * 60000), fetchFn: online });
    expect(calls).toBe(1);
    const hours = (h: number) => new Date(MONDAY_EVENING.getTime() + h * 3600000);
    expect((await loadResorts(db, { now: hours(12), fetchFn: offline })).length).toBeGreaterThan(10);
    expect(await loadResorts(db, { now: hours(60), fetchFn: offline })).toEqual([]);
  });
});
