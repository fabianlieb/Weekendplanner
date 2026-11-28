// Elevation profile along a route from the swisstopo height service (swissALTI3D, open, CORS).
// Cached per place; without network or data there is simply no profile.

import type { PlannerDB } from './db';
import type { LatLonPoint } from './tracks';
import { thin } from './tracks';
import { wgs84ToLv95 } from '../ui/geo';

export const PROFILE_URL = 'https://api3.geo.admin.ch/rest/services/profile.json';
const CACHE_DAYS = 180;

/** [distance from start in m, elevation in m] */
export type ProfilePoint = [number, number];

export interface ProfileCacheRow {
  id: string;
  fetchedAt: string;
  points?: ProfilePoint[];
}

export interface ProfileStats {
  lengthKm: number;
  ascent: number;
  descent: number;
  min: number;
  max: number;
  /** Distance of the highest point, m. */
  maxAt: number;
}

type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** Profile of the route lines (joined), about `samples` points. */
export async function fetchProfile(lines: LatLonPoint[][], fetchFn: Fetch = (u, i) => fetch(u, { ...i, signal: AbortSignal.timeout(15_000) }), samples = 200): Promise<ProfilePoint[] | undefined> {
  const pts = thin(lines, 300).flat();
  if (pts.length < 2) return undefined;
  const coordinates = pts.map(([lat, lon]) => {
    const { e, n } = wgs84ToLv95({ lat, lon });
    return [e, n];
  });
  const r = await fetchFn(`${PROFILE_URL}?sr=2056&nb_points=${samples}&distinct_points=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'LineString', coordinates }),
  });
  if (!r.ok) return undefined;
  const j = (await r.json()) as { dist?: number; alts?: { COMB?: number; DTM2?: number; DTM25?: number } }[];
  const out: ProfilePoint[] = [];
  for (const p of Array.isArray(j) ? j : []) {
    const alt = p.alts?.COMB ?? p.alts?.DTM2 ?? p.alts?.DTM25;
    if (typeof p.dist === 'number' && typeof alt === 'number') out.push([Math.round(p.dist), Math.round(alt)]);
  }
  return out.length > 1 ? out : undefined;
}

/**
 * Ascent and descent with a small hysteresis (5 m), so the noise of the model does not add up;
 * length, lowest and highest point.
 */
export function profileStats(points: readonly ProfilePoint[]): ProfileStats {
  let ascent = 0;
  let descent = 0;
  let ref = points[0]![1];
  let min = Infinity;
  let max = -Infinity;
  let maxAt = 0;
  for (const [d, h] of points) {
    if (h - ref >= 5) {
      ascent += h - ref;
      ref = h;
    } else if (ref - h >= 5) {
      descent += ref - h;
      ref = h;
    }
    if (h < min) min = h;
    if (h > max) {
      max = h;
      maxAt = d;
    }
  }
  return { lengthKm: Math.round(points.at(-1)![0] / 100) / 10, ascent: Math.round(ascent), descent: Math.round(descent), min, max, maxAt };
}

/** Cached profile of a place's route (undefined without data). */
export async function loadProfile(db: PlannerDB, id: string, lines: LatLonPoint[][], now: Date = new Date(), fetchFn?: Fetch): Promise<ProfilePoint[] | undefined> {
  const hit = await db.profileCache.get(id);
  if (hit && (now.getTime() - new Date(hit.fetchedAt).getTime()) / 86_400_000 < CACHE_DAYS) return hit.points;
  try {
    const points = await fetchProfile(lines, fetchFn);
    await db.profileCache.put({ id, fetchedAt: now.toISOString(), ...(points ? { points } : {}) });
    return points;
  } catch {
    return hit?.points; // offline: an older copy, else nothing
  }
}
