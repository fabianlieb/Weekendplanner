// Tourenmeldung: a WhatsApp message to a trusted person (route, parking, start, planned return,
// when to raise the alarm) and a short checklist before the start. Pure text, sent by the user.

import { RISK_COLOR_LABEL } from '../engine/texts';
import { THRESHOLDS } from '../engine/thresholds';
import { formatTime } from '../engine/util';
import type { Candidate, ScheduleItem, Suggestion } from '../engine/types';
import { planDays } from './format';
import { navigationTarget } from './geo';
import { suggestionTitle } from './title';

const NEXT_DAY = 24 * 60;
const T = THRESHOLDS.report;

export type ReportPlan = Pick<Suggestion, 'activity' | 'slot' | 'candidateName' | 'schedule' | 'day' | 'date' | 'overnight' | 'risk' | 'travel' | 'avalancheDependent'>;

/** «06:40», on the second day of a two-day plan «So 08:30». */
export function clock(time: number): string {
  return `${time >= NEXT_DAY ? 'So ' : ''}${formatTime(time)}`;
}

const byKind = (s: ReportPlan, ...kinds: NonNullable<ScheduleItem['kind']>[]) => s.schedule.find((i) => i.kind !== undefined && kinds.includes(i.kind));

/** «Falls ich mich bis … nicht gemeldet habe»: planned arrival home plus a margin. */
export function alarmTime(s: ReportPlan): number | undefined {
  const home = s.schedule.at(-1);
  return home ? home.time + T.alarmAfterMinutes : undefined;
}

/** Latest time at the top: the planned time plus a margin («sonst umkehren»). */
export function turnAroundTime(s: ReportPlan): number | undefined {
  const top = byKind(s, 'summit');
  return top ? top.time + T.turnAroundAfterMinutes : undefined;
}

const coords = (p: { lat: number; lon: number }) => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
const mapLink = (p: { lat: number; lon: number }) => `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

/** The message (WhatsApp formatting: *bold*). */
export function tourReportText(s: ReportPlan, candidate: Candidate | undefined, planLink?: string): string {
  const lines: string[] = [`*Tourenmeldung* – ${suggestionTitle(s)}`, planDays(s)];
  lines.push('');

  if (candidate) {
    const facts = [
      candidate.summit.elevation ? `Ziel ${candidate.summit.elevation} m` : undefined,
      candidate.elevationGain ? `${candidate.elevationGain} Hm` : undefined,
      candidate.difficulty ? `Schwierigkeit ${candidate.difficulty}` : undefined,
    ].filter(Boolean);
    lines.push(`Route: ${candidate.name}${facts.length ? ` · ${facts.join(', ')}` : ''}`);
    if (candidate.overnight) lines.push(`Übernachtung: ${candidate.overnight.hut.name} (${candidate.overnight.hut.elevation} m)`);
    const nav = navigationTarget(candidate);
    lines.push(`${nav.label}: ${coords(nav.point)} – ${mapLink(nav.point)}`);
  } else {
    lines.push(`Route: ${s.candidateName}`);
  }
  if (s.travel.mode === 'transit' && s.travel.transit) lines.push(`Anreise mit ÖV bis ${s.travel.transit.to.name}`);

  const depart = s.schedule[0];
  const start = byKind(s, 'ascent', 'trail', 'lift', 'ski', 'spot');
  lines.push(`Start: ${[depart && `Abfahrt ${clock(depart.time)} ab ${s.travel.startPointName}`, start && `vor Ort ab ${clock(start.time)}`].filter(Boolean).join(', ')}`);
  const end = byKind(s, 'end', 'last_run');
  const home = s.schedule.at(-1);
  lines.push(`Geplante Rückkehr: ${[end && `am Ausgangspunkt ${clock(end.time)}`, home && `zu Hause ${clock(home.time)}`].filter(Boolean).join(', ')}`);

  if (s.risk.applies) {
    lines.push(`Lawinenrisiko: ${[s.risk.color ? RISK_COLOR_LABEL[s.risk.color] : 'unbekannt', s.risk.dangerLevel ? `Gefahrenstufe ${s.risk.dangerLevel}` : undefined].filter(Boolean).join(' · ')}`);
  }
  if (s.avalancheDependent) lines.push('Dabei: LVS, Sonde, Schaufel, Handy geladen');
  if (planLink) lines.push(`Plan mit Karte: ${planLink}`);

  const alarm = alarmTime(s);
  if (alarm !== undefined) {
    lines.push('');
    lines.push(`Falls ich mich bis ${clock(alarm)} nicht gemeldet habe: mich anrufen, und wenn ich nicht erreichbar bin, Rega 1414 alarmieren und diese Nachricht weitergeben.`);
  }
  return lines.join('\n');
}

/** «Bin zurück»: one tap after the tour. */
export function backText(s: ReportPlan): string {
  return `Bin zurück von «${suggestionTitle(s)}» – alles gut.`;
}

/** WhatsApp with the text ready; the contact is chosen in WhatsApp. */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The most important points before the start, short. */
export function startChecklist(s: ReportPlan): string[] {
  const items = ['Tourenmeldung geschickt'];
  if (s.risk.applies) items.push('Lawinenbulletin von heute gelesen');
  if (s.avalancheDependent) items.push('LVS eingeschaltet, Gruppencheck gemacht');
  items.push('Handy geladen, Notruf Rega 1414 oder 112');
  const turn = turnAroundTime(s);
  if (turn !== undefined) items.push(`Umkehrzeit: spätestens ${clock(turn)} oben, sonst umkehren`);
  if (s.slot !== 'day' || s.activity === 'photo') items.push('Stirnlampe für den Weg im Dunkeln');
  return items;
}
