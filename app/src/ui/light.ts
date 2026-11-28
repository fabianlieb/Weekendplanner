// Light at the destination: blue hour, sunrise, golden hour, sunset – for the plan and «Dein Plan»
// on the day itself (the next events from now). Two-day plans: Saturday evening and Sunday morning
// at the hut.

import { computeAstroDay } from '../engine/astro';
import { addDays, formatTime } from '../engine/util';
import type { AstroDay, Candidate, GeoPoint, IsoDate, Suggestion } from '../engine/types';

const NEXT_DAY = 24 * 60;

export type LightKind = 'blue' | 'sunrise' | 'golden' | 'sunset';

export interface LightEvent {
  kind: LightKind;
  label: string;
  /** Minutes since midnight of the plan's date (Sunday of a two-day plan + 1440). */
  time: number;
  end?: number;
}

/** The light events of one day, in order. */
export function dayLight(a: AstroDay, offset = 0): LightEvent[] {
  return [
    { kind: 'blue' as const, label: 'Blue Hour', time: a.blueMorning.start, end: a.blueMorning.end },
    // The morning golden hour starts with the sunrise: one entry.
    { kind: 'sunrise' as const, label: 'Sonnenaufgang', time: a.sunrise, end: a.goldenMorning.end },
    { kind: 'golden' as const, label: 'Golden Hour', time: a.goldenEvening.start, end: a.sunset },
    { kind: 'sunset' as const, label: 'Sonnenuntergang', time: a.sunset },
    { kind: 'blue' as const, label: 'Blue Hour', time: a.blueEvening.start, end: a.blueEvening.end },
  ].map((e) => ({ ...e, time: e.time + offset, ...(e.end !== undefined ? { end: e.end + offset } : {}) }));
}

/** Where the light is shown: the summit / spot, for two-day plans the hut. */
export function lightPoint(c: Candidate): GeoPoint {
  const h = c.overnight?.hut;
  return h ? { lat: h.lat, lon: h.lon, elevation: h.elevation } : c.summit;
}

/** Light of the plan: one day, or Saturday evening and Sunday morning at the hut. */
export function planLight(s: Pick<Suggestion, 'date' | 'slot' | 'overnight'>, point: GeoPoint, astro: (d: IsoDate, p: GeoPoint) => AstroDay = computeAstroDay): LightEvent[] {
  if (s.overnight) {
    const sat = dayLight(astro(s.date, point)).filter((e) => e.time >= 12 * 60);
    const sun = dayLight(astro(addDays(s.date, 1), point), NEXT_DAY).filter((e) => e.time < NEXT_DAY + 12 * 60);
    return [...sat, ...sun];
  }
  return dayLight(astro(s.date, point));
}

/** The next events from `now` (minutes of the plan's date); an event still running counts. */
export function upcomingLight(events: readonly LightEvent[], now: number, count = 3): LightEvent[] {
  return events.filter((e) => (e.end ?? e.time) >= now).slice(0, count);
}

const day = (t: number) => (t >= NEXT_DAY ? 'So ' : '');

/** «Golden Hour ab 15:52», «Sonnenuntergang 16:41», «Blue Hour 16:55–17:21» (two-day plans with «So 07:52»). */
export function lightText(e: LightEvent): string {
  const t = `${day(e.time)}${formatTime(e.time)}`;
  if (e.kind === 'golden') return `${e.label} ab ${t}`;
  if (e.kind === 'blue') return `${e.label} ${t}–${formatTime(e.end ?? e.time)}`;
  return `${e.label} ${t}`;
}

/** «am Gipfel», «am Fotospot», «bei der Hütte», «oben». */
export function lightPlace(s: Pick<Suggestion, 'activity' | 'overnight'>, c: Pick<Candidate, 'signposted'> | undefined): string {
  if (s.overnight) return 'bei der Hütte';
  if (s.activity === 'photo') return 'am Fotospot';
  if (s.activity === 'ski') return 'oben';
  return c?.signposted ? 'am höchsten Punkt' : 'am Gipfel';
}
