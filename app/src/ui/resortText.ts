// Wording for the open lifts and pistes of a ski area.

import { resortSnow, type ResortReport } from '../engine/resort';
import { formatClock } from './format';

const km = (v: number) => (v < 10 && v % 1 !== 0 ? v.toFixed(1).replace('.', ',') : String(Math.round(v)));

/** «16/17» and «54/65 km» as key figures; unknown values are left out. */
export function resortFigures(r: ResortReport): { value: string; label: string }[] {
  if (r.status !== 'open') return [];
  const out: { value: string; label: string }[] = [];
  if (r.liftsOpen !== undefined) out.push({ value: r.liftsTotal ? `${r.liftsOpen}/${r.liftsTotal}` : String(r.liftsOpen), label: 'Lifte offen' });
  if (r.kmOpen !== undefined) {
    out.push({ value: `${km(r.kmOpen)}${r.kmTotal ? `/${km(r.kmTotal)}` : ''} km`, label: 'Pisten offen' });
  }
  const snow = resortSnow(r);
  if (snow) out.push({ value: `${snow.mountainCm} cm`, label: 'Schnee Berg' });
  return out;
}

/** One line: «16/17 Lifte · ca. 54/65 km Pisten offen», «Meldet geschlossen (Stand Di., 13:41)». */
export function resortLine(r: ResortReport): string {
  if (r.status === 'closed') return `Meldet geschlossen (Stand ${formatClock(r.checkedAt)})`;
  const parts: string[] = [];
  if (r.liftsOpen !== undefined) parts.push(`${r.liftsOpen}${r.liftsTotal ? `/${r.liftsTotal}` : ''} Lifte`);
  if (r.kmOpen !== undefined) parts.push(`${r.kmEstimated ? 'ca. ' : ''}${km(r.kmOpen)}${r.kmTotal ? `/${km(r.kmTotal)}` : ''} km Pisten`);
  return parts.length ? `${parts.join(' · ')} offen` : 'Offen, ohne Angaben zu Liften und Pisten';
}

/** «infosnow.ch» */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
