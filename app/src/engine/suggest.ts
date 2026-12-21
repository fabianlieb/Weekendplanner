// The four stages: exclusion → conditions → fit → selection (3 suggestions + Plan B).

import { computeAstroDay } from './astro';
import { evaluateConditions } from './conditions';
import { capacity, exceedsCapacity, fitScore, type Capacity } from './fit';
import { bestPhotoAddOn } from './photoAddOn';
import { buildReasons } from './reasons';
import { buildRiskInfo, needsAvalancheRating, resolveRisk, riskDecision } from './risk';
import { buildOvernightSchedule, buildSchedule } from './schedule';
import { OVERNIGHT_LABEL, PLAN_B_REASON, REASON, activityLabel } from './texts';
import { THRESHOLDS } from './thresholds';
import { levelFor, tooDifficult } from './profile';
import { computeOvernightTiming, computeTiming } from './timing';
import { preferenceBonus, type Preferences } from './preferences';
import { snowTooLow, type SnowObservation } from './snow';
import { closedOn, resortPenalty, type ResortReport } from './resort';
import type { SlfDanger } from './slf';
import { grmEntry } from './grm';
import { DAY_ORDER } from './holidays';
import { travelFor } from './travel';
import { weatherSummary } from './weatherSummary';
import { areaName } from './areas';
import { snowQuality } from './snowQuality';
export { travelFor } from './travel';
import type {
  Activity,
  AstroFn,
  Candidate,
  CandidateKind,
  CandidateWeather,
  DayKey,
  Equipment,
  Exclusion,
  ExclusionReason,
  Feedback,
  IsoDate,
  Option,
  PlanB,
  Profile,
  RiskEntry,
  RiskStatus,
  Slot,
  StartPoint,
  Suggestion,
  SuggestionResult,
  WeekendInput,
} from './types';
import { haversineKm, upcomingWeekend } from './util';

export interface EngineContext {
  profile: Profile;
  input: WeekendInput;
  candidates: readonly Candidate[];
  riskEntries: readonly RiskEntry[];
  /** Weather per candidate id. */
  weather: Readonly<Record<string, CandidateWeather>>;
  /** Date of the computation (Zurich). Risk entries are only valid on this date. */
  today: IsoDate;
  feedback?: readonly Feedback[];
  astro?: AstroFn;
  /** The days to plan (see holidays.ts); default: the upcoming Saturday and Sunday of `today`. */
  weekend?: Partial<Record<DayKey, IsoDate>>;
  /** Restrict to these dates (used by the evening check). */
  onlyDates?: readonly IsoDate[];
  /** Learned from chosen plans and ratings (score bonus). */
  preferences?: Preferences;
  /** Measured snow per candidate id (SLF IMIS), where a station is in reach. */
  snow?: Readonly<Record<string, SnowObservation>>;
  /** What the ski areas report today (per candidate id), where known. */
  resorts?: Readonly<Record<string, ResortReport>>;
  /** Official SLF danger per candidate id (tours and trails). */
  slf?: Readonly<Record<string, SlfDanger>>;
  /**
   * Now, minutes since midnight of `today` (Zurich). Options today then start at the earliest after
   * now (plus time to get ready); what is over is not suggested. Undefined: the whole day counts.
   */
  nowMinutes?: number;
  /** Area per candidate id (see areas.ts) and the areas of the Tourenbuch, for «Neue Region». */
  areas?: Readonly<Record<string, string>>;
  visitedAreas?: readonly string[];
}

/** «Neue Region»: only with a Tourenbuch (else every place would be new). */
/** Earliest departure on a date: the profile's, and on the day itself not before now. */
export function earliestOn(ctx: EngineContext, date: IsoDate): { earliest: number; raised: boolean } {
  const base = ctx.profile.earliestStart;
  if (date !== ctx.today || ctx.nowMinutes === undefined) return { earliest: base, raised: false };
  const now = ctx.nowMinutes + THRESHOLDS.time.readyMinutes;
  return now > base ? { earliest: now, raised: true } : { earliest: base, raised: false };
}

/** «Start vor deiner frühesten Abfahrt» on the day itself means: today it is too late. */
const lateToday = (reason: ExclusionReason, raised: boolean): ExclusionReason => (raised && reason === 'start_too_early' ? 'too_late_today' : reason);

function discovery(ctx: EngineContext, c: Candidate): { bonus: number; newArea?: string } {
  const area = ctx.areas?.[c.id];
  if (!area || !ctx.visitedAreas?.length || ctx.visitedAreas.includes(area)) return { bonus: 0 };
  return { bonus: THRESHOLDS.selection.newAreaBonus, newArea: areaName(area) };
}

const NEXT_DAY_MIN = 24 * 60;
/** Planned start of the (last) descent, minutes of its day. */
const descentOf = (schedule: readonly { time: number; kind?: string }[], offset: number) => {
  const d = [...schedule].reverse().find((i) => i.kind === 'descent');
  return d ? { descentAt: d.time - offset } : {};
};

/** Adds «passt zu deinen bisherigen Wahlen» to the reasons when the learned bonus is noticeable. */
function withLearned(reasons: string[], learned: number): string[] {
  if (learned < THRESHOLDS.learning.reasonFrom) return reasons;
  const text = REASON.learnedLike.charAt(0).toUpperCase() + REASON.learnedLike.slice(1) + '.';
  return [...reasons, text];
}

// ---------------------------------------------------------------------------
// Stage 1 helpers

const KIND_ACTIVITY: Record<CandidateKind, Activity> = {
  ski_resort: 'ski',
  ski_tour: 'ski_tour',
  snowshoe_trail: 'snowshoe',
  photo_spot: 'photo',
};

export function requiredEquipment(c: Candidate): Equipment[] {
  switch (c.kind) {
    case 'ski_resort':
      return ['alpine_ski'];
    case 'ski_tour':
      return ['touring_ski', 'skins', 'avalanche_kit'];
    case 'snowshoe_trail':
      return c.signposted ? ['snowshoes'] : ['snowshoes', 'avalanche_kit'];
    case 'photo_spot':
      return c.access === 'snowshoe_trail' ? ['camera', 'snowshoes'] : ['camera'];
  }
}

export function slotsFor(c: Candidate): Slot[] {
  if (c.kind === 'photo_spot') return c.photoSlots?.length ? c.photoSlots : ['morning', 'evening'];
  if (c.kind === 'ski_resort') return ['day'];
  return c.eveningPossible ? ['day', 'evening'] : ['day'];
}


// ---------------------------------------------------------------------------
// Evaluation of all options

export interface ScoredOption {
  option: Option;
  suggestion: Suggestion;
  total: number;
}

export interface Evaluation {
  valid: ScoredOption[];
  excluded: Exclusion[];
}

export function evaluateOptions(ctx: EngineContext): Evaluation {
  const astro = ctx.astro ?? computeAstroDay;
  const { profile, input } = ctx;
  const startPoint = profile.startPoints.find((s) => s.id === input.startPointId);
  const cap = capacity(profile, input.dayForm, ctx.feedback ?? []);
  const weekend = ctx.weekend ?? upcomingWeekend(ctx.today);
  const days = DAY_ORDER.filter((d) => {
    const date = weekend[d];
    return date !== undefined && (!ctx.onlyDates || ctx.onlyDates.includes(date));
  });

  const valid: ScoredOption[] = [];
  const excluded: Exclusion[] = [];

  for (const c of ctx.candidates) {
    const activity = KIND_ACTIVITY[c.kind];
    // Reasons independent of day and slot
    const base: ExclusionReason[] = [];
    if (!c.active) base.push('inactive');
    if (!profile.activities[activity].enabled) base.push('activity_disabled');
    const snow = ctx.snow?.[c.id];
    if (snowTooLow(activity, snow)) base.push('snow_low');
    if (tooDifficult(profile, c.kind, c.difficulty)) base.push('too_difficult');
    if (!requiredEquipment(c).every((e) => profile.equipment.includes(e))) base.push('equipment_missing');

    const resort = activity === 'ski' ? ctx.resorts?.[c.id] : undefined;
    const riskStatus = resolveRisk(c, ctx.riskEntries, ctx.today, grmEntry(c, ctx.slf?.[c.id], ctx.today));
    const decision = riskDecision(riskStatus, levelFor(profile, activity), input.trainedGroupConfirmed);
    if (decision === 'unknown') base.push(riskStatus.kind === 'unknown' && riskStatus.reason === 'stale' ? 'risk_stale' : 'risk_unknown');
    if (decision === 'above_level') base.push('risk_above_level');
    if (decision === 'red_unconfirmed') base.push('risk_red_unconfirmed');

    const travel = startPoint ? travelFor(c, startPoint) : undefined;
    if (!travel) base.push('travel_unknown');
    else if (travel.minutes > input.maxTravelHours * 60 + (c.overnight ? THRESHOLDS.time.overnightExtraTravelMinutes : 0)) base.push('travel_too_long');
    if (exceedsCapacity(c, cap)) base.push('fitness');

    if (c.overnight) {
      const r = evaluateOvernight({ ctx, c, activity, base, riskStatus, travel, startPoint, cap, sat: weekend.sat, sun: weekend.sun, evaluated: days.includes('sat'), astro });
      if (r && 'reasons' in r) excluded.push(r);
      else if (r) valid.push(r);
      continue;
    }

    for (const day of days) {
      const date = weekend[day] as IsoDate;
      for (const slot of slotsFor(c)) {
        const option: Option = { candidate: c, activity, day, date, slot };
        const reasons = [...base];
        const budget = input.budget[day] ?? 'free';
        if (budget === 'free') reasons.push('day_free');
        if (closedOn(resort, date)) reasons.push('resort_closed');

        const w = ctx.weather[c.id];
        const hasWeather = !!w && !!w.summit[date] && !!w.valley[date];
        if (!hasWeather) reasons.push('weather_missing');

        const { earliest, raised } = earliestOn(ctx, date);
        const astroValley = astro(date, c.valley);
        const astroSummit = astro(date, c.summit);
        const timingResult =
          travel && budget !== 'free'
            ? computeTiming({
                option,
                travelMinutes: travel.minutes,
                budget,
                earliestStart: earliest,
                astro: activity === 'photo' ? astroSummit : astroValley,
              })
            : undefined;
        if (timingResult && !timingResult.ok) reasons.push(lateToday(timingResult.reason, raised));

        const timing = timingResult?.ok ? timingResult.timing : undefined;
        const cond = timing && w && hasWeather ? evaluateConditions({ candidate: c, activity, slot, date, weather: w, astro: astroSummit, window: timing.window }) : undefined;
        if (timing && hasWeather) {
          if (!cond) reasons.push('weather_missing');
          else if (cond.knockout) reasons.push('weather_knockout');
          else if (cond.score < THRESHOLDS.scoring.minConditionScore) reasons.push('conditions_poor');
        }

        if (reasons.length > 0 || !timing || !cond || !travel || !startPoint || budget === 'free') {
          const unique = [...new Set(reasons)];
          // Only the colour is missing: remember how good the option would be (to ask for the best tours first).
          const onlyColour = unique.length > 0 && unique.every((r) => r === 'risk_unknown' || r === 'risk_stale');
          const potential =
            onlyColour && cond ? Math.round(THRESHOLDS.scoring.conditionWeight * cond.score + THRESHOLDS.scoring.fitWeight * fitScore(c, cap, input.dayForm)) : undefined;
          excluded.push({ candidateId: c.id, day, slot, reasons: unique, ...(potential !== undefined ? { potential } : {}) });
          continue;
        }

        // Photo add-on for sport options
        let back = timing.back;
        let departure = timing.departure;
        let activityStart = timing.activityStart;
        let photo: Suggestion['photo'];
        if (activity !== 'photo' && profile.equipment.includes('camera')) {
          const best = bestPhotoAddOn({
            candidate: c,
            all: ctx.candidates,
            date,
            timing,
            startPoint,
            earliestStart: earliest,
            budgetMinutes: THRESHOLDS.time.budgetHours[budget] * 60,
            flexibleStart: activity === 'ski',
            weather: ctx.weather,
            astro,
          });
          if (best) {
            photo = best.addOn;
            back = best.back;
            departure = best.departure;
            activityStart = best.activityStart;
          }
        }

        const risk = buildRiskInfo(c, riskStatus, date, ctx.slf?.[c.id]);
        const ws = w ? weatherSummary({ candidate: c, weather: w, date, window: timing.window, slot, astro: astroSummit }) : undefined;
        const fit = fitScore(c, cap, input.dayForm);
        const riskPenalty = risk.color ? THRESHOLDS.scoring.riskPenalty[risk.color] : 0;
        const learned = preferenceBonus(ctx.preferences, c.id, activity);
        const found = discovery(ctx, c);
        const schedule = buildSchedule({ option, timing: { ...timing, departure, activityStart }, startPointName: startPoint.name, astro: activity === 'photo' ? astroSummit : astroValley, ...(photo ? { photo } : {}), back });
        const snowQ =
          activity === 'ski_tour' && w ? snowQuality({ weather: w, date, astro: astroSummit, window: timing.window, ...descentOf(schedule, 0) }) : undefined;
        const total = THRESHOLDS.scoring.conditionWeight * cond.score + THRESHOLDS.scoring.fitWeight * fit - riskPenalty - resortPenalty(resort) + learned + found.bonus + (snowQ?.bonus ?? 0);

        const suggestion: Suggestion = {
          id: `${c.id}:${date}:${slot}`,
          candidateId: c.id,
          candidateName: c.name,
          ...(c.region ? { region: c.region } : {}),
          activity,
          activityLabel: activityLabel(activity, slot, photo !== undefined),
          day,
          date,
          slot,
          score: Math.round(total),
          conditionScore: Math.round(cond.score),
          fitScore: Math.round(fit),
          sub: Object.fromEntries(Object.entries(cond.sub).map(([k, v]) => [k, Math.round(v)])),
          reasons: withLearned(buildReasons({ sub: cond.sub, facts: cond.facts, risk, ...(photo ? { photo } : {}), isPhotoActivity: activity === 'photo' }), learned),
          schedule,
          travel: { ...travel, startPointName: startPoint.name },
          ...(photo ? { photo } : {}),
          ...(c.priceChf !== undefined ? { priceChf: c.priceChf } : {}),
          risk,
          ...(ws ? { weather: ws } : {}),
          ...(snow ? { snow } : {}),
          ...(resort ? { resort } : {}),
          isNew: !c.done,
          ...(found.newArea ? { newArea: found.newArea } : {}),
          ...(snowQ ? { snowQuality: { kind: snowQ.kind, text: snowQ.text, ...(snowQ.window ? { window: snowQ.window } : {}) } } : {}),
          avalancheDependent: needsAvalancheRating(c),
        };
        valid.push({ option, suggestion, total });
      }
    }
  }
  return { valid, excluded };
}

/**
 * Two days with a night in a hut: Saturday up to the hut, Sunday the tour from the hut and down.
 * Both days need their time budget, weather and daylight; the risk is the candidate's (worse grade of
 * approach and tour). The weaker day's weather counts. Undefined when Saturday is not evaluated.
 */
function evaluateOvernight(a: {
  ctx: EngineContext;
  c: Candidate;
  activity: Activity;
  base: readonly ExclusionReason[];
  riskStatus: RiskStatus;
  travel: ReturnType<typeof travelFor> | undefined;
  startPoint: StartPoint | undefined;
  cap: Capacity;
  sat: IsoDate | undefined;
  sun: IsoDate | undefined;
  evaluated: boolean;
  astro: AstroFn;
}): ScoredOption | Exclusion | undefined {
  const { ctx, c, activity, travel, startPoint, cap, sat, sun, astro } = a;
  const o = c.overnight;
  if (!o || !a.evaluated || !sat || !sun) return undefined;
  const { input } = ctx;
  const option: Option = { candidate: c, activity, day: 'sat', date: sat, slot: 'day' };
  const reasons = [...a.base];
  if (input.budget.sat === 'free' || input.budget.sun === 'free') reasons.push('day_free');

  const w = ctx.weather[c.id];
  const hasWeather = !!w && !!w.summit[sat] && !!w.valley[sat] && !!w.summit[sun] && !!w.valley[sun];
  if (!hasWeather) reasons.push('weather_missing');

  const hut = { lat: o.hut.lat, lon: o.hut.lon, elevation: o.hut.elevation };
  const { earliest, raised } = earliestOn(ctx, sat);
  const astroHut2 = astro(sun, hut);
  const timingResult =
    travel && input.budget.sat !== 'free' && input.budget.sun !== 'free'
      ? computeOvernightTiming({ candidate: c, travelMinutes: travel.minutes, budgets: [input.budget.sat, input.budget.sun], earliestStart: earliest, astro: [astro(sat, c.valley), astroHut2] })
      : undefined;
  if (timingResult && !timingResult.ok) reasons.push(lateToday(timingResult.reason, raised));
  const timing = timingResult?.ok ? timingResult.timing : undefined;

  const days = timing && w && hasWeather
    ? [
        { date: sat, window: timing.window, astro: astro(sat, c.summit) },
        { date: sun, window: timing.window2, astro: astro(sun, c.summit) },
      ].map((d) => ({ ...d, cond: evaluateConditions({ candidate: c, activity, slot: 'day', date: d.date, weather: w, astro: d.astro, window: d.window }) }))
    : undefined;
  const weaker = days?.every((d) => d.cond) ? [...days].sort((x, y) => x.cond!.score - y.cond!.score)[0] : undefined;
  const cond = weaker?.cond;
  if (timing && hasWeather) {
    if (!cond) reasons.push('weather_missing');
    else if (days?.some((d) => d.cond?.knockout)) reasons.push('weather_knockout');
    else if (cond.score < THRESHOLDS.scoring.minConditionScore) reasons.push('conditions_poor');
  }

  if (reasons.length > 0 || !timing || !cond || !weaker || !travel || !startPoint) {
    const unique = [...new Set(reasons)];
    const onlyColour = unique.length > 0 && unique.every((r) => r === 'risk_unknown' || r === 'risk_stale');
    const potential = onlyColour && cond ? Math.round(THRESHOLDS.scoring.conditionWeight * cond.score + THRESHOLDS.scoring.fitWeight * fitScore(c, cap, input.dayForm)) : undefined;
    return { candidateId: c.id, day: 'sat', slot: 'day', reasons: unique.length ? unique : ['weather_missing'], ...(potential !== undefined ? { potential } : {}) };
  }

  const risk = buildRiskInfo(c, a.riskStatus, sat, ctx.slf?.[c.id]);
  const ws = w ? weatherSummary({ candidate: c, weather: w, date: weaker.date, window: weaker.window, slot: 'day', astro: weaker.astro }) : undefined;
  const fit = fitScore(c, cap, input.dayForm);
  const riskPenalty = risk.color ? THRESHOLDS.scoring.riskPenalty[risk.color] : 0;
  const learned = preferenceBonus(ctx.preferences, c.id, activity);
  const found = discovery(ctx, c);
  const schedule = buildOvernightSchedule({ option, timing, startPointName: startPoint.name, astro2: astroHut2 });
  // Snow on the way down: Sunday.
  const snowQ = activity === 'ski_tour' && w ? snowQuality({ weather: w, date: sun, astro: astro(sun, c.summit), window: timing.window2, ...descentOf(schedule, NEXT_DAY_MIN) }) : undefined;
  const total = THRESHOLDS.scoring.conditionWeight * cond.score + THRESHOLDS.scoring.fitWeight * fit - riskPenalty + learned + found.bonus + (snowQ?.bonus ?? 0);
  const snow = ctx.snow?.[c.id];

  const suggestion: Suggestion = {
    id: `${c.id}:${sat}:day`,
    candidateId: c.id,
    candidateName: c.name,
    ...(c.region ? { region: c.region } : {}),
    activity,
    activityLabel: OVERNIGHT_LABEL(activity),
    day: 'sat',
    date: sat,
    slot: 'day',
    score: Math.round(total),
    conditionScore: Math.round(cond.score),
    fitScore: Math.round(fit),
    sub: Object.fromEntries(Object.entries(cond.sub).map(([k, v]) => [k, Math.round(v)])),
    reasons: withLearned(buildReasons({ sub: cond.sub, facts: cond.facts, risk, isPhotoActivity: false }), learned),
    schedule,
    travel: { ...travel, startPointName: startPoint.name },
    ...(c.priceChf !== undefined ? { priceChf: c.priceChf } : {}),
    risk,
    ...(ws ? { weather: ws } : {}),
    ...(snow ? { snow } : {}),
    isNew: !c.done,
    ...(found.newArea ? { newArea: found.newArea } : {}),
    ...(snowQ ? { snowQuality: { kind: snowQ.kind, text: snowQ.text, ...(snowQ.window ? { window: snowQ.window } : {}) } } : {}),
    avalancheDependent: needsAvalancheRating(c),
    overnight: {
      hutName: o.hut.name,
      ...(o.hut.link ? { hutLink: o.hut.link } : {}),
      returnDate: sun,
      approachName: o.approach.name,
      ...(o.tour ? { tourName: o.tour.name } : {}),
    },
  };
  return { option, suggestion, total };
}

// ---------------------------------------------------------------------------
// Stage 4: selection

function similarityPenalty(o: ScoredOption, chosen: readonly ScoredOption[]): number {
  const s = THRESHOLDS.selection;
  let penalty = 0;
  for (const ch of chosen) {
    if (ch.option.activity === o.option.activity) penalty += s.sameActivityPenalty;
    if (ch.option.day === o.option.day) penalty += s.sameDayPenalty;
    if (haversineKm(ch.option.candidate.summit, o.option.candidate.summit) <= s.samePlaceKm) penalty += s.samePlacePenalty;
  }
  return penalty;
}

/** Best option per candidate is not enough: we keep all, but never two of the same candidate. */
export function selectSuggestions(valid: readonly ScoredOption[], count: number = THRESHOLDS.selection.count): ScoredOption[] {
  const s = THRESHOLDS.selection;
  const chosen: ScoredOption[] = [];
  const usedCandidates = new Set<string>();

  const pickBest = (pool: readonly ScoredOption[]): ScoredOption | undefined => {
    let best: ScoredOption | undefined;
    let bestScore = -Infinity;
    for (const o of pool) {
      if (usedCandidates.has(o.option.candidate.id)) continue;
      const adj = o.total - similarityPenalty(o, chosen);
      if (adj > bestScore) {
        bestScore = adj;
        best = o;
      }
    }
    return best;
  };

  while (chosen.length < count) {
    const next = pickBest(valid);
    if (!next) break;
    chosen.push(next);
    usedCandidates.add(next.option.candidate.id);
  }

  // Mix: about `targetNew` new options, the rest proven ones.
  const isNew = (o: ScoredOption) => !o.option.candidate.done;
  const replace = (out: ScoredOption, pool: (o: ScoredOption) => boolean): boolean => {
    const others = chosen.filter((c) => c !== out);
    const used = new Set(others.map((c) => c.option.candidate.id));
    let best: ScoredOption | undefined;
    for (const o of valid) {
      if (used.has(o.option.candidate.id) || o === out || !pool(o)) continue;
      if (o.total < out.total - s.mixTolerance) continue;
      if (!best || o.total - similarityPenalty(o, others) > best.total - similarityPenalty(best, others)) best = o;
    }
    if (!best) return false;
    chosen[chosen.indexOf(out)] = best;
    return true;
  };

  const newCount = () => chosen.filter(isNew).length;
  if (newCount() < s.targetNew) {
    const proven = chosen.filter((o) => !isNew(o)).sort((a, b) => a.total - b.total);
    for (const out of proven) {
      if (newCount() >= s.targetNew) break;
      replace(out, isNew);
    }
  }
  if (newCount() > s.targetNew) {
    const news = chosen.filter(isNew).sort((a, b) => a.total - b.total);
    for (const out of news) {
      if (newCount() <= s.targetNew) break;
      replace(out, (o) => !isNew(o));
    }
  }

  // One two-day hut plan, and one place in a new area, when a good one exists. The weakest
  // suggestion makes room, but never the one just placed by the other rule.
  const placed: ScoredOption[] = [];
  const ensure = (has: (o: ScoredOption) => boolean, tolerance: number) => {
    if (chosen.length < count || chosen.some(has)) return;
    const used = new Set(chosen.map((c) => c.option.candidate.id));
    const best = valid.filter((o) => has(o) && !used.has(o.option.candidate.id)).sort((a, b) => b.total - a.total)[0];
    const weakest = chosen.filter((o) => !placed.includes(o)).sort((a, b) => a.total - b.total)[0];
    if (best && weakest && best.total >= weakest.total - tolerance) {
      chosen[chosen.indexOf(weakest)] = best;
      placed.push(best);
    }
  };
  ensure((o) => !!o.option.candidate.overnight, s.overnightTolerance);
  ensure((o) => !!o.suggestion.newArea, s.newAreaTolerance);

  return [...chosen].sort((a, b) => b.total - a.total);
}

/** Plan B: the best alternative in case suggestion 1 falls through (other place, activity or day). */
export function selectPlanB(valid: readonly ScoredOption[], chosen: readonly ScoredOption[]): PlanB | undefined {
  const first = chosen[0];
  if (!first) return undefined;
  const s = THRESHOLDS.selection;
  const chosenIds = new Set(chosen.map((c) => c.option.candidate.id));
  // Plan B is a place not already among the suggestions; only if there is none, another suggestion's place.
  const fresh = valid.filter((o) => !chosenIds.has(o.option.candidate.id));
  const pool = fresh.length ? fresh : valid.filter((o) => o.option.candidate.id !== first.option.candidate.id && !chosen.includes(o));
  let best: ScoredOption | undefined;
  let bestScore = -Infinity;
  for (const o of pool) {
    let score = o.total;
    // Avalanche risk can rise → an option without avalanche dependency on the same day.
    // Weather can turn → another day helps.
    if (first.suggestion.avalancheDependent) {
      if (!o.suggestion.avalancheDependent) score += s.planBIndependenceBonus;
      if (o.option.day === first.option.day) score += s.planBDayBonus;
    } else if (o.option.day !== first.option.day) score += s.planBDayBonus;
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  if (!best) return undefined;
  const reason =
    first.suggestion.avalancheDependent && !best.suggestion.avalancheDependent
      ? PLAN_B_REASON.avalanche
      : best.option.day !== first.option.day
        ? PLAN_B_REASON.weather(first.option.day)
        : PLAN_B_REASON.generic;
  return { ...best.suggestion, planBReason: reason };
}

export function suggest(ctx: EngineContext): SuggestionResult {
  const { valid, excluded } = evaluateOptions(ctx);
  const chosen = selectSuggestions(valid);
  const planB = selectPlanB(valid, chosen);
  return {
    suggestions: chosen.map((c) => c.suggestion),
    ...(planB ? { planB } : {}),
    excluded,
  };
}
