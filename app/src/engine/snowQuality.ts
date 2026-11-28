// Snow quality for ski tours, a rough estimate from the forecast (no snow-cover model):
// Pulver (new snow, cold, little wind), Triebschnee (new snow with strong wind), Sulz (clear frosty
// night, warm sunny day: the «Sulzfenster»), nasser Schnee (no refreeze), Harsch/Bruchharsch (old
// snow without a melt-freeze cycle). Middle of the tour = mean of summit and valley.

import { THRESHOLDS } from './thresholds';
import type { AstroDay, CandidateWeather, HourWeather, IsoDate, TimeWindow } from './types';

export type SnowKind = 'powder' | 'wind' | 'corn' | 'wet' | 'crust';

export interface SnowQuality {
  kind: SnowKind;
  /** «Pulverschnee wahrscheinlich», «Sulz wahrscheinlich: Abfahrt ideal etwa 11:00–13:00». */
  text: string;
  /** Sulz: when the snow has softened but is not yet wet (minutes of the day). */
  window?: TimeWindow;
  /** Points added to the option (positive for powder and corn, negative for crust and wet snow). */
  bonus: number;
}

const T = THRESHOLDS.snowQuality;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

/** Hourly mid-elevation temperature and sunshine (mean of summit and valley). */
function middle(summit: readonly HourWeather[], valley: readonly HourWeather[]) {
  return summit.map((s) => {
    const v = valley.find((x) => x.hour === s.hour) ?? s;
    const sun = s.sunshineMinutes ?? (s.cloudCover < 40 ? 45 : 0);
    return { hour: s.hour, temp: (s.temperature + v.temperature) / 2, sun, cloud: s.cloudCover };
  });
}

/**
 * `window`: the time on the tour (minutes); `descentAt`: planned start of the descent (for the
 * Sulz advice). Undefined when there is not enough data or nothing telling.
 */
export function snowQuality(input: { weather: CandidateWeather; date: IsoDate; astro: AstroDay; window: TimeWindow; descentAt?: number }): SnowQuality | undefined {
  const { weather, date, astro, window } = input;
  const summit = weather.summit[date];
  const valley = weather.valley[date];
  if (!summit || !valley || summit.hours.length < 20) return undefined;
  const inWindow = summit.hours.filter((h) => h.hour * 60 + 59 >= window.start && h.hour * 60 <= window.end);
  if (!inWindow.length) return undefined;
  const topTemp = Math.max(...inWindow.map((h) => h.temperature));
  const maxGust = Math.max(...inWindow.map((h) => h.windGusts));
  const newSnow = summit.newSnow72h;

  if (newSnow >= T.powderMinCm) {
    if (maxGust >= T.windGustKmh) return { kind: 'wind', text: 'Neuschnee, aber vom Wind verfrachtet: Triebschnee und Pressschnee', bonus: 0 };
    if (topTemp <= T.powderMaxTemp) return { kind: 'powder', text: `Pulverschnee wahrscheinlich (${Math.round(newSnow)} cm Neuschnee)`, bonus: T.bonus.powder };
  }
  if (newSnow >= T.oldSnowMaxCm) return undefined;

  // Old snow: a melt-freeze cycle gives Sulz, no refreeze gives wet snow, too cold or dull gives crust.
  const mid = middle(summit.hours, valley.hours);
  const night = mid.filter((h) => h.hour <= 6);
  const refroze = night.length > 0 && Math.min(...night.map((h) => h.temp)) <= T.refreezeMaxTemp && night.reduce((a, h) => a + h.cloud, 0) / night.length <= T.clearNightMaxCloud;
  const day = mid.filter((h) => h.hour * 60 >= astro.sunrise && h.hour * 60 <= astro.sunset);
  const softens = day.find((h) => h.temp >= T.softenFromTemp && h.sun >= T.softenMinSun);

  if (!refroze && Math.min(...night.map((h) => h.temp)) > 0) return { kind: 'wet', text: 'Nasser, schwerer Schnee möglich (keine Abkühlung in der Nacht)', bonus: T.bonus.wet };
  const spring = (T.cornMonths as readonly number[]).includes(Number(date.slice(5, 7)));
  if (refroze && softens && spring) {
    const start = (softens.hour + T.cornAfterSoftenHours) * 60;
    const tooWarm = day.find((h) => h.hour * 60 > start && h.temp >= T.cornTooWarmTemp);
    // Quarter hours: a rough window should not look precise.
    const end = Math.floor(Math.min(start + T.cornWindowHours * 60, tooWarm ? tooWarm.hour * 60 : Infinity, astro.sunset - 60) / 15) * 15;
    if (end - start >= 45) {
      const at = input.descentAt;
      const advice = at === undefined ? '' : at < start - 30 ? ' – eher später abfahren' : at > end + 30 ? ' – eher früher abfahren' : '';
      return { kind: 'corn', text: `Sulz wahrscheinlich: Abfahrt ideal etwa ${hhmm(start)}–${hhmm(end)}${advice}`, window: { start, end }, bonus: T.bonus.corn };
    }
  }
  if (refroze || topTemp < 0) return { kind: 'crust', text: 'Eher harter oder verkrusteter Altschnee (Harsch, Bruchharsch möglich)', bonus: T.bonus.crust };
  return undefined;
}
