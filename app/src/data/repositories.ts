// Read/write helpers on top of the Dexie tables.

import type { Candidate, Feedback, IsoDate, PlanB, Profile, RiskColor, DangerLevel, Suggestion, WeekendInput } from '../engine/types';
import { withoutExtraDays } from '../engine/holidays';
import { normalizeProfile } from '../engine/profile';
import { MANUAL_SOURCE } from '../engine/risk';
import type { EveningCheckRecord, PlannerDB, StoredRiskEntry, WeekendPlan } from './db';

export const DEFAULT_PROFILE: Profile = {
  equipment: [],
  maxDifficulty: { ski_tour: 'WS', snowshoe: 'mittel' },
  // All sports on, most conservative level until the user sets it.
  activities: {
    ski_tour: { enabled: true, level: 1 },
    snowshoe: { enabled: true, level: 1 },
    ski: { enabled: true, level: 1 },
    photo: { enabled: true, level: 1 },
  },
  fitness: { maxElevationGain: 1200, maxHours: 6 },
  earliestStart: 5 * 60,
  startPoints: [],
};

export const DEFAULT_INPUT: Omit<WeekendInput, 'startPointId'> = {
  budget: { sat: 'full', sun: 'full' },
  maxTravelHours: 2,
  dayForm: 'normal',
  trainedGroupConfirmed: false,
};

const PROFILE_KEY = 'profile';
const LAST_INPUT_KEY = 'lastInput';

// ---------------------------------------------------------------------------
// Profile and settings

export async function getProfile(db: PlannerDB): Promise<Profile> {
  const row = await db.settings.get(PROFILE_KEY);
  // Older stored profiles (one global risk level) are migrated on read.
  return row ? normalizeProfile(row.value as Profile) : DEFAULT_PROFILE;
}

export async function hasProfile(db: PlannerDB): Promise<boolean> {
  return (await db.settings.get(PROFILE_KEY)) !== undefined;
}

export async function saveProfile(db: PlannerDB, profile: Profile): Promise<void> {
  await db.settings.put({ key: PROFILE_KEY, value: profile });
}

export async function getLastInput(db: PlannerDB): Promise<WeekendInput | undefined> {
  const row = await db.settings.get(LAST_INPUT_KEY);
  return row?.value as WeekendInput | undefined;
}

export async function saveLastInput(db: PlannerDB, input: WeekendInput): Promise<void> {
  // The red-tour confirmation is asked every time and never stored; Friday and Monday count for one weekend.
  await db.settings.put({ key: LAST_INPUT_KEY, value: { ...withoutExtraDays(input), trainedGroupConfirmed: false } });
}

// ---------------------------------------------------------------------------
// Candidates

export async function listCandidates(db: PlannerDB): Promise<Candidate[]> {
  const all = await db.candidates.toArray();
  return all.sort((a, b) => a.name.localeCompare(b.name, 'de-CH'));
}

export async function saveCandidate(db: PlannerDB, c: Candidate): Promise<void> {
  await db.candidates.put(c);
}

export async function deleteCandidate(db: PlannerDB, id: string): Promise<void> {
  await db.transaction('rw', db.candidates, db.riskEntries, async () => {
    await db.candidates.delete(id);
    await db.riskEntries.where('candidateId').equals(id).delete();
  });
}

export async function setDone(db: PlannerDB, id: string, done: boolean): Promise<void> {
  await db.candidates.update(id, { done });
}

export async function setFavorite(db: PlannerDB, id: string, favorite: boolean): Promise<void> {
  await db.candidates.update(id, { favorite });
}

export function newId(prefix = 'c'): string {
  const rnd = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${rnd}`;
}

// ---------------------------------------------------------------------------
// Risk entries (manual Skitourenguru colours)

export const riskKey = (candidateId: string, date: IsoDate) => `${candidateId}|${date}`;

/** One entry per tour and day: a new tap on the same day replaces the earlier one. */
export async function setRisk(
  db: PlannerDB,
  candidateId: string,
  date: IsoDate,
  color: RiskColor,
  dangerLevel?: DangerLevel,
  now: Date = new Date(),
): Promise<void> {
  const entry: StoredRiskEntry = {
    key: riskKey(candidateId, date),
    candidateId,
    color,
    ...(dangerLevel ? { dangerLevel } : {}),
    date,
    source: MANUAL_SOURCE,
    enteredAt: now.toISOString(),
  };
  await db.riskEntries.put(entry);
}

export async function clearRisk(db: PlannerDB, candidateId: string, date: IsoDate): Promise<void> {
  await db.riskEntries.delete(riskKey(candidateId, date));
}

export async function riskEntriesOn(db: PlannerDB, date: IsoDate): Promise<StoredRiskEntry[]> {
  return db.riskEntries.where('date').equals(date).toArray();
}

export async function listRiskEntries(db: PlannerDB): Promise<StoredRiskEntry[]> {
  return db.riskEntries.toArray();
}

/** Keep the table small: entries older than `keepDays` are of no use (they are invalid anyway). */
export async function pruneRiskEntries(db: PlannerDB, olderThan: IsoDate): Promise<number> {
  return db.riskEntries.where('date').below(olderThan).delete();
}

// ---------------------------------------------------------------------------
// Feedback and weekend plans

export async function saveFeedback(db: PlannerDB, f: Feedback): Promise<void> {
  await db.feedback.put(f);
}

export async function listFeedback(db: PlannerDB): Promise<Feedback[]> {
  return (await db.feedback.toArray()).sort((a, b) => a.weekend.localeCompare(b.weekend));
}

export async function saveWeekendPlan(db: PlannerDB, plan: WeekendPlan): Promise<void> {
  await db.weekendPlans.put(plan);
}

export async function getWeekendPlan(db: PlannerDB, weekend: IsoDate): Promise<WeekendPlan | undefined> {
  return db.weekendPlans.get(weekend);
}

export async function listWeekendPlans(db: PlannerDB): Promise<WeekendPlan[]> {
  return db.weekendPlans.orderBy('weekend').toArray();
}

export async function latestWeekendPlan(db: PlannerDB): Promise<WeekendPlan | undefined> {
  return db.weekendPlans.orderBy('weekend').last();
}

/** Removes the chosen plan of a weekend (the suggestions stay); its checks go with it. */
/**
 * «Tour abschliessen»: the chosen plan goes to the done tours of the weekend (Tourenbuch: «gemacht»),
 * the place is marked «schon gemacht», and no plan is active any more.
 */
export async function completePlan(db: PlannerDB, weekend: IsoDate, now: Date = new Date()): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  const chosen = plan?.chosen ?? (plan?.chosenId ? planEntries(plan).find((s) => s.id === plan.chosenId) : undefined);
  if (!plan || !chosen) return;
  const markedDone = await markDone(db, chosen.candidateId, true);
  const { chosenId: _id, chosen: _chosen, ...rest } = plan;
  await db.weekendPlans.put({ ...rest, checks: [], completed: [...(plan.completed ?? []), { suggestion: chosen, completedAt: now.toISOString(), markedDone }] });
}

/** «Rückgängig»: the done tour becomes the chosen plan again (only if no other plan is chosen). */
export async function reopenPlan(db: PlannerDB, weekend: IsoDate, suggestionId: string): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  const done = plan?.completed?.find((c) => c.suggestion.id === suggestionId);
  if (!plan || !done || plan.chosenId) return;
  if (done.markedDone) await markDone(db, done.suggestion.candidateId, false);
  const completed = (plan.completed ?? []).filter((c) => c !== done);
  const { completed: _c, ...rest } = plan;
  await db.weekendPlans.put({ ...rest, ...(completed.length ? { completed } : {}), chosenId: done.suggestion.id, chosen: done.suggestion });
}

/** Sets «schon gemacht» on an own entry or a catalogue entry; true if it changed. */
async function markDone(db: PlannerDB, candidateId: string, done: boolean): Promise<boolean> {
  const own = await db.candidates.get(candidateId);
  if (own) {
    if (own.done === done) return false;
    await db.candidates.put({ ...own, done });
    return true;
  }
  const state = (await db.catalogState.get(candidateId)) ?? { id: candidateId };
  if ((state.done ?? false) === done) return false;
  await db.catalogState.put({ ...state, done });
  return true;
}

export async function unchoosePlan(db: PlannerDB, weekend: IsoDate): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan) return;
  const { chosenId: _id, chosen: _chosen, ...rest } = plan;
  await db.weekendPlans.put({ ...rest, checks: [] });
}

/** Everything a weekend plan offers to choose: suggestions, Plan B and the places added from the list. */
export function planEntries(plan: WeekendPlan): (Suggestion | PlanB)[] {
  return [...plan.suggestions, ...(plan.planB ? [plan.planB] : []), ...(plan.added ?? [])];
}

/** «Entfernen» for a place added from the list (a chosen one stays as the plan's snapshot). */
export async function removeAdded(db: PlannerDB, weekend: IsoDate, suggestionId: string): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan?.added) return;
  const added = plan.added.filter((s) => s.id !== suggestionId);
  const { added: _a, ...rest } = plan;
  await db.weekendPlans.put({ ...rest, ...(added.length ? { added } : {}) });
}

export async function choosePlan(db: PlannerDB, weekend: IsoDate, suggestionId: string): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan) return;
  const chosen = [...planEntries(plan), ...(plan.chosen ? [plan.chosen] : [])].find((s) => s.id === suggestionId);
  await db.weekendPlans.put({ ...plan, chosenId: suggestionId, ...(chosen ? { chosen } : {}) });
}

export async function setPacked(db: PlannerDB, weekend: IsoDate, suggestionId: string, items: string[]): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan) return;
  await db.weekendPlans.put({ ...plan, packed: { ...(plan.packed ?? {}), [suggestionId]: items } });
}

export async function setStartChecks(db: PlannerDB, weekend: IsoDate, suggestionId: string, items: string[]): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan) return;
  await db.weekendPlans.put({ ...plan, startChecks: { ...(plan.startChecks ?? {}), [suggestionId]: items } });
}

export async function addEveningCheck(db: PlannerDB, weekend: IsoDate, check: EveningCheckRecord): Promise<void> {
  const plan = await db.weekendPlans.get(weekend);
  if (!plan) return;
  await db.weekendPlans.put({ ...plan, checks: [...plan.checks, check] });
}
