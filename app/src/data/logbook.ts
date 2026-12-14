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
  /** Area (see engine/areas.ts), set when the SLF regions are known. */
  area?: string;
  /** Two days with a night in a hut. */
  hut?: boolean;
}

export interface LogTotals {
  done: number;
  elevationGain: number;
  perActivity: Partial<Record<Activity, number>>;
}

function chosenOf(p: WeekendPlan): Suggestion | undefined {
  if (p.chosen) return p.chosen;
  if (!p.chosenId) return undefined;
  return [...p.suggestions, ...(p.planB ? [p.planB] : []), ...(p.added ?? [])].find((s) => s.id === p.chosenId);
}

/** Newest first. Status: feedback «umgesetzt» → done; past without feedback → open; future → planned. */
export function buildLogbook(plans: readonly WeekendPlan[], feedback: readonly Feedback[], byId: ReadonlyMap<string, Candidate>, today: IsoDate): LogEntry[] {
  const fb = new Map(feedback.map((f) => [f.weekend, f]));
  const out: LogEntry[] = [];
  for (const p of plans) {
    // Ticked-off tours («Tour abschliessen») are done, whatever the feedback says.
    for (const c of p.completed ?? []) {
      const s = c.suggestion;
      const k = byId.get(s.candidateId);
      out.push({
        weekend: p.weekend,
        date: s.date,
        candidateId: s.candidateId,
        name: s.candidateName,
        activity: s.activity,
        activityLabel: s.activityLabel,
        status: 'done',
        ...(k?.elevationGain ? { elevationGain: k.elevationGain } : {}),
        ...(k ? { point: { lat: k.summit.lat, lon: k.summit.lon } } : {}),
        ...(s.overnight ? { hut: true } : {}),
      });
    }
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
      ...(s.overnight ? { hut: true } : {}),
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

/** Ski season from August to July: «2026/27». */
export function seasonOf(date: IsoDate): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const start = m >= 8 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}

export interface SeasonReview {
  season: string;
  tours: number;
  elevationGain: number;
  /** Different places (summits, trails, spots). */
  places: number;
  hutNights: number;
  /** Areas of the season, and those visited for the first time in it. */
  areas: string[];
  newAreas: string[];
}

/** What was done in a season (feedback «umgesetzt»); areas need `area` on the entries. */
export function seasonReview(entries: readonly LogEntry[], season: string): SeasonReview {
  const done = entries.filter((e) => e.status === 'done');
  const inSeason = done.filter((e) => seasonOf(e.date) === season);
  const before = new Set(done.filter((e) => seasonOf(e.date) < season && e.area).map((e) => e.area!));
  const areas = [...new Set(inSeason.filter((e) => e.area).map((e) => e.area!))];
  return {
    season,
    tours: inSeason.length,
    elevationGain: inSeason.reduce((a, e) => a + (e.elevationGain ?? 0), 0),
    places: new Set(inSeason.map((e) => e.candidateId)).size,
    hutNights: inSeason.filter((e) => e.hut).length,
    areas,
    newAreas: areas.filter((a) => !before.has(a)),
  };
}
