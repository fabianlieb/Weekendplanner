// One or two sentences on what the plan is about, between weather and schedule:
// «Morgenwanderung zum Chäserrugg (2262 m) mit Fotostopp im Morgenlicht und Aussicht auf den Walensee.
//  Rund 15 Minuten Fussweg, am Spot um 07:05; Blue Hour ab 07:20, Sonnenaufgang um 07:52.»
// Pure text from the plan and the catalogue entry; the lakes come from the line-of-sight check.

import { formatTime } from '../engine/util';
import { LIGHT_LABEL, SCHEDULE } from '../engine/texts';
import type { Candidate, ScheduleItem, ScheduleKind, Suggestion } from '../engine/types';
import { activityHours, kindLabel, placeName } from './title';
import { photoAccess } from '../engine/photoAccess';

type Gender = 'm' | 'n' | 'f';

/** Words a German name starts with (Piz Palü, Pointe de la Côte, Chamanna da Grialetsch). */
const FIRST_WORD: Record<string, Gender> = {
  piz: 'm',
  pizzo: 'm',
  pizol: 'm',
  mont: 'm',
  monte: 'm',
  munt: 'm',
  col: 'm',
  passo: 'm',
  rifugio: 'm',
  refuge: 'm',
  berghaus: 'n',
  gasthaus: 'n',
  hotel: 'n',
  pointe: 'f',
  dent: 'f',
  aiguille: 'f',
  tête: 'f',
  cima: 'f',
  punta: 'f',
  becca: 'f',
  crête: 'f',
  fuorcla: 'f',
  cabane: 'f',
  capanna: 'f',
  chamanna: 'f',
};

/** Single-word names by their ending (Chäserrugg, Stanserhorn, Schwarzhorn, Carschinahütte). */
const ENDING: [string, Gender][] = [
  ['hüttli', 'n'],
  ['hütte', 'f'],
  ['hörnli', 'n'],
  ['horn', 'n'],
  ['joch', 'n'],
  ['stöckli', 'n'],
  ['stock', 'm'],
  ['berg', 'm'],
  ['kopf', 'm'],
  ['chopf', 'm'],
  ['spitze', 'f'],
  ['spitz', 'm'],
  ['rugg', 'm'],
  ['grat', 'm'],
  ['gipfel', 'm'],
  ['pass', 'm'],
  ['see', 'm'],
  ['turm', 'm'],
  ['nollen', 'm'],
  ['hubel', 'm'],
  ['gütsch', 'm'],
  ['gupf', 'm'],
  ['kamm', 'm'],
  ['chamm', 'm'],
  ['rücken', 'm'],
  ['bühl', 'm'],
  ['büel', 'm'],
  ['sattel', 'm'],
  ['stein', 'm'],
  ['fluh', 'f'],
  ['flue', 'f'],
  ['egg', 'f'],
  ['alp', 'f'],
  ['höhi', 'f'],
  ['höhe', 'f'],
  ['wand', 'f'],
  ['platte', 'f'],
  ['furgga', 'f'],
  ['lücke', 'f'],
  ['scharte', 'f'],
];

/** Well-known names without a telling ending. */
const WHOLE: Record<string, Gender> = { rigi: 'f', säntis: 'm', pilatus: 'm', titlis: 'm', niesen: 'm', napf: 'm', speer: 'm', gurten: 'm', chasseral: 'm', moléson: 'm', mythen: 'm' };

/** Grammatical gender of a place name, if it can be told reliably. */
export function placeGender(name: string): Gender | undefined {
  const words = name
    .replace(/\s+(SAC|CAS|SAC\/CAS|AACZ|AACB)$/i, '')
    .trim()
    .split(/\s+/);
  const first = words[0]?.toLowerCase() ?? '';
  if (FIRST_WORD[first]) return FIRST_WORD[first];
  if (words.length !== 1) return undefined;
  if (WHOLE[first]) return WHOLE[first];
  return ENDING.find(([end]) => first.endsWith(end))?.[1];
}

const isHut = (name: string) => /hütte|hüttli|^(cabane|capanna|chamanna|rifugio|refuge|berghaus)\b/i.test(name);

/** «auf den Chäserrugg», «aufs Stanserhorn», «zur Carschinahütte SAC»; else «zum Gipfel …». */
function destination(name: string): string {
  const g = placeGender(name);
  if (isHut(name)) return g === 'f' ? `zur ${name}` : g ? `zum ${name}` : `zur Hütte ${name}`;
  if (!g) return `zum Gipfel ${name}`;
  return g === 'm' ? `auf den ${name}` : g === 'n' ? `aufs ${name}` : `auf die ${name}`;
}

/** «zum Chäserrugg», «zur Fronalp»; else «zum Fotospot …». */
function toSpot(name: string): string {
  const g = placeGender(name);
  return g === 'f' ? `zur ${name}` : g ? `zum ${name}` : `zum Fotospot ${name}`;
}

/** «Aussicht auf den Walensee und den Zürichsee» (lake names are all masculine: der See, der Lago, der Lac). */
function lakeText(lakes: readonly string[]): string | undefined {
  if (!lakes.length) return undefined;
  return `Aussicht auf ${lakes.map((l) => `den ${l}`).join(' und ')}`;
}

/** Split «Schären – Von Starkenbach» into the place and the way there. */
export function routeParts(name: string): { place: string; route?: string } {
  const i = name.indexOf(' – ');
  if (i < 0) return { place: name.trim() };
  return { place: name.slice(0, i).trim(), route: name.slice(i + 3).trim() };
}

/** «von Starkenbach», «vom Klausenpass», «über die NE-Flanke» go before the destination; the rest after it. */
function routePhrase(route: string | undefined): { before?: string; after?: string } {
  if (!route) return {};
  if (/^(von|vom|ab|über|via|durch|aus|nach)\s/i.test(route)) return { before: route.charAt(0).toLowerCase() + route.slice(1) };
  if (/^rundtour\s/i.test(route)) return { after: `als ${route}` };
  return { after: `Route ${route}` };
}

const find = (schedule: readonly ScheduleItem[], kind: ScheduleKind, label?: string) => schedule.find((i) => i.kind === kind || (!i.kind && label !== undefined && i.label === label));
const at = (i: ScheduleItem | undefined) => (i ? formatTime(i.time) : undefined);
const join = (parts: (string | undefined | false)[], sep = ', ') => parts.filter(Boolean).join(sep);
const sentence = (text: string) => (text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : '');
const metres = (m: number | undefined) => (m ? ` (${m} m)` : '');

/** Photo stop on the way: «danach Fotostopp beim Fotospot Hoher Kasten zum Sonnenuntergang um 16:45». */
function photoStop(s: Pick<Suggestion, 'photo' | 'schedule'>, activityStart: number | undefined): string | undefined {
  if (!s.photo) return undefined;
  const when = activityStart !== undefined && s.photo.time < activityStart ? 'vorher' : 'danach';
  const light = s.photo.lightLabel === LIGHT_LABEL.sunrise ? 'zum Sonnenaufgang' : s.photo.lightLabel === LIGHT_LABEL.sunset ? 'zum Sonnenuntergang' : `zur ${s.photo.lightLabel}`;
  return `${when} Fotostopp beim Fotospot ${s.photo.spotName} ${light} um ${formatTime(s.photo.time)}`;
}

export type DescribedPlan = Pick<Suggestion, 'activity' | 'slot' | 'candidateName' | 'schedule' | 'photo' | 'overnight'> & { date?: Suggestion['date'] };

/** «in der Lidernenhütte SAC», «im Rifugio …»; else «in der Hütte …». */
export function inHut(name: string): string {
  const g = placeGender(name);
  return g === 'f' ? `in der ${name}` : g ? `im ${name}` : `in der Hütte ${name}`;
}

/** Two days: «Skitour mit Übernachtung in der Lidernenhütte SAC (1727 m): Samstag Aufstieg von …, Sonntag …». */
function overnightDescription(s: DescribedPlan, c: Candidate, view: string | undefined): string {
  const o = c.overnight!;
  const ski = s.activity === 'ski_tour';
  const way = routePhrase(routeParts(o.approach.name).route).before;
  const tourPlace = o.tour ? routeParts(o.tour.name).place : undefined;
  const sunday = tourPlace ? `Sonntag ${destination(tourPlace)}${metres(o.tour?.summit.elevation)} und ${ski ? 'Abfahrt' : 'Abstieg'} ins Tal` : `Sonntag ${ski ? 'Abfahrt' : 'Abstieg'} ins Tal`;
  const first = `${ski ? 'Skitour' : 'Schneeschuhtour'} mit Übernachtung ${inHut(o.hut.name)}${metres(o.hut.elevation)}: Samstag Aufstieg${way ? ` ${way}` : ''}, ${sunday}${view ? `, mit ${view}` : ''}`;
  const hut = find(s.schedule, 'hut');
  const top = find(s.schedule, 'summit', SCHEDULE.summit);
  const end = find(s.schedule, 'end', SCHEDULE.endTour);
  const grade = (d: string | undefined) => (d ? ` (${d})` : '');
  const sat = join([`Samstag ${o.approach.elevationGain} Hm ab ${c.valley.elevation} m${grade(o.approach.difficulty)}`, hut && `an der Hütte gegen ${at(hut)}`]);
  const sun = join([o.tour && `Sonntag ${o.tour.elevationGain} Hm${grade(o.tour.difficulty)}`, top && `Gipfel gegen ${at(top)}`, end && `zurück im Tal um ${at(end)}`]);
  return join([sentence(first), sentence(join([sat, sun], '; '))], ' ');
}

/** Plan description: what, where (and what you see), then the key numbers and times. */
export function planDescription(s: DescribedPlan, c: Candidate | undefined, lakes: readonly string[] = []): string {
  const kind = kindLabel(s, activityHours(s.schedule, s.activity));
  const view = lakeText(lakes);
  const summitAt = c?.summit.elevation;

  switch (s.activity) {
    case 'photo': {
      const morning = s.slot === 'morning';
      const extras = join([`Fotostopp im ${morning ? 'Morgenlicht' : 'Abendlicht'}`, view], ' und ');
      const first = `${kind} ${toSpot(s.candidateName)}${metres(summitAt)} mit ${extras}`;
      const arrive = find(s.schedule, 'spot', SCHEDULE.arriveSpot);
      const lights = s.schedule.filter((i) => i.kind === (morning ? 'light_morning' : 'light_evening') || (!i.kind && Object.values(LIGHT_LABEL).includes(i.label as never)));
      const lightText = lights.map((i) => `${i.label.replace(/ am (Morgen|Abend)$/, '')} ${/Blue Hour|Golden Hour/.test(i.label) ? 'ab' : 'um'} ${formatTime(i.time)}`).join(', ');
      const access = c ? photoAccess(c, s.date) : undefined;
      const walk = !access?.ok
        ? undefined
        : access.kind === 'lift'
          ? `mit der Bahn hinauf (rund ${access.ride} Minuten)${access.approach ? `, dann rund ${access.approach} Minuten zu Fuss` : ''}`
          : access.approach
            ? `rund ${access.approach} Minuten ${access.kind === 'snowshoe_trail' ? 'mit Schneeschuhen auf dem signalisierten Trail' : 'Fussweg'}`
            : undefined;
      const second = join([join([walk, arrive && `am Spot um ${at(arrive)}`]), lightText], '; ');
      return join([sentence(first), sentence(second)], ' ');
    }
    case 'ski': {
      const range = c && c.valley.elevation && summitAt ? ` zwischen ${Math.min(c.valley.elevation, summitAt)} und ${Math.max(c.valley.elevation, summitAt)} m` : '';
      const first = `${kind} auf den Pisten von ${placeName(s.candidateName, 'ski')}${range}${s.photo || view ? ` mit ${join([s.photo && 'Fotostopp', view], ' und ')}` : ''}`;
      const lift = find(s.schedule, 'lift', SCHEDULE.firstLift);
      const startSki = find(s.schedule, 'ski', SCHEDULE.startSki);
      const last = find(s.schedule, 'last_run', SCHEDULE.lastRun);
      const second = join([lift ? `erste Bahn um ${at(lift)}` : startSki && `auf der Piste ab ${at(startSki)}`, last && `letzte Abfahrt gegen ${at(last)}`, photoStop(s, (lift ?? startSki)?.time)]);
      return join([sentence(first), sentence(second)], ' ');
    }
    case 'ski_tour':
    case 'snowshoe': {
      if (s.overnight && c?.overnight) return overnightDescription(s, c, view);
      const trail = s.activity === 'snowshoe' && c?.signposted;
      const start = find(s.schedule, s.activity === 'ski_tour' ? 'ascent' : 'trail', s.activity === 'ski_tour' ? SCHEDULE.startAscent : SCHEDULE.startTrail);
      const top = find(s.schedule, 'summit', SCHEDULE.summit);
      const end = find(s.schedule, 'end', SCHEDULE.endTour);
      const extras = s.photo || view ? ` mit ${join([s.photo && 'Fotostopp', view], ' und ')}` : '';
      let first: string;
      let topText: string | undefined;
      if (trail) {
        first = `${kind} auf dem signalisierten Trail ${placeName(s.candidateName, 'snowshoe')}${summitAt ? ` bis auf ${summitAt} m` : ''}${extras}`;
        topText = top && `höchster Punkt gegen ${at(top)}`;
      } else {
        const { place, route } = routeParts(s.candidateName);
        const r = routePhrase(route);
        first = `${join([kind, r.before, `${destination(place)}${metres(summitAt)}`], ' ')}${r.after ? ` ${r.after}` : ''}${extras}`;
        topText = top && `${isHut(place) ? 'an der Hütte' : 'Gipfel'} gegen ${at(top)}`;
      }
      // SAC grades in brackets («(WS-)»), trail colours spelled out («Schwierigkeit blau»).
      const colour = c?.difficulty && /^(blau|rot|schwarz|gelb|pink|weiss)$/i.test(c.difficulty);
      const gain = c?.elevationGain ? `${c.elevationGain} Hm${c.valley.elevation ? ` ab ${c.valley.elevation} m` : ''}${c.difficulty && !colour ? ` (${c.difficulty})` : ''}` : undefined;
      const grade = c?.difficulty && (colour || !c.elevationGain) ? `Schwierigkeit ${c.difficulty}` : undefined;
      const second = join([gain, grade, topText, end && `zurück um ${at(end)}`, photoStop(s, start?.time)]);
      return join([sentence(first), sentence(second)], ' ');
    }
  }
}
