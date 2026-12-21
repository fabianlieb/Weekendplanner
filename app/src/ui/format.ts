import { DAY_LABEL } from '../engine/texts';
import type { Activity, DayKey, ExclusionReason, IsoDate, Slot, WeatherSummary } from '../engine/types';

export function formatDuration(minutes: number): string {
  const m = Math.round(minutes / 5) * 5;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}

export function dayWithDate(day: DayKey, date: IsoDate): string {
  const [, m, d] = date.split('-');
  return `${DAY_LABEL[day]}, ${Number(d)}.${Number(m)}.`;
}

/** «Samstag, 5.12.», or «Samstag–Sonntag, 5.–6.12.» for a plan with a night in a hut. */
export function planDays(s: { day: DayKey; date: IsoDate; overnight?: { returnDate: IsoDate } }, short = false): string {
  if (!s.overnight) return dayWithDate(s.day, s.date);
  const [, m, d] = s.date.split('-');
  const [, m2, d2] = s.overnight.returnDate.split('-');
  const range = m === m2 ? `${Number(d)}.–${Number(d2)}.${Number(m2)}.` : `${Number(d)}.${Number(m)}.–${Number(d2)}.${Number(m2)}.`;
  return short ? 'Sa–So' : `Samstag–Sonntag, ${range}`;
}

export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat('de-CH', { timeZone: 'Europe/Zurich', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** «22.12.2026» */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('de-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(iso));
}

export const EXCLUSION_LABEL: Partial<Record<ExclusionReason, string>> = {
  risk_unknown: 'ohne Risikofarbe von heute',
  risk_stale: 'ohne Risikofarbe von heute',
  risk_above_level: 'Risiko über deiner Stufe',
  risk_red_unconfirmed: 'rot ohne Bestätigung',
  equipment_missing: 'Material fehlt',
  travel_too_long: 'Anreise zu lang',
  travel_unknown: 'Startpunkt fehlt',
  time_budget: 'passt nicht ins Zeitbudget',
  start_too_early: 'Start vor deiner frühesten Abfahrt',
  too_late_today: 'heute zu spät',
  approach_too_long: 'Fussweg zum Fotospot zu lang',
  lift_unknown: 'Bergbahn-Zeiten fehlen',
  lift_closed: 'Bergbahn fährt zur Lichtzeit nicht',
  daylight: 'zu lang fürs Tageslicht',
  fitness: 'über deiner Kondition und Tagesform',
  weather_missing: 'keine Wetterdaten',
  weather_knockout: 'Sturm',
  conditions_poor: 'Bedingungen zu schlecht',
  snow_low: 'zu wenig Schnee (SLF-Messstation)',
  resort_closed: 'Skigebiet geschlossen',
};

/** «4 × ohne Skitourenguru-Farbe von heute, 2 × Anreise zu lang» (merges risk_unknown/stale). */
export function summaryText(summary: Partial<Record<ExclusionReason, number>> | undefined, max = 4): string | undefined {
  if (!summary) return undefined;
  const merged = new Map<string, number>();
  for (const [reason, n] of Object.entries(summary) as [ExclusionReason, number][]) {
    const label = EXCLUSION_LABEL[reason];
    if (!label || !n) continue;
    merged.set(label, Math.max(merged.get(label) ?? 0, n));
  }
  const parts = [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, max);
  return parts.length ? parts.map(([l, n]) => `${n} × ${l}`).join(', ') : undefined;
}

const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n));

export interface WeatherPart {
  icon: 'temp' | 'wind' | 'sun' | 'cloud' | 'snow' | 'moon' | 'rain' | 'fog';
  /** Short text next to the symbol, e.g. «25 km/h». */
  short: string;
  /** Full text, e.g. «Böen 25 km/h» (sharing, calendar, screen readers). */
  text: string;
}

/** Weather in parts: symbol + short value on screen, full text for sharing. */
export function weatherParts(w: WeatherSummary, activity: Activity, slot: Slot): WeatherPart[] {
  const t = `${signed(w.temperature)} °C`;
  const parts: WeatherPart[] = [
    { icon: 'temp', short: t, text: t },
    { icon: 'wind', short: `${w.maxGust} km/h`, text: `Böen ${w.maxGust} km/h` },
  ];
  if (slot === 'day' && activity !== 'photo' && w.sunshineHours !== undefined) {
    const h = Math.round(w.sunshineHours);
    parts.push(h === 0 ? { icon: 'cloud', short: 'kaum Sonne', text: 'kaum Sonne' } : { icon: 'sun', short: `${h} h`, text: `${h} h Sonne` });
  } else {
    parts.push({ icon: 'cloud', short: `${w.cloudCover} %`, text: `Bewölkung ${w.cloudCover} %` });
  }
  if (activity !== 'photo' && w.newSnowCm >= 1) parts.push({ icon: 'snow', short: `${w.newSnowCm} cm`, text: `${w.newSnowCm} cm Neuschnee` });
  if (w.moonIllumination !== undefined) {
    const m = Math.round(w.moonIllumination * 100);
    parts.push({ icon: 'moon', short: `${m} %`, text: `Mond ${m} %` });
  }
  if (w.precipitationMm >= 1) {
    const mm = String(w.precipitationMm).replace('.', ',');
    parts.push({ icon: 'rain', short: `${mm} mm`, text: `${mm} mm Niederschlag` });
  }
  if (w.fogSeaLikely) parts.push({ icon: 'fog', short: 'Nebelmeer', text: 'Nebelmeer wahrscheinlich' });
  return parts;
}

/** «−5 °C · Böen 25 km/h · 6 h Sonne · 12 cm Neuschnee · Nebelmeer wahrscheinlich» */
export function weatherLine(w: WeatherSummary, activity: Activity, slot: Slot): string {
  return weatherParts(w, activity, slot)
    .map((p) => p.text)
    .join(' · ');
}

export function signedTemp(n: number): string {
  return `${signed(n)}°`;
}
