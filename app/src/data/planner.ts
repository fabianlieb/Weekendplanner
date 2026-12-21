// Glue between storage, weather and the engine. The screens call these functions.

import { eveningCheck, type CheckResult } from '../engine/eveningCheck';
import { hutCheck, type HutCheckResult } from '../engine/hutCheck';
import { evaluateOptions, suggest, type ScoredOption } from '../engine/suggest';
import { selectPool } from '../engine/pool';
import { getCandidate, getCatalog } from './catalog';
import { spotRadar } from '../engine/radar';
import type { Candidate, Exclusion, ExclusionReason, Feedback, IsoDate, PlanB, Profile, StartPoint, Suggestion, WeekendInput } from '../engine/types';
import { PLAN_B_REASON } from '../engine/texts';
import { THRESHOLDS } from '../engine/thresholds';
import { computeAstroDay } from '../engine/astro';
import { fullBudget, lastWeekendDay, publicHoliday, weekendDays, withoutExtraDays } from '../engine/holidays';
import { addDays, haversineKm, upcomingWeekend, weekday, zurichMinutes, zurichToday } from '../engine/util';
import type { PlannerDB, WeekendPlan } from './db';
import { ManualRiskProvider } from './manualRiskProvider';
import { addEveningCheck, getProfile, getWeekendPlan, listCandidates, listFeedback, listWeekendPlans, planEntries, saveWeekendPlan } from './repositories';
import { learnPreferences, type Preferences } from '../engine/preferences';
import { loadWeather, type WeatherLoadOptions, type WeatherMeta } from './weatherService';
import { attachRoutedTravel, type RoutingFetch } from './routing';
import { travelFor, type TravelTime } from '../engine/travel';
import { loadResorts, resortByCandidate, type ResortFetch } from './resortReports';
import { loadSnow, snowByCandidate } from './snow';
import { loadSlf, slfByCandidate, type SlfFetch } from './slf';
import { areaAt } from '../engine/areas';
import type { SlfRegion } from '../engine/slf';
import { buildLogbook } from './logbook';

export interface PlannerOptions extends WeatherLoadOptions {
  now?: Date;
  /** Catalogue entries (tests inject them; default: routes.json + built-in ski areas). */
  catalog?: readonly Candidate[];
  /** Ad-hoc start point (current location) used for this computation and stored with the plan. */
  extraStartPoint?: StartPoint;
  /** Routing services (OSRM, transport.opendata.ch); tests inject a fake. */
  routingFetch?: RoutingFetch;
  /** SLF bulletin and warning regions (tests inject a fake). */
  slfFetch?: SlfFetch;
  /** Reports of the ski areas (tests inject a fake). */
  resortFetch?: ResortFetch;
  /** Saturday of the weekend to plan; default: planningWeekend. */
  weekend?: IsoDate;
  /** data/snow.json (tests inject a fake). */
  snowFetch?: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
}

/** Start point id meaning «current location». */
export const HERE = 'here';
/** A saved start point closer than this (km) to the current location is used instead. */
export const SNAP_TO_SAVED_KM = 10;

/**
 * Resolves the start point choice: a saved start point, or the current location
 * (snapped to a nearby saved start point so its manual travel times apply).
 * Without a location, falls back to `fallbackId` or the first saved start point.
 */
export function resolveStartPoint(
  choice: string,
  saved: readonly StartPoint[],
  position: { lat: number; lon: number } | undefined,
  fallbackId?: string,
): { startPoint: StartPoint | undefined; adhoc: boolean; usedLocation: boolean } {
  if (choice !== HERE) {
    const sp = saved.find((s) => s.id === choice) ?? saved[0];
    return { startPoint: sp, adhoc: false, usedLocation: false };
  }
  if (position) {
    let nearest: StartPoint | undefined;
    let best = Infinity;
    for (const s of saved) {
      const d = haversineKm(s, position);
      if (d < best) {
        best = d;
        nearest = s;
      }
    }
    if (nearest && best <= SNAP_TO_SAVED_KM) return { startPoint: nearest, adhoc: false, usedLocation: true };
    return { startPoint: { id: HERE, name: 'Standort', lat: position.lat, lon: position.lon }, adhoc: true, usedLocation: true };
  }
  return { startPoint: saved.find((s) => s.id === fallbackId) ?? saved[0], adhoc: false, usedLocation: false };
}

function withStartPoint(profile: Profile, sp: StartPoint | undefined): Profile {
  if (!sp || profile.startPoints.some((s) => s.id === sp.id)) return profile;
  return { ...profile, startPoints: [...profile.startPoints, sp] };
}

/** The weekend's start point with its travel mode (weekend choice, else the start point's default, else car). */
function withTravelMode(profile: Profile, input: WeekendInput): { profile: Profile; startPoint?: StartPoint } {
  const sp0 = profile.startPoints.find((s) => s.id === input.startPointId);
  if (!sp0) return { profile };
  // Weekend choice («Anpassen»), else the preference, else an older per-start-point setting, else car.
  const sp: StartPoint = { ...sp0, mode: input.travelMode ?? profile.travelMode ?? sp0.mode ?? 'car' };
  const startPoints = profile.startPoints.map((s) => (s.id === sp.id ? sp : s));
  // No trains before the first departures: public transport never starts earlier.
  const earliestStart = sp.mode === 'transit' ? Math.max(profile.earliestStart, THRESHOLDS.routing.transitFirstDeparture) : profile.earliestStart;
  return { profile: { ...profile, startPoints, earliestStart }, startPoint: sp };
}

interface RoutingRun {
  now: Date;
  date: IsoDate;
  routingFetch?: RoutingFetch;
}

/**
 * Candidate pool with routed travel times. Car: cached times for all places (cheap) so the
 * pre-selection uses them, then one request for the pool's missing times. Public transport:
 * cached times only; `withTransit` looks up the likely suggestions afterwards.
 */
async function routedPool(
  db: PlannerDB,
  args: Omit<Parameters<typeof selectPool>[0], 'startPoint'>,
  startPoint: StartPoint | undefined,
  run: RoutingRun,
): Promise<Candidate[]> {
  if (!startPoint) return selectPool(args);
  const ro = { now: run.now, ...(run.routingFetch ? { fetchFn: run.routingFetch } : {}) };
  const isCar = (startPoint.mode ?? 'car') === 'car';
  const own = isCar ? await attachRoutedTravel(db, args.own, startPoint, ro) : args.own;
  const catalog = isCar ? await attachRoutedTravel(db, args.catalog, startPoint, ro) : args.catalog;
  const pool = selectPool({ ...args, own, catalog, startPoint });
  return attachRoutedTravel(db, pool, startPoint, { ...ro, fetchMissing: isCar, date: run.date });
}

/** Learned preferences: ratings from feedback and the plans chosen on earlier weekends. */
export async function loadPreferences(db: PlannerDB, feedback: readonly Feedback[], currentWeekend: IsoDate): Promise<Preferences> {
  const plans = await listWeekendPlans(db);
  // «Gelerntes zurücksetzen» in Präferenzen: only signals from weekends after the reset count.
  const since = ((await db.settings.get(LEARNING_SINCE_KEY))?.value as IsoDate | undefined) ?? '';
  const choices = plans
    .filter((p) => p.weekend !== currentWeekend && p.weekend > since)
    .flatMap((p) => [p.chosen ?? (p.chosenId ? findSuggestion(p, p.chosenId) : undefined), ...(p.completed ?? []).map((c) => c.suggestion)])
    .filter((s): s is Suggestion => !!s)
    .map((s) => ({ candidateId: s.candidateId, activity: s.activity }));
  return learnPreferences(
    feedback.filter((f) => f.weekend > since),
    choices,
  );
}

/** Settings key: weekends up to this date are ignored by the learning. */
export const LEARNING_SINCE_KEY = 'learningSince';

export async function resetLearning(db: PlannerDB, today: IsoDate): Promise<void> {
  await db.settings.put({ key: LEARNING_SINCE_KEY, value: today });
}

/** Public transport: timetable lookups for the given candidates first (cached afterwards). */
async function withTransit(db: PlannerDB, pool: Candidate[], startPoint: StartPoint | undefined, priority: readonly string[], run: RoutingRun): Promise<Candidate[]> {
  if (!startPoint || startPoint.mode !== 'transit') return pool;
  return attachRoutedTravel(db, pool, startPoint, {
    now: run.now,
    date: run.date,
    fetchMissing: true,
    priority,
    ...(run.routingFetch ? { fetchFn: run.routingFetch } : {}),
  });
}

/** Saturday of the current/upcoming weekend (on Sunday: the day before), the key of a weekend plan. A holiday Monday belongs to the weekend before. */
export function weekendKey(today: IsoDate): IsoDate {
  if (weekday(today) === 1 && publicHoliday(today)) return addDays(today, -2);
  const w = upcomingWeekend(today);
  return w.sat ?? addDays(w.sun as IsoDate, -1);
}

/** After sunset on the last day (Sunday, or Monday of a long weekend) the weekend is over. */
export function weekendOver(now: Date, lastDay?: IsoDate): boolean {
  const today = zurichToday(now);
  const last = lastDay ? today === lastDay : weekday(today) === 0;
  return last && zurichMinutes(now, today) >= computeAstroDay(today, THRESHOLDS.time.weekendOverAtSunsetOf).sunset;
}

/**
 * Saturday of the weekend the planner works on. Usually the current/upcoming one. On its last day
 * (Sunday, or Monday of a long weekend) without an active plan it is the next one once today is over: after sunset, or when nothing fitted for the
 * rest of the day (then the next weekend was computed today).
 */
export async function planningWeekend(db: PlannerDB, now: Date = new Date()): Promise<IsoDate> {
  const today = zurichToday(now);
  // On Monday the weekend before may still run (public holiday, or a Monday the user has free).
  const key = weekday(today) === 1 ? addDays(today, -2) : weekendKey(today);
  const plan = await getWeekendPlan(db, key);
  const next = addDays(key, 7);
  const last = lastWeekendDay(key, plan?.input.budget);
  if (today > last) return next;
  if (today < last || plan?.chosenId) return key;
  if (weekendOver(now, last)) return next;
  return (await getWeekendPlan(db, next))?.computedOn === today ? next : key;
}

/** The weekend screen updates automatically once per day, from this hour on. */
export const AUTO_UPDATE_FROM_HOUR = 5;

/** Saturday of the weekend that feedback refers to (the current one on Sat/Sun, else the last one). */
export function feedbackWeekend(today: IsoDate): IsoDate {
  const wd = weekday(today);
  return addDays(today, wd === 6 ? 0 : -((wd + 1) % 7));
}

/** Per reason: how many candidates were not suggested at all (no valid option on any day). */
export function summariseExclusions(excluded: readonly Exclusion[], suggestedOrValid: ReadonlySet<string>): Partial<Record<ExclusionReason, number>> {
  const perCandidate = new Map<string, Set<ExclusionReason>>();
  for (const e of excluded) {
    if (suggestedOrValid.has(e.candidateId)) continue;
    const set = perCandidate.get(e.candidateId) ?? new Set<ExclusionReason>();
    e.reasons.forEach((r) => set.add(r));
    perCandidate.set(e.candidateId, set);
  }
  const out: Partial<Record<ExclusionReason, number>> = {};
  for (const reasons of perCandidate.values()) {
    for (const r of reasons) {
      if (r === 'day_free' || r === 'inactive') continue;
      out[r] = (out[r] ?? 0) + 1;
    }
  }
  return out;
}

/** How many tours at most the app asks colours for (the best-fitting first). */
export const MAX_AWAITING_COLOUR = 5;

/**
 * Tours that would have a valid option if only today's risk colour were known,
 * best potential first, at most MAX_AWAITING_COLOUR.
 */
export function awaitingColour(excluded: readonly Exclusion[], max = MAX_AWAITING_COLOUR): string[] {
  const riskOnly = (r: ExclusionReason) => r === 'risk_unknown' || r === 'risk_stale';
  const best = new Map<string, number>();
  for (const e of excluded) {
    if (e.reasons.length === 0 || !e.reasons.every(riskOnly)) continue;
    best.set(e.candidateId, Math.max(best.get(e.candidateId) ?? -1, e.potential ?? 0));
  }
  return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([id]) => id);
}

/**
 * «Neue Region»: the area of each place and the areas of the Tourenbuch (done, or past without
 * feedback; «nicht umgesetzt» does not count). Empty without the SLF regions (offline first start).
 */
export async function discoveryContext(
  db: PlannerDB,
  places: readonly Candidate[],
  all: readonly Candidate[],
  feedback: readonly Feedback[],
  regions: readonly SlfRegion[],
  today: IsoDate,
  currentWeekend: IsoDate,
): Promise<{ areas: Record<string, string>; visitedAreas: string[] }> {
  if (!regions.length) return { areas: {}, visitedAreas: [] };
  const areas: Record<string, string> = {};
  for (const c of places) {
    const a = areaAt([c.summit, c.valley], regions);
    if (a) areas[c.id] = a;
  }
  const plans = (await listWeekendPlans(db)).filter((p) => p.weekend !== currentWeekend);
  const byId = new Map(all.map((c) => [c.id, c]));
  const visited = new Set<string>();
  for (const e of buildLogbook(plans, feedback, byId, today)) {
    if ((e.status !== 'done' && e.status !== 'open') || !e.point) continue;
    const a = areaAt([e.point], regions);
    if (a) visited.add(a);
  }
  return { areas, visitedAreas: [...visited] };
}

export interface ComputeResult {
  plan: WeekendPlan;
  weather: WeatherMeta;
}

/** Reports of the ski areas among the candidates (nothing is asked without one). */
async function resortsFor(db: PlannerDB, candidates: readonly Candidate[], now: Date, fetchFn: ResortFetch | undefined) {
  if (!candidates.some((c) => c.kind === 'ski_resort')) return {};
  return resortByCandidate(candidates, await loadResorts(db, { now, ...(fetchFn ? { fetchFn } : {}) }));
}

/** Thursday: compute 3 suggestions + Plan B and store them for the weekend. */
export async function computeSuggestions(db: PlannerDB, weekendInput: WeekendInput, opts: PlannerOptions = {}): Promise<ComputeResult> {
  const now = opts.now ?? new Date();
  const today = zurichToday(now);
  const [savedProfile, own, feedback, catalog] = await Promise.all([getProfile(db), listCandidates(db), listFeedback(db), getCatalog(db, opts.catalog)]);
  const weekend = opts.weekend ?? (await planningWeekend(db, now));
  const input: WeekendInput = { ...weekendInput, budget: fullBudget(weekendInput.budget, weekend) };
  const { profile, startPoint } = withTravelMode(withStartPoint(savedProfile, opts.extraStartPoint), input);
  const days = weekendDays(weekend, today, input.budget);
  const previousPlan = await getWeekendPlan(db, weekend);
  const run: RoutingRun = { now, date: weekend, ...(opts.routingFetch ? { routingFetch: opts.routingFetch } : {}) };
  const pool = await routedPool(
    db,
    {
      own,
      catalog,
      profile,
      maxTravelHours: input.maxTravelHours,
      dayForm: input.dayForm,
      feedback,
      include: new Set(previousPlan?.chosen ? [previousPlan.chosen.candidateId] : []),
    },
    startPoint,
    run,
  );
  const riskEntries = await new ManualRiskProvider(db).getEntries(pool.map((c) => c.id));
  const { weather, loadedAt: _loadedAt, ...weatherMeta } = await loadWeather(db, pool, { ...opts, now });

  // Public transport: first evaluate with estimates, then look up real connections for the
  // places that can be suggested (best first) and evaluate again.
  const preferences = await loadPreferences(db, feedback, weekend);
  const snow = snowByCandidate(pool, await loadSnow(db, opts.snowFetch), today);
  const [slfData, resorts] = await Promise.all([
    loadSlf(db, { now, ...(opts.slfFetch ? { fetchFn: opts.slfFetch } : {}) }),
    resortsFor(db, pool, now, opts.resortFetch),
  ]);
  const slf = slfByCandidate(pool, slfData, now);
  const found = await discoveryContext(db, pool, [...own, ...catalog], feedback, slfData.regions, today, weekend);
  const likely =
    startPoint?.mode === 'transit'
      ? evaluateOptions({ profile, input, candidates: pool, riskEntries, weather, today, weekend: days, feedback, preferences, snow, slf, resorts, ...found, nowMinutes: zurichMinutes(now, today) })
          .valid.sort((a, b) => b.total - a.total)
          .map((o) => o.option.candidate.id)
      : [];
  const candidates = await withTransit(db, pool, startPoint, [...new Set(likely)], run);

  const ctx = { profile, input, candidates, riskEntries, weather, today, weekend: days, feedback, preferences, snow, slf, resorts, ...found, nowMinutes: zurichMinutes(now, today) };
  const result = suggest(ctx);
  const validIds = new Set(evaluateOptions(ctx).valid.map((o) => o.option.candidate.id));
  const previous = previousPlan;
  const plan: WeekendPlan = {
    weekend,
    createdAt: now.toISOString(),
    computedOn: today,
    input,
    suggestions: result.suggestions,
    ...(result.planB ? { planB: result.planB } : {}),
    // Places added from the list stay until their day is past, unless the engine now suggests them itself.
    ...(() => {
      const listed = new Set([...result.suggestions, ...(result.planB ? [result.planB] : [])].map((s) => s.candidateId));
      const added = (previous?.added ?? []).filter((s) => s.date >= today && !listed.has(s.candidateId));
      return added.length ? { added } : {};
    })(),
    // Recomputing drops a chosen plan only if it no longer exists.
    // A chosen plan always survives a recomputation (as snapshot); the evening check decides if it still holds.
    // Plans chosen before snapshots existed: take the snapshot from the previous suggestions.
    ...(previous?.chosenId
      ? (() => {
          const snapshot = previous.chosen ?? findSuggestion(previous, previous.chosenId);
          return { chosenId: previous.chosenId, ...(snapshot ? { chosen: snapshot } : {}) };
        })()
      : {}),
    checks: previous?.checks ?? [],
    // Ticked-off tours, packing and the checklist before the start survive a recomputation.
    ...(previous?.completed?.length ? { completed: previous.completed } : {}),
    ...(previous?.packed ? { packed: previous.packed } : {}),
    ...(previous?.startChecks ? { startChecks: previous.startChecks } : {}),
    excludedSummary: summariseExclusions(result.excluded, validIds),
    awaitingColour: awaitingColour(result.excluded),
    radar: spotRadar({ candidates, weather, dates: Array.from({ length: 7 }, (_, i) => addDays(today, i)) }),
    weather: weatherMeta,
    ...(opts.extraStartPoint ? { startPoint: opts.extraStartPoint } : {}),
  };
  await saveWeekendPlan(db, plan);
  // Last day: nothing fits any more for the rest of the day → plan the next weekend.
  const nothing = plan.suggestions.length === 0 && !plan.planB && !plan.chosenId;
  if (nothing && !opts.weekend && today === lastWeekendDay(weekend, input.budget)) {
    return computeSuggestions(db, withoutExtraDays(weekendInput), { ...opts, now, weekend: addDays(weekend, 7) });
  }
  return { plan, weather: weatherMeta };
}

/**
 * Opening the weekend screen computes automatically only when there is no plan yet, or once a day
 * (first opening from AUTO_UPDATE_FROM_HOUR on). Otherwise the stored suggestions stay; updating is manual.
 */
/**
 * Compute again: no plan yet, once per day from the morning, and – without a chosen plan – as soon
 * as a suggestion is over (e.g. Saturday evening: then the suggestions are for Sunday).
 */
export function needsAutoCompute(plan: WeekendPlan | undefined, today: IsoDate, hour: number, minutes: number = hour * 60): boolean {
  if (!plan) return true;
  if (plan.computedOn !== today && hour >= AUTO_UPDATE_FROM_HOUR) return true;
  if (plan.chosenId) return false;
  return [...plan.suggestions, ...(plan.planB ? [plan.planB] : [])].some((s) => s.date < today || (s.date === today && (s.schedule[0]?.time ?? 0) < minutes));
}

export function chosenSuggestion(plan: WeekendPlan): Suggestion | undefined {
  if (!plan.chosenId) return undefined;
  return plan.chosen ?? planEntries(plan).find((s) => s.id === plan.chosenId);
}

/** The weekend plan relevant now: this weekend's, on the evening of its last day the next one (see planningWeekend). */
export async function currentWeekendPlan(db: PlannerDB, now: Date = new Date()): Promise<WeekendPlan | undefined> {
  const today = zurichToday(now);
  const key = await planningWeekend(db, now);
  if (key !== weekendKey(today)) return getWeekendPlan(db, key);
  return (await getWeekendPlan(db, key)) ?? (await getWeekendPlan(db, addDays(today, -1)));
}

export type EveningCheckOutcome =
  | { status: 'no_plan' }
  | { status: 'no_choice'; plan: WeekendPlan }
  | { status: 'past'; plan: WeekendPlan; chosen: Suggestion }
  /** Without a current forecast there is no verdict (and no check is stored), unless the risk alone already says no. */
  | { status: 'no_weather'; plan: WeekendPlan; chosen: Suggestion; hut: boolean; weatherAt?: string; error?: string }
  | { status: 'checked'; plan: WeekendPlan; chosen: Suggestion; result: CheckResult; weather: WeatherMeta }
  | { status: 'hut'; plan: WeekendPlan; chosen: Suggestion; result: HutCheckResult; weather: WeatherMeta };

/** Two-day plan: Saturday from the hut-check hour and Sunday are about the tour from the hut. */
export function isHutCheckTime(chosen: Pick<Suggestion, 'date' | 'overnight'>, today: IsoDate, minutes: number): boolean {
  if (!chosen.overnight) return false;
  return today === chosen.overnight.returnDate || (today === chosen.date && minutes >= THRESHOLDS.eveningCheck.hutCheckFromHour * 60);
}

const isRiskReason = (code: string): boolean => code.startsWith('risk_');

/** Evening check: fresh weather, today's risk entries, chosen plan vs. Plan B. */
export async function runEveningCheck(db: PlannerDB, opts: PlannerOptions = {}): Promise<EveningCheckOutcome> {
  const now = opts.now ?? new Date();
  const today = zurichToday(now);
  const plan = await currentWeekendPlan(db, now);
  if (!plan) return { status: 'no_plan' };
  const chosen = chosenSuggestion(plan);
  if (!chosen) return { status: 'no_choice', plan };
  if ((chosen.overnight?.returnDate ?? chosen.date) < today) return { status: 'past', plan, chosen };
  const hutMode = isHutCheckTime(chosen, today, zurichMinutes(now, today));

  const [savedProfile, own, feedback, catalog] = await Promise.all([getProfile(db), listCandidates(db), listFeedback(db), getCatalog(db, opts.catalog)]);
  const { profile, startPoint } = withTravelMode(withStartPoint(savedProfile, plan.startPoint), plan.input);
  const run: RoutingRun = { now, date: plan.weekend, ...(opts.routingFetch ? { routingFetch: opts.routingFetch } : {}) };
  const pool = await routedPool(
    db,
    {
      own,
      catalog,
      profile,
      maxTravelHours: plan.input.maxTravelHours,
      dayForm: plan.input.dayForm,
      feedback,
      // The chosen plan and its Plan B must be re-evaluated even if the pool changed.
      include: new Set([chosen.candidateId, ...(plan.planB ? [plan.planB.candidateId] : [])]),
    },
    startPoint,
    run,
  );
  const candidates = await withTransit(db, pool, startPoint, [chosen.candidateId, ...(plan.planB ? [plan.planB.candidateId] : [])], run);
  const riskEntries = await new ManualRiskProvider(db).getEntries(candidates.map((c) => c.id));
  // The plan itself always gets a new forecast; for the many alternatives a recent one is enough.
  const { weather, loadedAt, ...weatherMeta } = await loadWeather(db, candidates, { ...opts, refreshFirst: [chosen.candidateId, ...(plan.planB ? [plan.planB.candidateId] : [])], now });
  const weatherAt = loadedAt[chosen.candidateId];
  const weatherTooOld = !weatherAt || now.getTime() - Date.parse(weatherAt) > THRESHOLDS.eveningCheck.maxWeatherAgeHours * 3600000;
  const noVerdict = (): EveningCheckOutcome => ({ status: 'no_weather', plan, chosen, hut: hutMode, ...(weatherAt ? { weatherAt } : {}), ...(weatherMeta.error ? { error: weatherMeta.error } : {}) });
  const preferences = await loadPreferences(db, feedback, plan.weekend);
  const snow = snowByCandidate(candidates, await loadSnow(db, opts.snowFetch), today);
  const slfData = await loadSlf(db, { now, ...(opts.slfFetch ? { fetchFn: opts.slfFetch } : {}) });
  const slf = slfByCandidate(candidates, slfData, now);
  const resorts = await resortsFor(db, candidates, now, opts.resortFetch);
  const found = await discoveryContext(db, candidates, [...own, ...catalog], feedback, slfData.regions, today, plan.weekend);
  const ctx = { profile, input: { ...plan.input, budget: fullBudget(plan.input.budget, plan.weekend) }, candidates, riskEntries, weather, today, weekend: weekendDays(plan.weekend, today, plan.input.budget), feedback, preferences, snow, slf, resorts, ...found };

  if (hutMode) {
    // The way down is the approach route: its own risk, in case the tour is skipped.
    const approachId = candidates.find((c) => c.id === chosen.candidateId)?.overnight?.approach.id;
    const approach = approachId ? catalog.find((c) => c.id === approachId) : undefined;
    const approachSlf = approach ? slfByCandidate([approach], slfData, now) : {};
    const approachRisk = approach ? await new ManualRiskProvider(db).getEntries([approach.id]) : [];
    const result = hutCheck({ ...ctx, riskEntries: [...riskEntries, ...approachRisk], slf: { ...slf, ...approachSlf } }, chosen, approach);
    if (weatherTooOld && !(result.status === 'skip_tour' && isRiskReason(result.reasonCode))) return noVerdict();
    await addEveningCheck(db, plan.weekend, {
      checkedAt: now.toISOString(),
      date: today,
      kind: 'hut',
      status: result.status === 'holds' ? 'holds' : 'switch',
      ...(result.status === 'skip_tour' ? { reason: result.reason } : {}),
    });
    return { status: 'hut', plan, chosen, result, weather: weatherMeta };
  }

  const planB = plan.planB && plan.planB.id !== chosen.id ? plan.planB : undefined;
  // On the day itself (morning check) an alternative must still be reachable from now on.
  const result = eveningCheck(ctx, chosen, planB, chosen.date === today ? { notBefore: zurichMinutes(now, today) } : {});
  if (weatherTooOld && !(result.status === 'switch' && isRiskReason(result.reasonCode))) return noVerdict();

  await addEveningCheck(db, plan.weekend, {
    checkedAt: now.toISOString(),
    date: today,
    status: result.status,
    ...(result.status === 'switch' ? { reason: result.reason, ...(result.alternative ? { alternativeId: result.alternative.id } : {}) } : {}),
  });
  return { status: 'checked', plan, chosen, result, weather: weatherMeta };
}

/** Evening check switched: take the alternative as Plan B and choose it. */
export async function adoptAlternative(db: PlannerDB, weekend: IsoDate, alternative: PlanB | Suggestion): Promise<void> {
  const plan = await getWeekendPlan(db, weekend);
  if (!plan) return;
  const known = plan.suggestions.some((s) => s.id === alternative.id);
  const planB: PlanB = 'planBReason' in alternative ? alternative : { ...alternative, planBReason: PLAN_B_REASON.generic };
  await saveWeekendPlan(db, { ...plan, ...(known ? {} : { planB }), chosenId: alternative.id, chosen: known ? alternative : planB });
}

export function findSuggestion(plan: WeekendPlan, id: string): Suggestion | PlanB | undefined {
  return [...planEntries(plan), ...(plan.chosen ? [plan.chosen] : [])].find((s) => s.id === id);
}

// ---------------------------------------------------------------------------
// «Warum nicht …?»: why a place is not among this weekend's suggestions

export type WhyNot =
  | { status: 'no_plan' }
  | { status: 'not_found' }
  | { status: 'suggested'; suggestion: Suggestion; planB: boolean }
  | {
      status: 'evaluated';
      candidate: Candidate;
      /** False if the pre-selection (nearest places per sport) left the place out. */
      inPool: boolean;
      valid: ScoredOption[];
      excluded: Exclusion[];
      travel?: TravelTime;
      /** Lowest score among the suggestions (a valid option must beat it). */
      bar?: number;
    };

/**
 * Evaluates one place with the current weekend settings (weather from the cache or fetched now).
 * Same rules as the suggestions, so the reasons match the engine.
 */
export async function explainCandidate(db: PlannerDB, candidateId: string, opts: PlannerOptions = {}): Promise<WhyNot> {
  const now = opts.now ?? new Date();
  const today = zurichToday(now);
  const plan = await currentWeekendPlan(db, now);
  if (!plan) return { status: 'no_plan' };
  const hit = planEntries(plan).find((s) => s.candidateId === candidateId);
  if (hit) return { status: 'suggested', suggestion: hit, planB: plan.planB?.id === hit.id };

  const c0 = await getCandidate(db, candidateId, opts.catalog);
  if (!c0) return { status: 'not_found' };
  const [savedProfile, own, feedback, catalog] = await Promise.all([getProfile(db), listCandidates(db), listFeedback(db), getCatalog(db, opts.catalog)]);
  const { profile, startPoint } = withTravelMode(withStartPoint(savedProfile, plan.startPoint), plan.input);
  const run: RoutingRun = { now, date: plan.weekend, ...(opts.routingFetch ? { routingFetch: opts.routingFetch } : {}) };
  const [c] = startPoint
    ? await attachRoutedTravel(db, [c0], startPoint, {
        now,
        date: run.date,
        fetchMissing: true,
        priority: [c0.id],
        ...(run.routingFetch ? { fetchFn: run.routingFetch } : {}),
      })
    : [c0];
  const candidate = c ?? c0;
  const pool = await routedPool(
    db,
    { own, catalog, profile, maxTravelHours: plan.input.maxTravelHours, dayForm: plan.input.dayForm, feedback },
    startPoint,
    run,
  );
  const riskEntries = await new ManualRiskProvider(db).getEntries([candidate.id]);
  const { weather } = await loadWeather(db, [candidate], { ...opts, now });
  const preferences = await loadPreferences(db, feedback, plan.weekend);
  const snow = snowByCandidate([candidate], await loadSnow(db, opts.snowFetch), today);
  const slfData = await loadSlf(db, { now, ...(opts.slfFetch ? { fetchFn: opts.slfFetch } : {}) });
  const slf = slfByCandidate([candidate], slfData, now);
  const resorts = await resortsFor(db, [candidate], now, opts.resortFetch);
  const found = await discoveryContext(db, [candidate], [...own, ...catalog], feedback, slfData.regions, today, plan.weekend);
  const ev = evaluateOptions({ profile, input: { ...plan.input, budget: fullBudget(plan.input.budget, plan.weekend) }, candidates: [candidate], riskEntries, weather, today, weekend: weekendDays(plan.weekend, today, plan.input.budget), feedback, preferences, snow, slf, resorts, ...found, nowMinutes: zurichMinutes(now, today) });
  const scores = [...plan.suggestions].map((s) => s.score);
  return {
    status: 'evaluated',
    candidate,
    inPool: pool.some((p) => p.id === candidate.id),
    valid: ev.valid.sort((a, b) => b.total - a.total),
    excluded: ev.excluded,
    ...(startPoint ? { travel: travelFor(candidate, startPoint) } : {}),
    ...(scores.length ? { bar: Math.min(...scores) } : {}),
  };
}

// ---------------------------------------------------------------------------
// «Zum Wochenende hinzufügen»: a place from the list, so it can be chosen as the plan

export type AddResult =
  | { status: 'no_plan' }
  | { status: 'not_found' }
  /** Already among the suggestions (or added before): nothing to add. */
  | { status: 'listed'; suggestion: Suggestion }
  | { status: 'added'; suggestion: Suggestion }
  /** No day passes the rules (risk unknown, above the profile level, weather, time …): fail closed. */
  | { status: 'not_possible'; reasons: ExclusionReason[] };

/**
 * Evaluates the place with this weekend's settings (same rules as the suggestions) and adds its best
 * valid option to the weekend plan. Without a valid option nothing is added.
 */
export async function addToWeekend(db: PlannerDB, candidateId: string, opts: PlannerOptions = {}): Promise<AddResult> {
  const why = await explainCandidate(db, candidateId, opts);
  if (why.status === 'no_plan' || why.status === 'not_found') return why;
  if (why.status === 'suggested') return { status: 'listed', suggestion: why.suggestion };
  const best = why.valid[0];
  if (!best) {
    const reasons = [...new Set(why.excluded.flatMap((e) => e.reasons))].filter((r) => r !== 'day_free');
    return { status: 'not_possible', reasons };
  }
  const plan = await currentWeekendPlan(db, opts.now ?? new Date());
  if (!plan) return { status: 'no_plan' };
  await saveWeekendPlan(db, { ...plan, added: [...(plan.added ?? []).filter((s) => s.candidateId !== candidateId), best.suggestion] });
  return { status: 'added', suggestion: best.suggestion };
}
