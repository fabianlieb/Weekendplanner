import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { context } from '../engine/__fixtures__/scenario';
import { suggest } from '../engine/suggest';
import type { Candidate, Feedback } from '../engine/types';
import { PlannerDB, type WeekendPlan } from './db';
import { buildLogbook, logTotals } from './logbook';
import { loadPreferences, resetLearning } from './planner';
import { unchoosePlan } from './repositories';

const r = suggest(context());
const [a, b, c] = r.suggestions;

const plan = (weekend: string, chosen = a!, extra: Partial<WeekendPlan> = {}): WeekendPlan =>
  ({
    weekend,
    createdAt: `${weekend}T10:00:00Z`,
    computedOn: weekend,
    input: context().input,
    suggestions: r.suggestions,
    checks: [],
    chosenId: chosen.id,
    chosen: { ...chosen, date: weekend },
    ...extra,
  }) as WeekendPlan;

const cand = (id: string, gain: number): Candidate =>
  ({ id, name: id, kind: 'ski_tour', valley: { lat: 46.5, lon: 9, elevation: 1500 }, summit: { lat: 46.52, lon: 9, elevation: 2500 }, elevationGain: gain, durationHours: 5, travelMinutes: {}, done: false, active: true }) as Candidate;

describe('Tourenbuch', () => {
  it('lists chosen plans newest first with their result from the feedback', () => {
    const plans = [plan('2026-11-21', a!), plan('2026-11-28', b!), plan('2026-12-05', c!), { ...plan('2026-12-12'), chosenId: undefined, chosen: undefined } as WeekendPlan];
    const feedback: Feedback[] = [
      { weekend: '2026-11-21', implemented: true, fittingSuggestions: 2, ratings: [{ suggestionId: a!.id, candidateId: a!.candidateId, activity: a!.activity, fits: true }] },
      { weekend: '2026-11-28', implemented: false, fittingSuggestions: 1 },
    ];
    const byId = new Map([[a!.candidateId, cand(a!.candidateId, 1100)]]);
    const log = buildLogbook(plans, feedback, byId, '2026-12-03');
    expect(log.map((e) => [e.weekend, e.status])).toEqual([
      ['2026-12-05', 'planned'],
      ['2026-11-28', 'not_done'],
      ['2026-11-21', 'done'],
    ]);
    expect(log[2]).toMatchObject({ elevationGain: 1100, fits: true, point: { lat: 46.52, lon: 9 } });
    const t = logTotals(log);
    expect(t).toMatchObject({ done: 1, elevationGain: 1100 });
    expect(t.perActivity[a!.activity]).toBe(1);
  });

  it('a past plan without feedback is «ohne Rückmeldung»', () => {
    expect(buildLogbook([plan('2026-11-21')], [], new Map(), '2026-12-03')[0]!.status).toBe('open');
  });
});

describe('Präferenzen: reset of the learning', () => {
  let db: PlannerDB;
  beforeEach(async () => {
    db = new PlannerDB(`log-${Math.random()}`);
    await db.open();
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('only weekends after the reset count', async () => {
    await db.weekendPlans.put(plan('2026-11-21', a!));
    await db.weekendPlans.put(plan('2026-11-28', a!));
    const before = await loadPreferences(db, [], '2026-12-05');
    expect(before.signals).toBe(2);
    await resetLearning(db, '2026-11-30');
    const after = await loadPreferences(db, [], '2026-12-05');
    expect(after.signals).toBe(0);
    expect(after.candidate).toEqual({});
  });
});

describe('Plan entfernen', () => {
  let db: PlannerDB;
  beforeEach(async () => {
    db = new PlannerDB(`unchoose-${Math.random()}`);
    await db.open();
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('removes the chosen plan and its checks, keeps the suggestions', async () => {
    await db.weekendPlans.put(plan('2026-12-05', a!, { checks: [{ checkedAt: '2026-12-04T18:00:00Z', date: '2026-12-04', status: 'holds' }] }));
    await unchoosePlan(db, '2026-12-05');
    const p = (await db.weekendPlans.get('2026-12-05'))!;
    expect(p.chosenId).toBeUndefined();
    expect(p.chosen).toBeUndefined();
    expect(p.checks).toEqual([]);
    expect(p.suggestions.length).toBe(r.suggestions.length);
  });
});

describe('Tour abschliessen', () => {
  let db: PlannerDB;
  beforeEach(async () => {
    db = new PlannerDB(`complete-${Math.random()}`);
    await db.open();
  });
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('ticks the plan off: Tourenbuch «gemacht», place «schon gemacht», no active plan; undo restores', async () => {
    const { completePlan, reopenPlan } = await import('./repositories');
    const { needsAutoCompute } = await import('./planner');
    await db.weekendPlans.put(plan('2026-12-05', a!, { checks: [{ checkedAt: 'x', date: '2026-12-04', status: 'holds' }] }));
    await completePlan(db, '2026-12-05', new Date('2026-12-05T15:00:00Z'));
    const p = (await db.weekendPlans.get('2026-12-05'))!;
    expect(p.chosenId).toBeUndefined();
    expect(p.completed?.map((c) => c.suggestion.id)).toEqual([a!.id]);
    expect((await db.catalogState.get(a!.candidateId))?.done).toBe(true);
    // no active plan: the app may suggest the rest of the weekend again
    expect(needsAutoCompute({ ...p, suggestions: [{ ...b!, date: '2026-12-05' }] }, '2026-12-05', 21, 21 * 60)).toBe(true);
    const log = buildLogbook([p], [], new Map(), '2026-12-05');
    expect(log[0]).toMatchObject({ candidateId: a!.candidateId, status: 'done' });

    await reopenPlan(db, '2026-12-05', a!.id);
    const back = (await db.weekendPlans.get('2026-12-05'))!;
    expect(back.chosenId).toBe(a!.id);
    expect(back.completed).toBeUndefined();
    expect((await db.catalogState.get(a!.candidateId))?.done).toBe(false);
  });

  it('a second tour of the weekend can be chosen and ticked off too', async () => {
    const { completePlan, choosePlan } = await import('./repositories');
    await db.weekendPlans.put(plan('2026-12-05', a!));
    await completePlan(db, '2026-12-05');
    await choosePlan(db, '2026-12-05', b!.id);
    await completePlan(db, '2026-12-05');
    const p = (await db.weekendPlans.get('2026-12-05'))!;
    expect(p.completed?.map((c) => c.suggestion.id)).toEqual([a!.id, b!.id]);
    expect(buildLogbook([p], [], new Map(), '2026-12-07').filter((e) => e.status === 'done')).toHaveLength(2);
  });
});
