// Regions for «Neues entdecken»: the SLF warning regions grouped into about 20 areas by the first two
// digits of their number (12xx = Berner Oberland, 42xx = Oberwallis, 71xx = Engadin …).

import { regionAt, type SlfRegion } from './slf';

export const AREA_NAMES: Record<string, string> = {
  '11': 'Waadtländer und Freiburger Voralpen',
  '12': 'Berner Oberland',
  '13': 'Chablais',
  '21': 'Zentralschweiz',
  '22': 'Uri',
  '31': 'Glarnerland',
  '32': 'Ostschweiz',
  '33': 'Liechtenstein',
  '41': 'Unterwallis',
  '42': 'Oberwallis',
  '51': 'Prättigau, Davos und Flims',
  '52': 'Mittelbünden und Surselva',
  '61': 'Tessin',
  '62': 'Misox',
  '71': 'Engadin',
  '72': 'Bergell, Puschlav und Münstertal',
  '81': 'Waadtländer Jura',
  '82': 'Jura',
  '9': 'Mittelland',
};

/** «CH-4223» → «42»; the Mittelland parts (91–93) count as one area «9». */
export function areaOfRegion(regionId: string): string | undefined {
  const m = regionId.match(/(\d{2})\d*$/);
  if (!m) return undefined;
  return m[1]!.startsWith('9') ? '9' : m[1]!;
}

export function areaName(area: string): string {
  return AREA_NAMES[area] ?? area;
}

/** Area of a place (summit first, else start), undefined outside the regions. */
export function areaAt(points: readonly { lat: number; lon: number }[], regions: readonly SlfRegion[]): string | undefined {
  for (const p of points) {
    const r = regionAt(p, regions);
    if (r) return areaOfRegion(r.id);
  }
  return undefined;
}
