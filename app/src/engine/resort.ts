// Ski areas today: open lifts, kilometres of open pistes and snow, as reported by the resorts
// (data: LiftRadar, see data/resortReports.ts). Matching to the app's ski areas and the effect on
// the ranking. The report is of today, the plan is for the weekend: a closed area only drops out
// on the day itself (many small areas open at the weekend only), before that it ranks lower.

import { THRESHOLDS } from './thresholds';
import type { Candidate, IsoDate } from './types';
import { haversineKm, ramp, zurichToday } from './util';

export interface ResortReport {
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lon: number;
  status: 'open' | 'closed' | 'no_report';
  /** When the values were read. */
  checkedAt: string;
  liftsOpen?: number;
  liftsTotal?: number;
  kmOpen?: number;
  kmTotal?: number;
  /** Open kilometres estimated by LiftRadar from the open pistes. */
  kmEstimated?: boolean;
  mountainCm?: number;
  valleyCm?: number;
  freshCm?: number;
  /** Pages the values come from (credit). */
  sources: string[];
}

/** App id (without «ski-» / «seed-») → LiftRadar id, where the name alone does not say it. */
const KNOWN: Record<string, string> = {
  toggenburg: 'chaeserrugg',
  engelberg: 'engelberg-titlis',
  andermatt: 'andermatt-sedrun-disentis',
  corviglia: 'st-moritz-corviglia',
  diavolezza: 'diavolezza-lagalb',
  maennlichen: 'grindelwald-wengen',
};

const norm = (s: string) =>
  ` ${s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

/** The report of a ski area: by id, else by name in the area, else the one right at the valley or top station. */
export function matchResort(c: Pick<Candidate, 'id' | 'name' | 'kind' | 'valley' | 'summit'>, reports: readonly ResortReport[]): ResortReport | undefined {
  if (c.kind !== 'ski_resort') return undefined;
  const key = c.id.replace(/^(ski|seed)-/, '');
  const byId = reports.find((r) => r.id === (KNOWN[key] ?? key));
  if (byId) return byId;
  const t = THRESHOLDS.resort;
  const near = reports.map((r) => ({ r, km: Math.min(haversineKm(c.valley, r), haversineKm(c.summit, r)) })).sort((a, b) => a.km - b.km);
  const name = norm(c.name);
  const byName = near.find(({ r, km }) => km <= t.matchNameKm && [r.name, ...r.aliases].map(norm).some((n) => n.trim().length >= 4 && name.includes(n)));
  return (byName ?? near.find(({ km }) => km <= t.matchKm))?.r;
}

/** Current enough to say something? */
export function isCurrent(r: ResortReport, now: Date): boolean {
  return r.status !== 'no_report' && now.getTime() - Date.parse(r.checkedAt) <= THRESHOLDS.resort.maxAgeHours * 3600000;
}

/** Share of the area that is open (0–1): kilometres of pistes, else lifts. */
export function openShare(r: ResortReport): number | undefined {
  if (r.status === 'closed') return 0;
  if (r.kmOpen !== undefined && r.kmTotal) return Math.min(1, r.kmOpen / r.kmTotal);
  if (r.liftsOpen !== undefined && r.liftsTotal) return Math.min(1, r.liftsOpen / r.liftsTotal);
  return undefined;
}

/** Points subtracted in the ranking when little is open. */
export function resortPenalty(r: ResortReport | undefined): number {
  if (!r) return 0;
  const t = THRESHOLDS.resort;
  if (r.status === 'closed') return t.closedPenalty;
  const share = openShare(r);
  return share === undefined ? 0 : Math.round(t.littleOpenPenalty * (1 - ramp(share, t.openShare) / 100));
}

/** Reported closed today, for a plan today. */
export function closedOn(r: ResortReport | undefined, date: IsoDate): boolean {
  return r?.status === 'closed' && zurichToday(new Date(r.checkedAt)) === date;
}

/** Reported snow on the mountain; implausible pairs (less than in the valley) are left out. */
export function resortSnow(r: ResortReport): { mountainCm: number; valleyCm?: number } | undefined {
  if (r.mountainCm === undefined || (r.valleyCm !== undefined && r.valleyCm > r.mountainCm)) return undefined;
  return { mountainCm: r.mountainCm, ...(r.valleyCm !== undefined ? { valleyCm: r.valleyCm } : {}) };
}
