// Estimated snow depth along an elevation profile. Snow is measured only at the SLF flat-field
// stations (IMIS), not along the route: the stations around the route give a height trend
// (weighted line, nearer stations count more), which is read at the heights of the profile.
// A rough guide value, rounded to 10 cm; nothing far above or below all stations.

import { THRESHOLDS } from './thresholds';
import type { SnowStation } from './snow';
import type { IsoDate } from './types';
import { addDays, haversineKm } from './util';

export interface SnowAlong {
  /** Estimated depth per profile point (cm, rounded); undefined where there is no estimate. */
  depths: (number | undefined)[];
  /** The stations used, nearest first. */
  stations: { name: string; elevation: number; depthCm: number; distanceKm: number }[];
}

/**
 * `points`: [distance m, height m] of the profile; `centre`: middle of the route.
 * Undefined with fewer than two current stations in reach, or when no point gets an estimate.
 */
export function snowAlong(
  points: readonly (readonly [number, number])[],
  centre: { lat: number; lon: number },
  stations: readonly SnowStation[],
  today: IsoDate,
): SnowAlong | undefined {
  const t = THRESHOLDS.snowProfile;
  const oldest = addDays(today, -THRESHOLDS.snow.maxAgeDays);
  const near = stations
    .filter((s) => s.d >= oldest && s.d <= today && Number.isFinite(s.hs))
    .map((s) => ({ s, km: haversineKm(centre, s) }))
    .filter((x) => x.km <= t.maxKm)
    .sort((a, b) => a.km - b.km);
  if (near.length < t.minStations) return undefined;

  // Weighted line hs = a + b · elevation.
  const w = near.map((x) => 1 / (x.km + 2));
  const sw = w.reduce((p, v) => p + v, 0);
  const meanE = near.reduce((p, x, i) => p + w[i]! * x.s.e, 0) / sw;
  const meanH = near.reduce((p, x, i) => p + w[i]! * x.s.hs, 0) / sw;
  const lo = Math.min(...near.map((x) => x.s.e));
  const hi = Math.max(...near.map((x) => x.s.e));
  let slope = 0;
  if (hi - lo >= t.minSpanM) {
    const cov = near.reduce((p, x, i) => p + w[i]! * (x.s.e - meanE) * (x.s.hs - meanH), 0);
    const vr = near.reduce((p, x, i) => p + w[i]! * (x.s.e - meanE) ** 2, 0);
    // Less snow higher up is local (wind); then no trend, only the mean.
    slope = vr > 0 ? Math.max(0, cov / vr) : 0;
  }

  const depths = points.map(([, h]) => {
    if (h < lo - t.maxBeyondM || h > hi + t.maxBeyondM) return undefined;
    const v = meanH + slope * (h - meanE);
    return Math.max(0, Math.round(v / t.roundCm) * t.roundCm);
  });
  if (depths.every((d) => d === undefined)) return undefined;
  return {
    depths,
    stations: near.map((x) => ({ name: x.s.n, elevation: x.s.e, depthCm: x.s.hs, distanceKm: Math.round(x.km) })),
  };
}
