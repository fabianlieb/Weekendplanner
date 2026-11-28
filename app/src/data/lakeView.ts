// Which larger lakes can be seen from a summit or photo spot: «mit Aussicht auf den Walensee».
// Lakes from swissNAMES3D (built once, see scripts/build-lakes.mjs), line of sight from the swisstopo
// height profile between the place and the nearest water. Only place coordinates are sent.
// Without network nothing is named; a failed lookup is not cached.

import { THRESHOLDS } from '../engine/thresholds';
import type { Candidate } from '../engine/types';
import type { PlannerDB } from './db';
import { PROFILE_URL, type ProfilePoint } from './elevation';
import { wgs84ToLv95 } from '../ui/geo';

export interface Lake {
  name: string;
  areaKm2: number;
  /** Lake level, m. */
  level: number;
  /** Points on the water, LV95 [E, N]. */
  pts: [number, number][];
}

export interface ViewCacheRow {
  id: string;
  version: number;
  fetchedAt: string;
  lakes: string[];
}

/** Bump when the rule changes, so cached answers are computed again. */
export const VIEW_LOOKUP_VERSION = 1;

const T = THRESHOLDS.view;
const EARTH_RADIUS = 6_371_000;

export interface LakeCandidate {
  lake: Lake;
  distanceKm: number;
  prominence: number;
  /** The nearest points on the water, nearest first. */
  targets: [number, number][];
}

/** Lakes worth checking from a place (LV95 + elevation), the most prominent first. */
export function nearLakes(place: { e: number; n: number; elevation: number }, lakes: readonly Lake[]): LakeCandidate[] {
  const out: LakeCandidate[] = [];
  for (const lake of lakes) {
    if (place.elevation - lake.level < T.minHeightAboveLake) continue;
    const byDist = lake.pts.map((p) => ({ p, d: Math.hypot(p[0] - place.e, p[1] - place.n) })).sort((a, b) => a.d - b.d);
    const nearest = byDist[0];
    if (!nearest) continue;
    const distanceKm = Math.max(nearest.d / 1000, 0.5);
    if (distanceKm > T.lakeMaxKm) continue;
    const prominence = lake.areaKm2 / distanceKm ** 2;
    if (prominence < T.lakeMinProminence) continue;
    // A few points spread over the water (the nearest shore may be hidden behind a ridge).
    const targets: [number, number][] = [];
    for (const { p, d } of byDist) {
      if (targets.length >= T.targetsPerLake || d > nearest.d + T.targetSpreadKm * 1000) break;
      if (targets.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= T.targetGapM)) targets.push(p);
    }
    out.push({ lake, distanceKm, prominence, targets });
  }
  return out.sort((a, b) => b.prominence - a.prominence);
}

/**
 * True if the water at the end of the profile can be seen from the place at its start: from some point
 * within `placeRadiusM` along the line and at most `placeDropM` lower (the edge of a summit plateau), no ground between it and the
 * water rises above the straight sightline (earth curvature and refraction included).
 * `placeElevation` (catalogue height) is used at the place when the ground there is lower.
 */
export function lineOfSight(profile: readonly ProfilePoint[], placeElevation = -Infinity): boolean {
  const last = profile.at(-1);
  if (!last || profile.length < 3) return false;
  const [total, target] = last;
  if (total <= T.placeRadiusM + T.shoreM) return true;
  const k = (1 - T.refraction) / (2 * EARTH_RADIUS);
  const clearFrom = (d0: number, h0: number) => {
    const eye = h0 + T.eyeHeight;
    const span = total - d0;
    for (const [d, h] of profile) {
      if (d <= d0 || d >= total - T.shoreM) continue;
      const x = d - d0;
      const sight = eye + ((target - eye) * x) / span;
      if (h + x * (span - x) * k > sight + T.toleranceM) return false;
    }
    return true;
  };
  // At the place itself the catalogue height counts if the point is a little off the top.
  const top = Math.max(profile[0]![1], placeElevation);
  return profile.some(([d, h]) => d <= T.placeRadiusM && top - h <= T.placeDropM && clearFrom(d, d === 0 ? top : h));
}

type Fetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const defaultFetch: Fetch = (u, i) => fetch(u, { ...i, signal: AbortSignal.timeout(15_000) });

async function sightProfile(from: [number, number], to: [number, number], fetchFn: Fetch): Promise<ProfilePoint[]> {
  const metres = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const samples = Math.max(100, Math.min(1000, Math.round(metres / 30)));
  const r = await fetchFn(`${PROFILE_URL}?sr=2056&nb_points=${samples}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'LineString', coordinates: [from, to] }),
  });
  if (!r.ok) throw new Error('profile service');
  const j = (await r.json()) as { dist?: number; alts?: { COMB?: number; DTM2?: number; DTM25?: number } }[];
  const out: ProfilePoint[] = [];
  for (const p of Array.isArray(j) ? j : []) {
    const alt = p.alts?.COMB ?? p.alts?.DTM2 ?? p.alts?.DTM25;
    if (typeof p.dist === 'number' && typeof alt === 'number') out.push([p.dist, alt]);
  }
  return out;
}

/** Names of the lakes seen from the place (most prominent first, at most `lakesNamed`). Throws if offline. */
export async function visibleLakes(place: { lat: number; lon: number; elevation: number }, lakes: readonly Lake[], fetchFn: Fetch = defaultFetch): Promise<string[]> {
  const { e, n } = wgs84ToLv95(place);
  const names: string[] = [];
  for (const c of nearLakes({ e, n, elevation: place.elevation }, lakes).slice(0, T.lakesChecked)) {
    if (names.includes(c.lake.name)) continue;
    for (const t of c.targets) {
      if (lineOfSight(await sightProfile([e, n], t, fetchFn), place.elevation)) {
        names.push(c.lake.name);
        break;
      }
    }
    if (names.length >= T.lakesNamed) break;
  }
  return names;
}

let lakeList: Promise<Lake[]> | undefined;
const loadLakes = () => (lakeList ??= import('./lakes.json').then((m) => (m.default as unknown as { lakes: Lake[] }).lakes));

/** Lakes seen from the candidate's summit / spot, cached per place. Undefined if it could not be checked. */
export async function lakeView(db: PlannerDB, candidate: Candidate, fetchFn: Fetch = defaultFetch): Promise<string[] | undefined> {
  const cached = await db.viewCache.get(candidate.id).catch(() => undefined);
  if (cached && cached.version === VIEW_LOOKUP_VERSION) return cached.lakes;
  try {
    const lakes = await visibleLakes(candidate.summit, await loadLakes(), fetchFn);
    await db.viewCache.put({ id: candidate.id, version: VIEW_LOOKUP_VERSION, fetchedAt: new Date().toISOString(), lakes }).catch(() => undefined);
    return lakes;
  } catch {
    return undefined;
  }
}
