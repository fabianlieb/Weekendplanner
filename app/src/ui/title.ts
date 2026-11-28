// Titles that say what it is and roughly how long: «Skitag Savognin», «Kurze Skitour Oberbogme»,
// «Schneeschuhwanderung Furggelen», «Morgenwanderung Rigi Kulm», «Zweitages-Skitour Lidernenhütte SAC und
// Spilauer Stock»; plus «ca. 5 h vor Ort» or «2 Tage».

import type { ScheduleItem, Suggestion } from '../engine/types';

/**
 * Time of the activity itself in hours: from the first item after departure to the last item before
 * the return home. A photo stop on the way (Ski + Foto, Schneeschuh + Foto) does not count.
 */
export function activityHours(schedule: readonly ScheduleItem[], activity?: Suggestion['activity']): number | undefined {
  // Two-day plans (times run on into the next day) have no single duration.
  if (schedule.length < 3 || schedule.some((i) => i.time >= 24 * 60)) return undefined;
  const isTravel = (i: ScheduleItem, edge: 'start' | 'end') =>
    i.kind ? (edge === 'start' ? i.kind === 'depart' : i.kind === 'home') : edge === 'start' ? /^Abfahrt (?!ins)/.test(i.label) : /^Ankunft (?!am Fotospot|Fotospot)/.test(i.label);
  const photoStop = (i: ScheduleItem) => activity !== undefined && activity !== 'photo' && (i.kind === 'spot' || i.kind === 'photo');
  const inner = schedule.filter((i, k) => !(k === 0 && isTravel(i, 'start')) && !(k === schedule.length - 1 && isTravel(i, 'end')) && !photoStop(i));
  if (inner.length < 2) return undefined;
  const minutes = inner.at(-1)!.time - inner[0]!.time;
  return minutes > 0 ? Math.max(0.5, Math.round((minutes / 60) * 2) / 2) : undefined;
}

/** «ca. 5 h», «ca. 1,5 h» */
export function hoursText(h: number | undefined): string | undefined {
  return h === undefined ? undefined : `ca. ${String(h).replace('.', ',')} h`;
}

/** «ca. 5 h», or «2 Tage» for a plan with a night in a hut. */
export function durationText(s: Pick<Suggestion, 'schedule' | 'activity' | 'overnight'>): string | undefined {
  return s.overnight ? '2 Tage' : hoursText(activityHours(s.schedule, s.activity));
}

/** What it is, by sport, time of day and length. */
export function kindLabel(s: Pick<Suggestion, 'activity' | 'slot'> & { overnight?: unknown }, hours: number | undefined): string {
  const h = hours ?? 0;
  if (s.overnight) return s.activity === 'snowshoe' ? 'Zweitages-Schneeschuhtour' : 'Zweitages-Skitour';
  switch (s.activity) {
    case 'ski':
      return hours !== undefined && h < 5 ? 'Halber Skitag' : 'Skitag';
    case 'ski_tour':
      if (s.slot === 'evening') return 'Abend-Skitour';
      return hours !== undefined && h < 4 ? 'Kurze Skitour' : h > 7 ? 'Lange Skitour' : 'Skitour';
    case 'snowshoe':
      if (s.slot === 'evening') return 'Abendwanderung mit Schneeschuhen';
      return hours !== undefined && h < 3 ? 'Kurze Schneeschuhwanderung' : h > 6 ? 'Schneeschuhtour' : 'Schneeschuhwanderung';
    case 'photo':
      return s.slot === 'morning' ? 'Morgenwanderung' : 'Abendwanderung';
  }
}

/** The place name without words the kind already says («Furggelen-Schneeschuhtrail» → «Furggelen»). */
export function placeName(name: string, activity: Suggestion['activity']): string {
  let n = name.trim();
  if (activity === 'snowshoe') {
    n = n
      .replace(/[\s-]*Schneeschuh[-\s]?(trail|weg|wanderweg|route|tour|runde)\b/gi, '')
      .replace(/^(Schneeschuh[-\s]?)?(Trail|Rundweg|Weg)\s+/i, '')
      .trim();
  }
  if (activity === 'ski') n = n.replace(/^Skigebiet\s+/i, '').trim();
  return n || name;
}

/** «Skitag Savognin» */
export function suggestionTitle(s: Pick<Suggestion, 'activity' | 'slot' | 'candidateName' | 'schedule' | 'overnight'>): string {
  return `${kindLabel(s, activityHours(s.schedule, s.activity))} ${placeName(s.candidateName, s.activity)}`;
}
