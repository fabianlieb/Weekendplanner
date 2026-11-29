// Timing of an option: when to leave, when the activity runs, when back home.
// Also yields the exclusion reasons that depend on time (budget, start time, daylight).

import { photoWindow } from './conditions';
import { photoAccess } from './photoAccess';
import { THRESHOLDS } from './thresholds';
import type { AstroDay, Candidate, ExclusionReason, Minutes, Option, TimeBudget, TimeWindow } from './types';

export interface Timing {
  departure: Minutes;
  /** Start of the activity on site (first lift, start of ascent, arrival at photo spot). */
  activityStart: Minutes;
  activityEnd: Minutes;
  back: Minutes;
  /** Window used for the weather evaluation. */
  window: TimeWindow;
  /** Light window for photo options. */
  lightWindow?: TimeWindow;
  /** Photo spots: start of the walk; with a mountain railway the ride up and down. */
  walkStart?: Minutes;
  liftUp?: Minutes;
  liftDown?: Minutes;
}

export type TimingResult = { ok: true; timing: Timing } | { ok: false; reason: ExclusionReason };

type TimeCfg = typeof THRESHOLDS.time;

export interface TimingInput {
  option: Option;
  travelMinutes: number;
  budget: TimeBudget;
  earliestStart: Minutes;
  astro: AstroDay;
  cfg?: TimeCfg;
}

export function computeTiming(input: TimingInput): TimingResult {
  const { option, travelMinutes: travel, budget, earliestStart, astro } = input;
  const cfg = input.cfg ?? THRESHOLDS.time;
  if (budget === 'free') return { ok: false, reason: 'day_free' };
  const budgetMinutes = cfg.budgetHours[budget] * 60;
  const buffer = cfg.arrivalBufferMinutes;
  const c = option.candidate;
  const duration = c.durationHours * 60;

  const finish = (t: Timing): TimingResult =>
    t.back - t.departure > budgetMinutes ? { ok: false, reason: 'time_budget' } : { ok: true, timing: t };

  if (option.activity === 'ski') {
    const departure = Math.max(cfg.liftOpen - travel - buffer, earliestStart);
    const activityStart = departure + travel + buffer;
    const onSite = Math.min(duration, cfg.liftClose - activityStart, budgetMinutes - 2 * travel - buffer);
    if (onSite < cfg.minSkiHours * 60) return { ok: false, reason: 'time_budget' };
    const activityEnd = activityStart + onSite;
    return finish({ departure, activityStart, activityEnd, back: activityEnd + travel, window: { start: activityStart, end: activityEnd } });
  }

  if (option.activity === 'photo') {
    const access = photoAccess(c, option.date);
    if (!access.ok) return { ok: false, reason: access.reason };
    const approach = access.approach;
    const ride = access.kind === 'lift' ? access.ride : 0;
    const light = photoWindow(astro, option.slot === 'morning' ? 'morning' : 'evening');
    const atSpot = light.start - cfg.photoSetupMinutes;
    const stay = Math.max(duration - 2 * approach - 2 * ride, light.end - atSpot);
    const activityEnd = atSpot + stay;
    const walkStart = atSpot - approach;
    // Mountain railway: up after the first ascent, down before the last descent.
    if (access.kind === 'lift' && (walkStart - ride < access.first || activityEnd + approach > access.last)) return { ok: false, reason: 'lift_closed' };
    const departure = walkStart - ride - buffer - travel;
    if (departure < earliestStart) return { ok: false, reason: 'start_too_early' };
    return finish({
      departure,
      activityStart: atSpot,
      activityEnd,
      back: activityEnd + approach + ride + travel,
      window: light,
      lightWindow: light,
      walkStart,
      ...(access.kind === 'lift' ? { liftUp: walkStart - ride, liftDown: activityEnd + approach } : {}),
    });
  }

  // ski_tour and snowshoe
  if (option.slot === 'evening') {
    const activityStart = astro.sunset + cfg.eveningStartAfterSunset;
    const departure = activityStart - travel - buffer;
    // On the day itself the evening outing may already be too late (it does not start later in the night).
    if (departure < earliestStart) return { ok: false, reason: 'start_too_early' };
    const activityEnd = activityStart + duration;
    return finish({ departure, activityStart, activityEnd, back: activityEnd + travel, window: { start: activityStart, end: activityEnd } });
  }

  const earliestOnSite = earliestStart + travel + buffer;
  const latestEnd = astro.sunset - cfg.daylightMarginMinutes;
  const activityStart = Math.max(Math.min(cfg.tourStartPreferred, latestEnd - duration), earliestOnSite);
  const activityEnd = activityStart + duration;
  if (activityEnd > latestEnd) return { ok: false, reason: 'daylight' };
  return finish({
    departure: activityStart - travel - buffer,
    activityStart,
    activityEnd,
    back: activityEnd + travel,
    window: { start: activityStart, end: activityEnd },
  });
}

// ---------------------------------------------------------------------------
// Two days with a night in a hut

/** Day-2 times count on from the plan's midnight (Sunday 08:00 = 1440 + 480). */
export const NEXT_DAY = 24 * 60;

export interface OvernightTiming extends Timing {
  /** Arrival at the hut on day 1. */
  hutArrival: Minutes;
  /** Day 2 (minutes of day 2, not shifted): start from the hut, top of the tour, back at the hut, start down. */
  tourStart?: Minutes;
  tourTop?: Minutes;
  tourEnd?: Minutes;
  descentStart: Minutes;
  /** Weather window of day 2 (minutes of day 2). */
  window2: TimeWindow;
}

export type OvernightTimingResult = { ok: true; timing: OvernightTiming } | { ok: false; reason: ExclusionReason };

/**
 * Day 1: travel and up to the hut before dark (within the day's budget). Day 2: the tour from the hut
 * (if any), down the approach route before dark and home within the day's budget. `activityEnd` and
 * `back` are on day 2 (shifted by NEXT_DAY).
 */
export function computeOvernightTiming(input: {
  candidate: Candidate;
  travelMinutes: number;
  budgets: [TimeBudget, TimeBudget];
  earliestStart: Minutes;
  astro: [AstroDay, AstroDay];
  cfg?: TimeCfg;
}): OvernightTimingResult {
  const { candidate: c, travelMinutes: travel, budgets, earliestStart, astro } = input;
  const cfg = input.cfg ?? THRESHOLDS.time;
  const o = c.overnight;
  if (!o) return { ok: false, reason: 'time_budget' };
  if (budgets[0] === 'free' || budgets[1] === 'free') return { ok: false, reason: 'day_free' };
  const buffer = cfg.arrivalBufferMinutes;

  // Day 1: up to the hut
  const ascent = o.approach.durationHours * 60 * cfg.ascentShare;
  const descent = o.approach.durationHours * 60 - ascent;
  const latestArrival = astro[0].sunset - cfg.daylightMarginMinutes;
  const activityStart = Math.max(Math.min(cfg.tourStartPreferred, latestArrival - ascent), earliestStart + travel + buffer);
  const hutArrival = activityStart + ascent;
  if (hutArrival > latestArrival) return { ok: false, reason: 'daylight' };
  const departure = activityStart - travel - buffer;
  if (departure < earliestStart) return { ok: false, reason: 'start_too_early' };
  if (hutArrival - departure > cfg.budgetHours[budgets[0]] * 60) return { ok: false, reason: 'time_budget' };

  // Day 2: tour from the hut, then down
  const start2 = Math.max(cfg.hutStartEarliest, astro[1].sunrise - cfg.hutStartBeforeSunrise);
  const tour = o.tour ? { start: start2, top: start2 + o.tour.durationHours * 60 * cfg.ascentShare, end: start2 + o.tour.durationHours * 60 } : undefined;
  const descentStart = tour ? tour.end + cfg.hutBreakMinutes : start2;
  const end2 = descentStart + descent;
  if (end2 > astro[1].sunset - cfg.daylightMarginMinutes) return { ok: false, reason: 'daylight' };
  const back2 = end2 + travel;
  if (back2 - start2 > cfg.budgetHours[budgets[1]] * 60) return { ok: false, reason: 'time_budget' };

  return {
    ok: true,
    timing: {
      departure,
      activityStart,
      activityEnd: NEXT_DAY + end2,
      back: NEXT_DAY + back2,
      window: { start: activityStart, end: hutArrival },
      hutArrival,
      ...(tour ? { tourStart: tour.start, tourTop: tour.top, tourEnd: tour.end } : {}),
      descentStart,
      window2: { start: start2, end: end2 },
    },
  };
}
