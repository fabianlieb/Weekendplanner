// Tourenbuch: the plans you chose, weekend by weekend, with the result from your feedback.

import type { Activity, Candidate, Feedback, IsoDate, Suggestion } from '../engine/types';
import type { WeekendPlan } from './db';

export type LogStatus = 'done' | 'not_done' | 'open' | 'planned';

export interface LogEntry {
  weekend: IsoDate;
  date: IsoDate;
  candidateId: string;
  name: string;
  activity: Activity;
  activityLabel: string;
  status: LogStatus;
  elevationGain?: number;
  /** Summit or spot, for the map. */
  point?: { lat: number; lon: number };
  /** «passt» / «passt nicht» from the feedback, if rated. */
  fits?: boolean;
}

export interface LogTotals {
  done: number;
  elevationGain: number;
  perActivity: Partial<Record<Activity, number>>;
}

function chosenOf(p: WeekendPlan): Suggestion | undefined {
  if (p.chosen) return p.chosen;
  if (!p.chosenId) return undefined;
  return [...p.suggestions, ...(p.planB ? [p.planB] : [])].find((s) => s.id === p.chosenId);
}

/** Newest first. Status: feedback «umgesetzt» → done; past without feedback → open; future → planned. */
export function buildLogbook(plans: readonly WeekendPlan[], feedback: readonly Feedback[], byId: ReadonlyMap<string, Candidate>, today: IsoDate): LogEntry[] {
  const fb = new Map(feedback.map((f) => [f.weekend, f]));
  const out: LogEntry[] = [];
  for (const p of plans) {
    const s = chosenOf(p);
    if (!s) continue;
    const f = fb.get(p.weekend);
    const c = byId.get(s.candidateId);
    const status: LogStatus = f ? (f.implemented ? 'done' : 'not_done') : s.date < today ? 'open' : 'planned';
    const rating = f?.ratings?.find((r) => r.candidateId === s.candidateId);
    out.push({
      weekend: p.weekend,
      date: s.date,
      candidateId: s.candidateId,
      name: s.candidateName,
      activity: s.activity,
      activityLabel: s.activityLabel,
      status,
      ...(c?.elevationGain ? { elevationGain: c.elevationGain } : {}),
      ...(c ? { point: { lat: c.summit.lat, lon: c.summit.lon } } : {}),
      ...(rating ? { fits: rating.fits } : {}),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function logTotals(entries: readonly LogEntry[]): LogTotals {
  const done = entries.filter((e) => e.status === 'done');
  const perActivity: Partial<Record<Activity, number>> = {};
  for (const e of done) perActivity[e.activity] = (perActivity[e.activity] ?? 0) + 1;
  return { done: done.length, elevationGain: done.reduce((a, e) => a + (e.elevationGain ?? 0), 0), perActivity };
}
