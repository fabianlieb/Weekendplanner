import { describe, expect, it } from 'vitest';
import { context, freshRisks, SAT, SUN } from './__fixtures__/scenario';
import { evaluateOptions, suggest } from './suggest';
import { needsAutoCompute } from '../data/planner';
import type { WeekendPlan } from '../data/db';

describe('Planen am Wochenende selbst', () => {
  it('Saturday evening: only Sunday is suggested; Saturday options are «heute zu spät»', () => {
    const ctx = context({ today: SAT, nowMinutes: 21 * 60 });
    const r = suggest(ctx);
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect([...r.suggestions, ...(r.planB ? [r.planB] : [])].every((s) => s.date === SUN)).toBe(true);
    const sat = evaluateOptions(ctx).excluded.filter((e) => e.day === 'sat');
    expect(sat.some((e) => e.reasons.includes('too_late_today'))).toBe(true);
  });

  it('Saturday late morning: a tour still fits by starting later', () => {
    const early = evaluateOptions(context({ today: SAT, riskEntries: freshRisks(SAT) })).valid.find((o) => o.option.activity === 'ski_tour' && o.option.date === SAT)!;
    const late = evaluateOptions(context({ today: SAT, riskEntries: freshRisks(SAT), nowMinutes: 8 * 60 })).valid.find((o) => o.option.candidate.id === early.option.candidate.id && o.option.date === SAT && o.option.slot === 'day');
    expect(late).toBeDefined();
    expect(late!.suggestion.schedule[0]!.time).toBeGreaterThanOrEqual(8 * 60 + 20);
  });

  it('Thursday: «now» does not limit the weekend', () => {
    const a = suggest(context()).suggestions.map((s) => s.id);
    const b = suggest(context({ nowMinutes: 22 * 60 })).suggestions.map((s) => s.id);
    expect(b).toEqual(a);
  });

  it('without a chosen plan the app computes again once a suggestion is over', () => {
    const r = suggest(context());
    const plan = { weekend: SAT, createdAt: '', computedOn: SAT, input: context().input, suggestions: r.suggestions, checks: [] } as WeekendPlan;
    const firstSat = r.suggestions.find((s) => s.date === SAT);
    expect(needsAutoCompute(plan, SAT, 5, 5 * 60)).toBe(firstSat ? firstSat.schedule[0]!.time < 5 * 60 : false);
    expect(needsAutoCompute(plan, SAT, 21, 21 * 60)).toBe(r.suggestions.some((s) => s.date === SAT));
    expect(needsAutoCompute(plan, SUN, 8, 8 * 60)).toBe(true);
    // with a chosen plan: only the daily update
    expect(needsAutoCompute({ ...plan, chosenId: r.suggestions[0]!.id }, SAT, 21, 21 * 60)).toBe(false);
  });
});
