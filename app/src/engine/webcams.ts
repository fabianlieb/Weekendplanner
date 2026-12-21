// Webcams near a destination: only links, sorted by distance.

import { THRESHOLDS } from './thresholds';
import type { Candidate } from './types';
import { haversineKm } from './util';

/** One webcam of public/catalog/webcams.json (see scripts/build-webcams.mjs). */
export interface Webcam {
  /** Name. */
  n: string;
  lat: number;
  lon: number;
  /** Page of the webcam. */
  u: string;
}

export interface NearWebcam extends Webcam {
  km: number;
}

/** The closest ones to the start or the summit, each place once. */
export function nearestWebcams(c: Pick<Candidate, 'valley' | 'summit'>, list: readonly Webcam[]): NearWebcam[] {
  const t = THRESHOLDS.webcams;
  const names = new Set<string>();
  return list
    .map((w) => ({ ...w, km: Math.min(haversineKm(c.valley, w), haversineKm(c.summit, w)) }))
    .filter((w) => w.km <= t.maxKm)
    .sort((a, b) => a.km - b.km)
    .filter((w) => !names.has(w.n) && !!names.add(w.n))
    .slice(0, t.count);
}

/** Live webcams around the destination on Windy's map (only the place's coordinates are in the link). */
export function windyWebcamsUrl(p: { lat: number; lon: number }): string {
  return `https://www.windy.com/-Webcams/webcams?${p.lat.toFixed(2)},${p.lon.toFixed(2)},12`;
}
