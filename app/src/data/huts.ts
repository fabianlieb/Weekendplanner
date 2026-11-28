// Two-day plans with a night in a hut: composed from the hut list (public/catalog/huts.json,
// scripts/build-huts.mjs) and the catalogue routes it refers to (approach to the hut, tour from it).

import type { Candidate } from '../engine/types';

export interface HutRow {
  id: string;
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  link?: string;
  ski?: { approach: string; tour?: string };
  snowshoe?: { approach: string; tour?: string };
}

/** Fine grade order: SAC ski scale with -/+ (L … EX), snowshoe WT1–WT6 and trail colours. */
export function gradeValue(grade: string | undefined): number | undefined {
  const g = (grade ?? '').trim().toUpperCase();
  const wt = g.match(/^WT(\d)([+-])?/);
  if (wt) return Number(wt[1]) * 3 + (wt[2] === '-' ? -1 : wt[2] === '+' ? 1 : 0);
  const m = g.match(/^(EX|AS|SS|ZS|WS|S|L)([+-])?/);
  if (!m) return undefined;
  return ['L', 'WS', 'ZS', 'S', 'SS', 'AS', 'EX'].indexOf(m[1]!) * 3 + (m[2] === '-' ? -1 : m[2] === '+' ? 1 : 0);
}

/** The harder of two grades; an unknown grade counts as the harder one (it is never hidden). */
export function harderGrade(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  const va = gradeValue(a);
  const vb = gradeValue(b);
  if (va === undefined) return a;
  if (vb === undefined) return b;
  return vb > va ? b : a;
}

/** «Spilauer Stock – Von der Lidernenhütte SAC» → «Spilauer Stock» */
const target = (name: string) => name.split(' – ')[0]!.trim();

/** Two-day candidates (one per hut and sport) from the hut list and the catalogue routes. */
export function overnightCandidates(huts: readonly HutRow[], routes: readonly Candidate[]): Candidate[] {
  const byId = new Map(routes.map((r) => [r.id, r]));
  const out: Candidate[] = [];
  for (const h of huts) {
    for (const sport of ['ski', 'snowshoe'] as const) {
      const ref = h[sport];
      const a = ref ? byId.get(ref.approach) : undefined;
      if (!ref || !a || !a.elevationGain) continue;
      const t = ref.tour ? byId.get(ref.tour) : undefined;
      const tour = t?.elevationGain ? t : undefined;
      const steep = a.steep && (!tour || tour.steep) ? (a.steep.map((v, i) => Math.max(v, tour?.steep?.[i] ?? 0)) as [number, number, number]) : undefined;
      const difficulty = harderGrade(a.difficulty, tour?.difficulty);
      const hutPoint = { lat: h.lat, lon: h.lon, elevation: h.elevation };
      out.push({
        id: `hut-${h.id}-${sport}`,
        name: tour ? `${h.name} und ${target(tour.name)}` : h.name,
        kind: a.kind,
        valley: a.valley,
        summit: tour ? tour.summit : hutPoint,
        elevationGain: a.elevationGain + (tour?.elevationGain ?? 0),
        durationHours: a.durationHours + (tour?.durationHours ?? 0),
        ...(difficulty ? { difficulty } : {}),
        ...(steep ? { steep } : {}),
        ...(a.signposted !== undefined ? { signposted: a.signposted } : {}),
        ...(h.link ?? a.link ? { link: h.link ?? a.link } : {}),
        source: a.source ?? 'swisstopo/SAC',
        ...(a.track ? { track: a.track } : {}),
        travelMinutes: {},
        done: false,
        active: true,
        overnight: {
          hut: { id: h.id, name: h.name, lat: h.lat, lon: h.lon, elevation: h.elevation, ...(h.link ? { link: h.link } : {}) },
          approach: { id: a.id, name: a.name, elevationGain: a.elevationGain, durationHours: a.durationHours, ...(a.difficulty ? { difficulty: a.difficulty } : {}), ...(a.link ? { link: a.link } : {}) },
          ...(tour
            ? {
                tour: {
                  id: tour.id,
                  name: tour.name,
                  summit: tour.summit,
                  elevationGain: tour.elevationGain!,
                  durationHours: tour.durationHours,
                  ...(tour.difficulty ? { difficulty: tour.difficulty } : {}),
                  ...(tour.link ? { link: tour.link } : {}),
                  ...(tour.track ? { track: tour.track } : {}),
                },
              }
            : {}),
        },
      });
    }
  }
  return out;
}

/** The two routes of a two-day plan as entries of their own (track, GPX, profile per route). */
export function overnightRoutes(c: Candidate): { approach: Candidate; tour?: Candidate } | undefined {
  const o = c.overnight;
  if (!o) return undefined;
  const hut = { lat: o.hut.lat, lon: o.hut.lon, elevation: o.hut.elevation };
  const base = { kind: c.kind, travelMinutes: {}, done: false, active: true, ...(c.source ? { source: c.source } : {}) } as const;
  const approach: Candidate = {
    ...base,
    id: o.approach.id,
    name: o.approach.name,
    valley: c.valley,
    summit: hut,
    elevationGain: o.approach.elevationGain,
    durationHours: o.approach.durationHours,
    ...(c.track ? { track: c.track } : {}),
  };
  const t = o.tour;
  const tour: Candidate | undefined = t
    ? { ...base, id: t.id, name: t.name, valley: hut, summit: t.summit, elevationGain: t.elevationGain, durationHours: t.durationHours, ...(t.track ? { track: t.track } : {}) }
    : undefined;
  return { approach, ...(tour ? { tour } : {}) };
}
