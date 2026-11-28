// How you get to a photo spot, and whether the stored walking time can be right.
// - On foot (default): from the parking (or, without one, from the valley point) to the spot. The app
//   computes a winter walking time from distance and height and takes the longer one; over the limit
//   the spot is not suggested (Chäserrugg «15 min» from Walenstadt cannot be).
// - Mountain railway / train: ride up, then the stored walk from the top station. Without the first
//   ascent and last descent the spot is not suggested (fail closed: at sunrise and sunset most lifts
//   do not run).
// - Signposted snowshoe trail: walking time along the trail (catalogue).

import { THRESHOLDS } from './thresholds';
import type { Candidate, ExclusionReason, GeoPoint, IsoDate, LiftHours } from './types';
import { haversineKm } from './util';

const T = THRESHOLDS.photoAccess;

export type PhotoAccess =
  | { ok: true; kind: 'walk' | 'snowshoe_trail'; approach: number; computed: number }
  | { ok: true; kind: 'lift'; approach: number; ride: number; first: number; last: number }
  | { ok: false; reason: ExclusionReason };

/** Winter walking time (Swiss formula: the longer of flat and uphill time plus half the shorter). */
export function winterWalkMinutes(from: Pick<GeoPoint, 'lat' | 'lon'> & { elevation?: number }, to: GeoPoint): number {
  const km = haversineKm(from, to) * T.detourFactor;
  const flat = (km / T.flatKmh) * 60;
  const up = from.elevation === undefined ? 0 : (Math.max(0, to.elevation - from.elevation) / T.upMh) * 60;
  return Math.round(Math.max(flat, up) + Math.min(flat, up) / 2);
}

/** Hours on a date: from the matching period, else the plain hours; unknown outside known periods. */
export function liftHoursOn(lift: LiftHours, date: IsoDate | undefined): { first: number; last: number } | 'closed' | 'unknown' {
  if (!lift.periods?.length) return { first: lift.first, last: lift.last };
  if (!date) return 'unknown';
  const p = lift.periods.find((x) => x.from <= date && date <= x.to);
  if (!p) return 'unknown';
  if (p.closed) return 'closed';
  return { first: p.first ?? lift.first, last: p.last ?? lift.last };
}

export function photoAccess(c: Pick<Candidate, 'access' | 'lift' | 'approachMinutes' | 'parking' | 'valley' | 'summit'>, date?: IsoDate): PhotoAccess {
  const stored = c.approachMinutes ?? 0;
  if (c.access === 'lift') {
    if (!c.lift) return { ok: false, reason: 'lift_unknown' };
    const hours = liftHoursOn(c.lift, date);
    if (hours === 'unknown') return { ok: false, reason: 'lift_unknown' };
    if (hours === 'closed') return { ok: false, reason: 'lift_closed' };
    return { ok: true, kind: 'lift', approach: stored, ride: c.lift.rideMinutes, first: hours.first, last: hours.last };
  }
  // A parking has no height: only the distance counts; else the valley point with its height.
  const start = c.parking ?? c.valley;
  const computed = winterWalkMinutes(start, c.summit);
  const approach = Math.max(stored, computed);
  if (approach > T.maxWalkMinutes) return { ok: false, reason: 'approach_too_long' };
  return { ok: true, kind: c.access === 'snowshoe_trail' ? 'snowshoe_trail' : 'walk', approach, computed };
}
