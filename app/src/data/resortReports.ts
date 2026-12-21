// What the Swiss ski areas report today: open lifts, kilometres of pistes, snow. One file for all
// areas from LiftRadar (CC BY 4.0, no key, CORS, updated about 08:20, 09:40 and 13:40), asked at most
// once an hour. Only the Swiss part stays in IndexedDB; offline the last copy is used if recent enough.

import { isCurrent, matchResort, type ResortReport } from '../engine/resort';
import type { Candidate } from '../engine/types';
import type { PlannerDB } from './db';

export const LIFTRADAR_URL = 'https://liftradar.eu/json/index.json';
export const RESORT_ATTRIBUTION = 'Skigebiete: LiftRadar (liftradar.eu)';
/** The report page of an area (German). */
export const liftRadarPage = (id: string): string => `https://liftradar.eu/de/resort/ch/${id}`;

export type ResortFetch = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const defaultFetch: ResortFetch = (u) => fetch(u, { signal: AbortSignal.timeout(12_000) });

const KEY = 'resortReports';
const MAX_AGE_MINUTES = 60;

interface Stored {
  fetchedAt: string;
  resorts: ResortReport[];
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** LiftRadar's overview → the Swiss areas, only the fields the app needs. Unknown values stay undefined. */
export function parseResorts(j: unknown): ResortReport[] {
  const list = (j as { resorts?: unknown[] } | undefined)?.resorts;
  if (!Array.isArray(list)) return [];
  const out: ResortReport[] = [];
  for (const raw of list) {
    const r = raw as {
      id?: unknown;
      country?: unknown;
      name?: unknown;
      aliases?: unknown;
      location?: { lat?: unknown; lon?: unknown };
      status?: unknown;
      checked_at?: unknown;
      snow?: Record<string, unknown> | null;
      lifts?: Record<string, unknown> | null;
      slopes?: Record<string, unknown> | null;
      source_details?: { conditions?: { url?: unknown; attribution_required?: unknown }[] };
    } | null;
    if (!r || r.country !== 'ch' || typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.checked_at !== 'string') continue;
    if (r.status !== 'open' && r.status !== 'closed' && r.status !== 'no_report') continue;
    const lat = r.location?.lat;
    const lon = r.location?.lon;
    if (typeof lat !== 'number' || typeof lon !== 'number' || Number.isNaN(Date.parse(r.checked_at))) continue;
    const values = {
      liftsOpen: num(r.lifts?.open),
      liftsTotal: num(r.lifts?.total),
      kmOpen: num(r.slopes?.open_km),
      kmTotal: num(r.slopes?.total_km),
      mountainCm: num(r.snow?.mountain_cm),
      valleyCm: num(r.snow?.valley_cm),
      freshCm: num(r.snow?.fresh_cm),
    };
    out.push({
      id: r.id,
      name: r.name,
      aliases: strings(r.aliases),
      lat,
      lon,
      status: r.status,
      checkedAt: r.checked_at,
      ...(Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Partial<ResortReport>),
      ...(r.slopes?.open_km_estimated === true ? { kmEstimated: true } : {}),
      // Sources that ask for a credit (or have not been checked for it).
      sources: strings((r.source_details?.conditions ?? []).filter((s) => s.attribution_required !== false).map((s) => s.url)).filter((u) => /^https?:\/\//.test(u)),
    });
  }
  return out;
}

const stored = async (db: PlannerDB): Promise<Stored | undefined> => (await db.settings.get(KEY))?.value as Stored | undefined;

/** Reports of the Swiss ski areas, recent enough to use. Never throws; without data an empty list. */
export async function loadResorts(db: PlannerDB, opts: { now?: Date; fetchFn?: ResortFetch } = {}): Promise<ResortReport[]> {
  const now = opts.now ?? new Date();
  let copy = await stored(db);
  const age = copy ? now.getTime() - Date.parse(copy.fetchedAt) : Infinity;
  if (age < 0 || age > MAX_AGE_MINUTES * 60000) {
    try {
      const r = await (opts.fetchFn ?? defaultFetch)(LIFTRADAR_URL);
      const resorts = r.ok ? parseResorts(await r.json()) : [];
      if (resorts.length) {
        copy = { fetchedAt: now.toISOString(), resorts };
        await db.settings.put({ key: KEY, value: copy });
      }
    } catch {
      // offline or not reachable: the last copy, if it is recent enough
    }
  }
  return (copy?.resorts ?? []).filter((r) => isCurrent(r, now));
}

/** Per candidate id, only ski areas with a current report. */
export function resortByCandidate(candidates: readonly Candidate[], reports: readonly ResortReport[]): Record<string, ResortReport> {
  const out: Record<string, ResortReport> = {};
  for (const c of candidates) {
    const r = matchResort(c, reports);
    if (r) out[c.id] = r;
  }
  return out;
}

let running: Promise<ResortReport[]> | undefined;

/** For the screens: several cards ask at the same time, one request is enough. */
export function resortsNow(db: PlannerDB): Promise<ResortReport[]> {
  running ??= loadResorts(db).finally(() => {
    running = undefined;
  });
  return running;
}
