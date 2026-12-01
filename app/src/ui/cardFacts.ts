// What a suggestion card shows (variant A, «Bild oben»): a short title (the sport is the symbol),
// a line with kind, grade and variant, up to three key figures and the day label on the picture.

import { shortDate } from '../engine/texts';
import type { Candidate, Suggestion } from '../engine/types';
import { formatTime } from '../engine/util';
import { formatDuration } from './format';
import { activityHours, kindLabel, placeName } from './title';

type CardInput = Pick<Suggestion, 'activity' | 'slot' | 'candidateName' | 'schedule' | 'overnight' | 'travel' | 'date' | 'priceChf'>;

/** «Chli Aubrig – Von Vorderthal (Sonne)» → title «Chli Aubrig», variant «von Vorderthal (Sonne)»; «Wisstannenweid SZ004» → code «SZ004». */
export function cardTitle(s: Pick<Suggestion, 'activity' | 'candidateName'>): { title: string; variant?: string } {
  const name = placeName(s.candidateName, s.activity);
  const [head = name, ...rest] = name.split(/\s+[–—]\s+/);
  let title = head.trim();
  const parts: string[] = [];
  // Trail numbers of the snowshoe network («SZ004») go to the second line.
  const code = /\s+([A-Z]{2}\d{3})$/.exec(title);
  if (code?.[1] && code.index > 0) {
    parts.push(code[1]);
    title = title.slice(0, code.index).trim();
  }
  const variant = rest.join(' – ').trim();
  // «Von Vorderthal» / «Ab Steinenbrugg» read as part of the line: lower case.
  if (variant) parts.push(/^(Von|Ab|Über|Via) /.test(variant) ? variant.charAt(0).toLowerCase() + variant.slice(1) : variant);
  return parts.length ? { title, variant: parts.join(' · ') } : { title };
}

/** Trail colours read as risk colours on a card: say the grade in words. */
const TRAIL_GRADE: Record<string, string> = { blau: 'leicht', rot: 'mittel', schwarz: 'schwer' };

/** «Skitour WS- · von Vorderthal (Sonne)», «Schneeschuhwanderung mittel · SZ004». */
export function cardKind(s: CardInput, candidate?: Pick<Candidate, 'difficulty'>): string {
  const kind = kindLabel(s, activityHours(s.schedule, s.activity));
  const { variant } = cardTitle(s);
  const d = candidate?.difficulty;
  const grade = d ? (TRAIL_GRADE[d.toLowerCase()] ?? d) : undefined;
  return [grade ? `${kind} ${grade}` : kind, variant].filter(Boolean).join(' · ');
}

export interface CardStat {
  value: string;
  label: string;
}

/** Up to three key figures: time, ascent (or price / light), travel. */
export function cardStats(s: CardInput, candidate?: Pick<Candidate, 'elevationGain'>): CardStat[] {
  const out: CardStat[] = [];
  const h = activityHours(s.schedule, s.activity);
  if (s.overnight) out.push({ value: '2 Tage', label: 'Dauer' });
  else if (h !== undefined) out.push({ value: `${String(h).replace('.', ',')} h`, label: 'Dauer' });
  if ((s.activity === 'ski_tour' || s.activity === 'snowshoe') && candidate?.elevationGain) {
    out.push({ value: `${candidate.elevationGain.toLocaleString('de-CH')} Hm`, label: 'Aufstieg' });
  } else if (s.activity === 'ski' && s.priceChf !== undefined) {
    out.push({ value: `CHF ${s.priceChf}`, label: 'Tageskarte' });
  } else if (s.activity === 'photo') {
    const light = s.schedule.find((i) => i.kind === 'light_morning' || i.kind === 'light_evening');
    if (light) out.push({ value: formatTime(light.time), label: light.kind === 'light_morning' ? 'Morgenlicht' : 'Abendlicht' });
  }
  out.push({ value: `${s.travel.estimated ? 'ca. ' : ''}${formatDuration(s.travel.minutes)}`, label: s.travel.mode === 'transit' ? 'Anreise ÖV' : 'Anreise' });
  return out;
}

/** Label on the picture: «SA 5.12.», «SA–SO 5.–6.12.». */
export function cardDay(s: Pick<Suggestion, 'date' | 'overnight'>): string {
  if (s.overnight) {
    const [, m, d] = s.date.split('-');
    const [, , d2] = s.overnight.returnDate.split('-');
    return `SA–SO ${Number(d)}.–${Number(d2)}.${Number(m)}.`;
  }
  return shortDate(s.date).toUpperCase();
}

/** A stable number per place, to vary the drawn picture of places without a photo. */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}
