// All user-facing text produced by the engine (Swiss German spelling, «ss»).
// Safety rule: never claim that something is «sicher». A test scans this module.

import type { Activity, DangerLevel, DayKey, IsoDate, RiskColor, Slot } from './types';
import { formatTime, weekday } from './util';

export const ACTIVITY_LABEL: Record<Activity, string> = {
  ski: 'Ski',
  ski_tour: 'Skitour',
  snowshoe: 'Schneeschuh',
  photo: 'Fotografie',
};

export const DAY_LABEL: Record<DayKey, string> = { fri: 'Freitag', sat: 'Samstag', sun: 'Sonntag', mon: 'Montag' };
export const DAY_SHORT: Record<DayKey, string> = { fri: 'Fr', sat: 'Sa', sun: 'So', mon: 'Mo' };

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function shortDate(d: IsoDate): string {
  const [, m, day] = d.split('-');
  return `${WEEKDAY_SHORT[weekday(d)]} ${Number(day)}.${Number(m)}.`;
}

export function activityLabel(activity: Activity, slot: Slot, withPhoto: boolean): string {
  if (activity === 'photo') return slot === 'morning' ? 'Foto am Morgen' : 'Foto am Abend';
  const base = ACTIVITY_LABEL[activity] + (slot === 'evening' ? ' am Abend' : '');
  return withPhoto ? `${base} + Foto` : base;
}

// ---------------------------------------------------------------------------
// Avalanche risk (wording fixed by the safety rules)

export const RISK_COLOR_LABEL: Record<RiskColor, string> = {
  green: 'grün',
  orange: 'orange',
  red: 'rot',
};

export const RISK_TEXT: Record<RiskColor, string> = {
  green: 'geringes Risiko laut Skitourenguru',
  orange: 'erhöhtes Risiko laut Skitourenguru – Vorsicht, nur mit guter Ausrüstung',
  red: 'hohes Risiko laut Skitourenguru – nur in Gruppen mit geschulten Leuten, nie allein',
};

export const RISK_GROUP_NOTE = 'Nur in Gruppen mit geschulten Leuten, nie allein.';
export const RISK_UNKNOWN = 'Risiko unbekannt – kein gültiges SLF-Bulletin oder keine Steilheit (SAC-Grad) – wird nicht vorgeschlagen';
export const BULLETIN_HINT = 'Prüfe vor dem Start das aktuelle SLF-Lawinenbulletin.';
export const SIGNPOSTED_LABEL = 'Signalisierter Trail · ohne Risikofarbe';
export const NOT_AVALANCHE_LABEL = 'Pisten und Fotospots: ohne Risikofarbe';
export const TRAINED_GROUP_QUESTION = 'Du bist in einer geschulten Gruppe?';

export function riskLabel(color: RiskColor): string {
  return `Skitourenguru: ${RISK_COLOR_LABEL[color]} · ${RISK_TEXT[color]}`;
}

/** Wording of the GRM chart (without its «relativ sicher»). */
export const GRM_TEXT: Record<RiskColor, string> = {
  green: 'tiefe Gefahr laut Berechnung (GRM)',
  orange: 'erhöhte Gefahr laut Berechnung (GRM) – Vorsicht, Erfahrung nötig',
  red: 'hohe Gefahr laut Berechnung (GRM) – Verzicht empfohlen, sonst nur in Gruppen mit geschulten Leuten, nie allein',
};

export function grmLabel(color: RiskColor): string {
  return `Berechnet: ${RISK_COLOR_LABEL[color]} · ${GRM_TEXT[color]}`;
}

export const GRM_HINT = 'Eigene Berechnung nach der Grafischen Reduktionsmethode – ersetzt die Beurteilung vor Ort nicht.';

export function dangerLabel(level: DangerLevel | undefined): string {
  return level ? `Gefahrenstufe ${level} laut Bulletin` : 'Gefahrenstufe nicht eingetragen';
}

const LEVEL_WORD: Record<DangerLevel, string> = { 1: 'gering', 2: 'mässig', 3: 'erheblich', 4: 'gross', 5: 'sehr gross' };

/** «Gefahrenstufe 3− (erheblich) laut SLF-Bulletin, Region Guttannen» (+ note if not for the plan day). */
export function slfDangerLabel(level: DangerLevel, subdivision: string | undefined, regionName: string, validForPlan: boolean): string {
  const lv = `${level}${subdivision === 'minus' ? '−' : subdivision === 'plus' ? '+' : ''}`;
  return `Gefahrenstufe ${lv} (${LEVEL_WORD[level]}) laut SLF-Bulletin, Region ${regionName}${validForPlan ? '' : ' – aktuelles Bulletin, für den Tag des Plans am Vorabend neu prüfen'}`;
}

export function freshnessNote(entryDate: IsoDate, planDate: IsoDate): string {
  return entryDate === planDate
    ? `Stand ${shortDate(entryDate)}`
    : `Stand ${shortDate(entryDate)} – am Vorabend neu prüfen`;
}

// ---------------------------------------------------------------------------
// Reasoning snippets (selected from the strongest sub-scores).
// Written as they appear mid-sentence; the sentence start is capitalised by the engine.

export const REASON = {
  sunny: 'sonnig',
  mostlySunny: 'viel Sonne',
  newSnow: (cm: number) => `${Math.round(cm)} cm Neuschnee in den letzten 3 Tagen`,
  calm: 'wenig Wind',
  mild: 'angenehme Temperaturen',
  dry: 'trocken',
  goodVisibility: 'gute Sicht',
  clearNight: 'klare Nacht',
  moon: (fraction: number) => (fraction >= 0.9 ? 'Mond fast voll' : `Mond zu ${Math.round(fraction * 100)} % beleuchtet`),
  colourClouds: 'lockere Wolken für Farbe am Himmel',
  clearView: 'freie Sicht am Spot',
  fogSea: 'Hochnebel im Tal, oben Sonne',
  greenRisk: 'Skitourenguru: grün',
  orangeRisk: 'Skitourenguru: orange',
  redRisk: 'Skitourenguru: rot',
  grmRisk: (colour: string) => `Risiko berechnet: ${colour}`,
  signposted: 'Signalisierter Trail',
  provenFavourite: 'Bewährt',
  newPlace: 'Neu für dich',
  newArea: (area: string) => `Neue Region für dich: ${area}.`,
  learnedLike: 'passt zu deinen bisherigen Wahlen',
} as const;

export function lightSentence(label: string, time: number, place: string): string {
  return `${label} um ${formatTime(time)} am ${place}.`;
}

export const LIGHT_LABEL = {
  sunrise: 'Sonnenaufgang',
  sunset: 'Sonnenuntergang',
  goldenMorning: 'Golden Hour am Morgen',
  goldenEvening: 'Golden Hour am Abend',
  blueMorning: 'Blue Hour am Morgen',
  blueEvening: 'Blue Hour am Abend',
  moonrise: 'Mondaufgang',
} as const;

export const SCHEDULE = {
  departure: (from: string) => `Abfahrt ${from}`,
  back: (to: string) => `Ankunft ${to}`,
  firstLift: 'Erste Bahn',
  startSki: 'Start Skitag',
  lastRun: 'Letzte Abfahrt',
  startAscent: 'Start Aufstieg',
  startTrail: 'Start Trail',
  summit: 'Gipfel',
  summitPhoto: 'Gipfel, Fotostopp',
  startDescent: 'Abfahrt ins Tal',
  endTour: 'Zurück am Ausgangspunkt',
  arriveSpot: 'Ankunft am Fotospot',
  arrivePhotoSpot: (spot: string) => `Ankunft Fotospot ${spot}`,
  photo: (label: string) => label,
  startToHut: 'Start Aufstieg zur Hütte',
  startWalk: 'Start zu Fuss',
  startSnowshoe: 'Start Schneeschuhtrail',
  liftUp: 'Bergfahrt',
  liftDown: 'Talfahrt',
  hutArrival: (hut: string) => `Ankunft ${hut}, Übernachtung`,
  hutSunrise: 'Sonnenaufgang bei der Hütte',
  startFromHut: 'Start Tour ab Hütte',
  backAtHut: 'Zurück bei der Hütte',
  downSki: 'Abfahrt ins Tal',
  downWalk: 'Abstieg ins Tal',
} as const;

/** «Skitour mit Übernachtung» */
export const OVERNIGHT_LABEL = (activity: Activity) => `${ACTIVITY_LABEL[activity]} mit Übernachtung`;

export const PLAN_B_REASON = {
  avalanche: 'falls das Lawinenrisiko steigt',
  weather: (day: DayKey) => `falls das Wetter am ${DAY_LABEL[day]} kippt`,
  generic: 'falls Vorschlag 1 wegfällt',
} as const;

export const CHECK_REASON = {
  riskMissing: 'Für heute gibt es keine Risikofarbe (kein gültiges SLF-Bulletin oder keine Steilheit).',
  riskAbove: 'Lawinenrisiko gestiegen.',
  redUnconfirmed: 'Rote Tour ohne Bestätigung einer geschulten Gruppe.',
  weatherWorse: 'Die Prognose hat sich verschlechtert.',
  weatherMissing: 'Keine aktuellen Wetterdaten.',
  snowLow: 'Laut SLF-Messstation liegt zu wenig Schnee.',
  resortClosed: 'Das Skigebiet meldet heute geschlossen.',
  resortLittle: 'Im Skigebiet ist deutlich weniger offen als beim Vorschlag.',
  access: 'Der Fotospot ist zur Lichtzeit nicht erreichbar (Bergbahn fährt nicht, Bahnzeiten fehlen oder der Fussweg ist zu lang).',
  other: 'Der Plan passt nicht mehr.',
} as const;

export const CHECK_HOLDS = 'Plan steht.';
/** No current forecast: no verdict. */
export const CHECK_NO_WEATHER = 'Check nicht möglich';
export const CHECK_NAME = { evening: 'Vorabend-Check', morning: 'Morgen-Check', hut: 'Sonntags-Check' } as const;
export const HUT_CHECK = {
  holds: 'Tour am Sonntag passt.',
  skip: 'Tour auslassen empfohlen',
  descentFits: 'Der Abstieg über den Zustieg liegt innerhalb deiner Risikostufe: direkt absteigen ist die Alternative.',
  descentAbove:
    'Auch der Zustieg liegt über deiner Risikostufe. Die Lage mit dem Hüttenwart besprechen; im Zweifel in der Hütte bleiben und das Bulletin vom Morgen (08:00) abwarten.',
  descentUnknown: 'Für den Abstieg fehlt eine Risikofarbe (kein Bulletin geladen). Das Bulletin vom Morgen abwarten und die Lage mit dem Hüttenwart besprechen.',
} as const;
export const CHECK_SWITCH = 'Wechsel auf Plan B';
